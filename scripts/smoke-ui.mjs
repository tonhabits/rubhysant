#!/usr/bin/env node
// Headless-browser smoke test for the main RUBHYSANT routes.
//
//   node scripts/smoke-ui.mjs                      # spawns target/release/rubhysant
//   node scripts/smoke-ui.mjs --url http://127.0.0.1:8787
//   node scripts/smoke-ui.mjs --routes observatory,play,ladder,arena,feedback
//
// Requires Node 22+ (global WebSocket) and a Chromium binary (CHROME_BIN or
// chromium/chromium-browser/google-chrome). Uses the DevTools protocol with
// --dump-dom-free navigation and reports uncaught page errors.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');

function arg(name, fallback = null) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const baseArg = arg('url');
const runRoomFlow = process.argv.includes('--room-flow') || !baseArg;
const routes = (arg('routes', 'observatory,play,ladder,arena,bazaar,commons,studio,codex,profile,feedback,manager')).split(',').map((r) => r.trim()).filter(Boolean);
const ROUTE_MARKERS = {
  observatory: '.hero', play: 'canvas', ladder: '.ladder-hero', arena: '.tabs', bazaar: '.card',
  commons: '.card', studio: '.tabs', codex: '.codex-layout', profile: '.profile-grid', feedback: '.tabs',
  manager: '.manager-grid',
};
const chromeBin = process.env.CHROME_BIN || [
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
  '/usr/local/bin/chromium', '/usr/local/bin/google-chrome', '/opt/google/chrome/google-chrome',
].find((p) => existsSync(p)) || 'chromium';

function freePort() {
  return new Promise((res, rej) => {
    const srv = net.createServer();
    srv.once('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => res(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitHttp(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch { /* retry */ }
    await sleep(150);
  }
  throw new Error('timeout waiting for ' + url);
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res);
      this.ws.addEventListener('error', (e) => rej(new Error('CDP websocket error: ' + (e.message || e.type))));
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
        else res(msg.result);
      } else if (msg.method) {
        for (const fn of this.handlers.get(msg.method) || []) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch { /* noop */ } }
}

async function evaluate(cdp, expression) {
  const out = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text || 'evaluate failed');
  return out.result?.value;
}

async function main() {
  const tmp = mkdtempSync(join(tmpdir(), 'rubhysant-smoke-'));
  const cleanups = [];
  const cleanup = () => {
    for (const fn of cleanups.reverse()) { try { fn(); } catch { /* noop */ } }
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* noop */ }
  };

  let base = baseArg;
  if (!base) {
    const bin = process.env.RUBHYSANT_BIN || join(repo, 'target', 'release', 'rubhysant');
    if (!existsSync(bin)) throw new Error('server binary not found at ' + bin + '; run cargo build --release -p rubhysant-cli or pass --url');
    const port = await freePort();
    base = 'http://127.0.0.1:' + port;
    const dataDir = join(tmp, 'data');
    const srv = spawn(bin, ['serve', '--addr', '127.0.0.1:' + port, '--data-dir', dataDir], { cwd: repo, stdio: 'ignore' });
    cleanups.push(() => srv.kill('SIGTERM'));
    await waitHttp(base + '/api/catalog');
  }

  const username = 'smoke' + Date.now().toString(36).slice(-8);
  const reg = await fetch(base + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'rahasia123' }),
  });
  if (!reg.ok) throw new Error('register failed: HTTP ' + reg.status + ' ' + (await reg.text()).slice(0, 200));
  const token = (await reg.json()).token;

  const debugPort = await freePort();
  const profile = join(tmp, 'chromium');
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--password-store=basic',
    // Software WebGL2 so the Play page's renderer starts on a headless runner too
    // (Chrome 120+ needs the unsafe-swiftshader opt-in for software WebGL).
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-background-networking', '--no-first-run', '--disable-extensions',
    '--remote-debugging-port=' + debugPort, '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' });
  cleanups.push(() => chrome.kill('SIGKILL'));
  await waitHttp('http://127.0.0.1:' + debugPort + '/json/version');

  const target = await (await fetch('http://127.0.0.1:' + debugPort + '/json/new?about:blank', { method: 'PUT' })).json();
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  cleanups.push(() => cdp.close());
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');

  const pageErrors = [];
  const noteError = (text) => { if (text && !pageErrors.includes(text)) pageErrors.push(text); };
  cdp.on('Runtime.exceptionThrown', (p) => noteError(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text));
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type !== 'error') return;
    noteError((p.args || []).map((a) => a.value ?? a.description ?? '').join(' ').trim());
  });
  cdp.on('Log.entryAdded', (p) => {
    if (p.entry?.level === 'error') noteError(p.entry.text + (p.entry.url ? ' (' + p.entry.url + ')' : ''));
  });

  const waitLoad = () => new Promise((res) => {
    const list = cdp.handlers.get('Page.loadEventFired') || [];
    const timer = setTimeout(() => {
      cdp.handlers.set('Page.loadEventFired', list.filter((fn) => fn !== handler));
      res(false);
    }, 12000);
    const handler = () => {
      clearTimeout(timer);
      cdp.handlers.set('Page.loadEventFired', list.filter((fn) => fn !== handler));
      res(true);
    };
    cdp.handlers.set('Page.loadEventFired', [...list, handler]);
  });

  // Language probes write localStorage on the current page before navigating.
  // Wait for that page's boot to settle (shell or auth gate visible) so a late
  // boot() setLang(getLang()) cannot write the old language back mid-navigation,
  // and after navigating wait for the target URL + boot before probing.
  const settleBoot = async (marker) => {
    const ready = `(${marker ? 'location.search === ' + JSON.stringify(marker) + ' && ' : ''}!!document.querySelector('#shell:not(.hidden), #auth-gate:not(.hidden)'))`;
    for (let i = 0; i < 100; i++) {
      if (await evaluate(cdp, ready)) return true;
      await sleep(100);
    }
    return false;
  };

  // Seed the token on the origin once, then load each route fresh.
  let loaded = waitLoad();
  await cdp.send('Page.navigate', { url: base + '/?smoke=boot' });
  await loaded;
  await evaluate(cdp, 'localStorage.setItem("rubhysant_token", ' + JSON.stringify(token) + ')');
  await evaluate(cdp, 'localStorage.setItem("rubhysant_play_tour_v1", "1")');

  const failures = [];
  const results = [];
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    loaded = waitLoad();
    await cdp.send('Page.navigate', { url: base + '/?smoke=' + (i + 1) + '#/' + route });
    const okLoad = await loaded;
    let state = null;
    const end = Date.now() + 9000;
    while (Date.now() < end) {
      state = await evaluate(cdp, `(() => {
        const gate = document.getElementById('auth-gate');
        const shell = document.getElementById('shell');
        const view = document.getElementById('view');
        return {
          gateHidden: !!gate && gate.classList.contains('hidden'),
          shellHidden: !shell || shell.classList.contains('hidden'),
          heading: (document.getElementById('tb-heading')?.textContent || '').trim(),
          children: view ? view.children.length : 0,
          loading: !!view?.querySelector('.loading'),
          text: view ? (view.innerText || '').trim() : '',
          activeRoute: document.querySelector('.rail a.active')?.dataset.route || '',
          current: document.querySelector('.rail a[aria-current="page"]')?.dataset.route || '',
          failed: /Gagal memuat halaman/.test(view?.innerText || ''),
          errors: [...document.querySelectorAll('#auth-error:not(.hidden)')].map((e) => e.textContent.trim()),
        };
      })()`);
      if (state && state.gateHidden && !state.shellHidden && state.children > 0 && !state.loading) break;
      await sleep(200);
    }
    const problems = [];
    if (!okLoad) problems.push('load event timeout');
    if (!state) problems.push('no DOM state');
    else {
      if (!state.gateHidden) problems.push('auth gate still visible');
      if (state.shellHidden) problems.push('app shell hidden');
      if (!state.children) problems.push('view is empty');
      if (state.loading) problems.push('still loading');
      if (!state.heading) problems.push('missing topbar heading');
      if (state.activeRoute !== route) problems.push('active nav is ' + (state.activeRoute || 'none') + ', expected ' + route);
      if (state.current !== route) problems.push('aria-current is ' + (state.current || 'none') + ', expected ' + route);
      if (state.failed) problems.push('page failed to load');
      if (state.text.length < 10) problems.push('page text too short');
      // A missing dictionary entry does not throw: t() falls back to the key, so a
      // page can ship with a heading that literally reads "studio.replay". These
      // prefixes are the i18n namespaces in web/js/i18n.js; a dotted token from
      // one of them in rendered text means a key was never defined or translated.
      const rawKey = (state.text.match(/\b(?:nav|tb|h|play|room|arena|bazaar|commons|studio|codex|profile|obs|ladder|common|toast|auth|shell|settings|notif|palette|shortcuts)\.[a-zA-Z][A-Za-z0-9_.]*/) || [])[0];
      if (rawKey) problems.push('rendered an undefined i18n key: ' + rawKey);
      const marker = ROUTE_MARKERS[route];
      if (marker && !(await evaluate(cdp, '!!document.querySelector(' + JSON.stringify(marker) + ')'))) {
        problems.push('missing page marker ' + marker);
      }
      if (state.errors?.length) problems.push('auth error: ' + state.errors.join('; '));
      // The fairness rules are only visible if the card actually renders the
      // numbers the server publishes (GET /api/rules): a player who hits a
      // prize cap has to be able to read why.
      if (route === 'observatory') {
        const rules = await evaluate(cdp, `(() => {
          const el = document.querySelector('.rules-card');
          return el ? el.innerText : '';
        })()`);
        if (!rules) problems.push('missing the rules card (.rules-card)');
        else {
          if (!/80\s*ms/.test(rules)) problems.push('the rules card does not show the 80 ms pace: ' + JSON.stringify(rules.slice(0, 120)));
          if (!/10/.test(rules) || !/8/.test(rules)) problems.push('the rules card does not show the daily allowances: ' + JSON.stringify(rules.slice(0, 160)));
          if (/undefined|NaN/.test(rules)) problems.push('the rules card rendered an undefined number: ' + JSON.stringify(rules.slice(0, 160)));
        }
      }
    }
    results.push({ route, heading: state?.heading || '', ok: problems.length === 0, problems });
    if (problems.length) failures.push(route + ': ' + problems.join(', '));
  }

  if (runRoomFlow) {
    const roomName = 'Smoke Room ' + Date.now().toString(36).slice(-4);
    loaded = waitLoad();
    await cdp.send('Page.navigate', { url: base + '/?smoke=room#/arena?tab=rooms' });
    await loaded;
    const roomProblems = [];
    const waitFor = async (expr, timeoutMs = 9000) => {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (await evaluate(cdp, expr)) return true;
        await sleep(200);
      }
      return false;
    };
    const ready = await waitFor(`(() => {
      const inp = [...document.querySelectorAll('#view input')].find((i) => i.placeholder === 'Nama room');
      return !!inp;
    })()`);
    if (!ready) roomProblems.push('room create form not found');
    else {
      await evaluate(cdp, `(() => {
        const inp = [...document.querySelectorAll('#view input')].find((i) => i.placeholder === 'Nama room');
        inp.value = ${JSON.stringify(roomName)};
        const chk = [...document.querySelectorAll('#view label')].find((l) => /Arsiparis/.test(l.textContent))?.querySelector('input[type=checkbox]');
        if (chk) chk.checked = false;
        const btn = [...document.querySelectorAll('#view button')].find((b) => /Buat Room|Create Room/.test(b.textContent));
        if (btn) btn.click();
      })()`);
      const created = await waitFor(`[...document.querySelectorAll('#view .room-card')].some((c) => c.textContent.includes(${JSON.stringify(roomName)}))`);
      if (!created) roomProblems.push('created room card not shown');
      else {
        await evaluate(cdp, `(() => {
          const card = [...document.querySelectorAll('#view .room-card')].find((c) => c.textContent.includes(${JSON.stringify(roomName)}));
          const btn = [...card.querySelectorAll('button')].find((b) => /Mulai Balapan|Start Race/.test(b.textContent));
          if (btn) btn.click();
        })()`);
        const racing = await waitFor(`(() => {
          const view = document.getElementById('view');
          return location.hash.startsWith('#/play/') && !!view && view.innerText.includes(${JSON.stringify(roomName)}) && /Balapan berlangsung|Race in progress/.test(view.innerText);
        })()`);
        // A headless runner without WebGL2 cannot render the board at all, and the
        // Play page stops before the race band. That is an environment limit, not a
        // room regression: the room state is still checked over the API and the UI
        // steps that need the renderer are skipped with a note.
        let noRenderer = false;
        if (racing) {
          const roomLog = await evaluate(cdp, `(() => { const el = document.querySelector('#view .room-chat'); return el ? { role: el.getAttribute('role'), live: el.getAttribute('aria-live'), label: el.getAttribute('aria-label') } : null; })()`);
          if (!roomLog || roomLog.role !== 'log' || roomLog.live !== 'polite' || !roomLog.label) roomProblems.push('the room chat log lacks role=log/aria-live/label: ' + JSON.stringify(roomLog));
        }
        if (!racing) {
          const diag = await evaluate(cdp, `location.hash + ' | ' + (document.getElementById('view')?.innerText || '').slice(0, 200)`);
          if (/WebGL2 tidak tersedia/.test(diag)) {
            noRenderer = true;
            envNotes.push('room-flow: Play page renderer unavailable (no WebGL2 in this Chromium) - UI race steps skipped');
          } else {
            roomProblems.push('room did not enter racing state in UI: ' + JSON.stringify(diag));
          }
        }
        const apiPost = async (apiPath, body) => {
          const res = await fetch(base + '/api' + apiPath, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify(body ?? {}),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) throw new Error(apiPath + ' HTTP ' + res.status + ' ' + JSON.stringify(data));
          return data;
        };
        const fetchRoom = async () => {
          const res = await fetch(base + '/api/rooms', { headers: { Authorization: 'Bearer ' + token } });
          return ((await res.json()).rooms || []).find((r) => r.name === roomName);
        };
        const room = await fetchRoom();
        if (!room) roomProblems.push('room missing from /api/rooms');
        else if (room.status !== 'racing') roomProblems.push('server room status is ' + room.status);
        else if (!racing && !noRenderer) { /* already reported */ }
        else if (noRenderer) { /* server state checked above; UI needs a renderer */ }
        else {
          try {
            const sess = await apiPost('/sessions', { puzzle_id: room.puzzle_id, mode: 'room', room_id: room.id });
            const sid = sess.session.id;
            const sol = await apiPost('/sessions/' + sid + '/solve', { moves: [] });
            const moves = (sol.solution || []).map((m) => m.token);
            const comp = await apiPost('/sessions/' + sid + '/complete', { moves, elapsed_ms: 1500, assisted: false });
            if (!comp.accepted) roomProblems.push('room finish was not accepted');
            const finished = await waitFor(`(() => {
              const view = document.getElementById('view');
              return !!view && /Balapan selesai|Race finished/.test(view.innerText) && [...view.querySelectorAll('button')].some((b) => /Rematch/.test(b.textContent));
            })()`);
            if (!finished) roomProblems.push('finished room UI or Rematch button not shown');
            else {
              await evaluate(cdp, `(() => {
                const btn = [...document.querySelectorAll('#view button')].find((b) => /Rematch/.test(b.textContent));
                if (btn) btn.click();
              })()`);
              const rematched = await waitFor(`(() => {
                const view = document.getElementById('view');
                return !!view && /Menunggu pemain siap|Waiting for players/.test(view.innerText);
              })()`);
              if (!rematched) roomProblems.push('room UI did not return to waiting after rematch');
              const after = await fetchRoom();
              if (!after) roomProblems.push('room missing after rematch');
              else if (after.status !== 'waiting') roomProblems.push('room status after rematch is ' + after.status);
              else if (after.round !== 1) roomProblems.push('room round after rematch is ' + after.round);
            }
          } catch (err) {
            roomProblems.push('finish/rematch API failed: ' + (err?.message || String(err)).slice(0, 200));
          }
        if (room) {
          try {
            const liveRoom = await fetchRoom();
            if (!liveRoom) throw new Error('room missing before watch check');
            if (liveRoom.status === 'waiting') await apiPost('/rooms/' + liveRoom.id + '/start', {});
            const startedRoom = await fetchRoom();
            if (!startedRoom || startedRoom.status !== 'racing') throw new Error('room is ' + (startedRoom?.status || 'missing') + ' before watch check');
            await apiPost('/rooms/' + liveRoom.id + '/chat', { body: 'halo dari penonton' });
            const loadedWatch = waitLoad();
            await cdp.send('Page.navigate', { url: base + '/?smoke=arena-watch#/arena?tab=rooms' });
            await loadedWatch;
            const watchReady = await waitFor(`(() => {
              const card = [...document.querySelectorAll('#view .room-card')].find((c) => c.textContent.includes(${JSON.stringify(roomName)}));
              return !!card && [...card.querySelectorAll('button')].some((b) => /Tonton Langsung|Watch Live/.test(b.textContent));
            })()`);
            if (!watchReady) roomProblems.push('the racing room card has no Watch Live button');
            else {
              await evaluate(cdp, `(() => {
                const card = [...document.querySelectorAll('#view .room-card')].find((c) => c.textContent.includes(${JSON.stringify(roomName)}));
                const btn = [...card.querySelectorAll('button')].find((b) => /Tonton Langsung|Watch Live/.test(b.textContent));
                if (btn) btn.click();
              })()`);
              const opened = await waitFor(`document.querySelector('#modal-root .room-chat') !== null`);
              const watchLog = opened ? await evaluate(cdp, `(() => {
                const el = document.querySelector('#modal-root .room-chat');
                if (!el) return null;
                return {
                  role: el.getAttribute('role'),
                  live: el.getAttribute('aria-live'),
                  relevant: el.getAttribute('aria-relevant'),
                  label: el.getAttribute('aria-label') || '',
                  messages: el.querySelectorAll('.room-chat-msg').length,
                };
              })()`) : null;
              if (!watchLog || watchLog.role !== 'log' || watchLog.live !== 'polite' || watchLog.relevant !== 'additions' || !watchLog.label.trim() || watchLog.messages < 1) {
                roomProblems.push('the Arena room watch chat log lacks role=log/aria-live/label/messages: ' + JSON.stringify(watchLog));
              }
              if (opened) {
                await evaluate(cdp, `document.querySelector('#modal-root .modal-close')?.click()`);
                const closed = await waitFor(`document.querySelector('#modal-root .room-chat') === null`, 3000);
                if (!closed) roomProblems.push('the Arena room watch modal did not close');
              }
            }
          } catch (err) {
            roomProblems.push('Arena room watch chat check failed: ' + (err?.message || String(err)).slice(0, 200));
          }
        }
        }
      }
    }
    results.push({ route: 'room-flow', heading: roomName, ok: roomProblems.length === 0, problems: roomProblems });
    if (roomProblems.length) failures.push('room-flow: ' + roomProblems.join(', '));
  }

  // Two-user room flow (API only): a second explorer joins by code, marks ready,
  // chats, leaves, and loses chat access once they are no longer a member.
  if (runRoomFlow) {
    const duoProblems = [];
    const call = async (method, apiPath, tok, body) => {
      const res = await fetch(base + '/api' + apiPath, {
        method,
        headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      return { status: res.status, data };
    };
    try {
      const reg2 = await call('POST', '/auth/register', null, { username: 'smoke2' + Date.now().toString(36).slice(-7), password: 'smoke-pass-1234' });
      if (reg2.status !== 200) throw new Error('second register HTTP ' + reg2.status);
      const token2 = reg2.data.token;
      const uid2 = reg2.data.user.id;
      const made = await call('POST', '/rooms', token, { puzzle_id: 'cube-2', name: 'Smoke Duo ' + Date.now().toString(36).slice(-4), simulated: false });
      const room = made.data?.room;
      if (!room) throw new Error('duo room create HTTP ' + made.status);
      const joined = await call('POST', '/rooms/join-code', token2, { code: room.code });
      if (joined.status !== 200) duoProblems.push('join by code HTTP ' + joined.status);
      else if (!(joined.data.room.members || []).some((m) => m.user_id === uid2)) duoProblems.push('joined member missing from room');
      const ready = await call('POST', '/rooms/' + room.id + '/ready', token2, { ready: true });
      const row = (ready.data?.room?.members || []).find((m) => m.user_id === uid2);
      if (!row?.ready) duoProblems.push('second member did not become ready');
      const said = await call('POST', '/rooms/' + room.id + '/chat', token2, { body: 'halo dari penjelajah kedua' });
      if (said.status !== 200) duoProblems.push('chat HTTP ' + said.status);
      const listed = await call('GET', '/rooms', token, undefined);
      const live = (listed.data?.rooms || []).find((r) => r.id === room.id);
      if (!(live?.chat || []).some((m) => m.body === 'halo dari penjelajah kedua')) duoProblems.push('room chat did not reach the room view');
      const left = await call('POST', '/rooms/' + room.id + '/leave', token2, undefined);
      if (left.status !== 200) duoProblems.push('leave HTTP ' + left.status);
      const after = (left.data?.room?.members || []).map((m) => m.user_id);
      if (after.includes(uid2)) duoProblems.push('left member still listed');
      const ghost = await call('POST', '/rooms/' + room.id + '/chat', token2, { body: 'masih di sini?' });
      if (ghost.status !== 403) duoProblems.push('ex-member chat HTTP ' + ghost.status + ' (expected 403)');
    } catch (err) {
      duoProblems.push('two-user flow failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'room-duo', heading: 'join-code + ready + chat + leave', ok: duoProblems.length === 0, problems: duoProblems });
    if (duoProblems.length) failures.push('room-duo: ' + duoProblems.join(', '));
  }

  // Solo witness (browser): the Play page streams the moves it plays to
  // POST /api/sessions/{id}/move, and only a run the server watched at a human pace
  // may become a personal record. This drives the real page: it solves the board it
  // was dealt (a scramble's inverse is a solution) one move at a time, the way a
  // player plays, and checks that the server recorded the run.
  if (runRoomFlow) {
    const soloProblems = [];
    const soloNotes = [];
    // Screen-reader checks run on the same Play page, right after the solve.
    const a11yProblems = [];
    const a11yNotes = [];
    let a11yRan = false;
    let firstAnnounce = '';
    const watch = { session: null, complete: null, moves: [] };
    const soloReqs = new Map();
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', (p) => {
      if (!/\/api\/sessions(\/[^/]+\/(move|complete))?$/.test(p.request.url)) return;
      const row = { url: p.request.url, method: p.request.method, post: p.request.postData || '' };
      soloReqs.set(p.requestId, row);
    });
    cdp.on('Network.responseReceived', (p) => {
      const row = soloReqs.get(p.requestId);
      if (row) row.status = p.response.status;
    });
    cdp.on('Network.loadingFinished', async (p) => {
      const row = soloReqs.get(p.requestId);
      if (!row || row.body !== undefined) return;
      try {
        const b = await cdp.send('Network.getResponseBody', { requestId: p.requestId });
        row.body = b.base64Encoded ? Buffer.from(b.body, 'base64').toString() : b.body;
      } catch (err) { row.body = ''; }
      if (row.url.endsWith('/move')) watch.moves.push(row);
      else if (row.url.endsWith('/complete')) watch.complete = row;
      else if (row.method === 'POST') watch.session = row;
    });
    const waitForSolo = async (expr, timeoutMs = 12000) => {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (await evaluate(cdp, expr)) return true;
        await sleep(200);
      }
      return false;
    };
    try {
      loaded = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=solo#/play/cube-2' });
      await loaded;
      const board = await waitForSolo(`document.querySelectorAll('.move-btn').length > 0`);
      if (!board) {
        const diag = await evaluate(cdp, `(document.getElementById('view')?.innerText || '').slice(0, 160)`);
        if (/WebGL2 tidak tersedia/.test(diag)) soloNotes.push('play page renderer unavailable (no WebGL2) - solo witness step skipped');
        else soloProblems.push('move grid never appeared: ' + JSON.stringify(diag));
      } else {
        const end = Date.now() + 6000;
        while (!watch.session?.body && Date.now() < end) await sleep(100);
        const opened = watch.session?.body ? JSON.parse(watch.session.body) : null;
        const scramble = (opened?.session?.scramble || []).map((mv) => (typeof mv === 'string' ? mv : mv.token)).filter(Boolean);
        if (!scramble.length) soloProblems.push('session response carried no scramble');
        else {
          // A scramble's inverse solves the board, so the smoke never asks the server
          // solver (which would mark the session assisted).
          const invert = (tok) => (/^[A-Za-z0-9]+'$/.test(tok) ? tok.slice(0, -1)
            : /\+$/.test(tok) ? tok.slice(0, -1) + '-'
              : /-$/.test(tok) ? tok.slice(0, -1) + '+'
                : tok + "'");
          const tokens = scramble.slice().reverse().map(invert);
          // The prize panel tells the player, while the board is still open, what
          // the server just watched: a run whose move stream broke or landed in a
          // burst can never be a record, and that used to be invisible until the
          // result card. Read the panel between moves.
          let streamChip = '';
          const readPrize = async () => evaluate(cdp, `document.querySelector('[data-prize="hint"]')?.textContent || ''`);
          for (const [i, tok] of tokens.entries()) {
            await evaluate(cdp, `(() => {
              const inp = document.querySelector('.move-console input');
              if (!inp) return false;
              inp.value = ${JSON.stringify(tok)};
              inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
              return true;
            })()`);
            // A quick player: about 110 ms per move, faster than the old 150 ms
            // trailing debounce. Every move still has to reach the server as it
            // lands, or the quick run collapses into one arrival stamp and loses
            // its record.
            await sleep(110);
            // The first move can spend a frame or two on the board's first render, so
            // give the spoken update up to a second to land before calling it absent.
            const speakBy = Date.now() + (i === 0 ? 1200 : 0);
            const readLive = async () => evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`);
            let said = await readLive();
            while (!said && Date.now() < speakBy) { await sleep(60); said = await readLive(); }
            if (said && !firstAnnounce) firstAnnounce = said;
            if (!/Langkah terekam/.test(streamChip)) streamChip = await readPrize();
          }
          if (!/Langkah terekam/.test(streamChip)) soloProblems.push('the prize panel never said the moves were recorded while the board was open: ' + JSON.stringify(streamChip.slice(0, 160)));
          else soloNotes.push('live stream chip ok');
          const endc = Date.now() + 8000;
          while (!watch.complete && Date.now() < endc) await sleep(150);
          const settleBy = Date.now() + 2000;
          while (watch.moves.filter((m) => m.body !== undefined).length < tokens.length && Date.now() < settleBy) await sleep(60);
          const streamed = watch.moves.filter((m) => m.status === 200 && /"logged":[1-9]/.test(m.body || '')).length;
          if (!streamed) soloProblems.push('the browser streamed no accepted move');
          else if (streamed < tokens.length) soloProblems.push('a quick ' + tokens.length + '-move run reached the server in only ' + streamed + ' flushes: ' + JSON.stringify(watch.moves.slice(0, 4).map((m) => (m.body || '').slice(0, 90))));
          if (!watch.complete) soloProblems.push('the page never posted the completion');
          else {
            const c = JSON.parse(watch.complete.body || '{}');
            if (!c.accepted) soloProblems.push('completion was not accepted');
            else if (!c.witnessed) soloProblems.push('streamed moves were not the submitted ones: ' + JSON.stringify(c.run?.moves));
            else if (!c.paced) soloProblems.push('a human-paced browser solve was judged unpaced');
            else if (!c.recorded) soloProblems.push('a clean, paced, witnessed browser solve did not count as a record');
            // A record the player never hears about is a record they cannot chase.
            // The card and the live region both have to name it.
            else if (!c.personal_best || c.personal_best.improved !== true) soloProblems.push('a clean browser solve broke no personal best: ' + JSON.stringify(c.personal_best));
            else if (!(c.personal_best.time_ms > 0)) soloProblems.push('the reported personal best carries no time: ' + JSON.stringify(c.personal_best));
            else if (c.personal_best.previous_ms != null && c.personal_best.previous_ms <= c.personal_best.time_ms) soloProblems.push('the beaten record was not slower than the new one: ' + JSON.stringify(c.personal_best));
            // The board carried the target before the run and has to carry the
            // new one after it: a chip still naming the old time is a target the
            // player already beat.
            const fmt = (ms) => (ms < 60000 ? (ms / 1000).toFixed(2) + 's' : `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`);
            const chipText = await evaluate(cdp, `(() => { const el = document.querySelector('#view [data-pb="target"]'); return el && el.offsetParent !== null ? (el.textContent || '').trim() : ''; })()`);
            if (!chipText) soloProblems.push('the board no longer names a record target after a record was set');
            else if (c.personal_best && c.personal_best.time_ms > 0 && chipText !== 'Rekor ' + fmt(c.personal_best.time_ms)) soloProblems.push('the board names ' + JSON.stringify(chipText) + ' after a record of ' + (c.personal_best ? c.personal_best.time_ms : '?') + ' ms');
            else soloNotes.push('target chip ' + JSON.stringify(chipText));
          }
          soloNotes.push(tokens.length + ' moves · ' + streamed + ' accepted flushes');

          // The board is a WebGL canvas, so the page has to speak its state. These
          // assertions are the automated proof behind the screen-reader claim in
          // docs/PLAYING.md (docs/INSIGHTS.md source #1/#2: spoken state, keyboard
          // play, verified in Chromium rather than asserted in prose).
          a11yRan = true;
          const live = await evaluate(cdp, `(() => {
            const el = document.querySelector('.play-stage [role="status"]');
            if (!el) return null;
            return { text: el.textContent || '', live: el.getAttribute('aria-live'), hidden: el.classList.contains('sr-only') };
          })()`);
          if (!live) a11yProblems.push('no role=status live region on the Play stage');
          else {
            if (live.live !== 'polite') a11yProblems.push('live region is not aria-live=polite: ' + live.live);
            if (!live.hidden) a11yProblems.push('live region is not visually hidden (.sr-only)');
          }
          const liveSaid = await waitForSolo(`/Terpecahkan|Hasil:/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 3000);
          const liveText = await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`);
          if (!liveSaid) a11yProblems.push('the solved result was never announced: ' + JSON.stringify(liveText.slice(0, 80)));
          const timerLabel = await evaluate(cdp, `(() => { const el = document.querySelector('.play-stage [role="timer"]'); return el ? el.getAttribute('aria-label') : null; })()`);
          if (!timerLabel) a11yProblems.push('no labelled role=timer on the Play stage');
          const resultSaid = await waitForSolo(`/Hasil:/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 3000);
          if (!resultSaid) a11yProblems.push('the result summary was never announced');
          // The record the run walked into is spoken with the result, and the card
          // says what time it beat.
          const bestSaid = await waitForSolo(`/Rekor pribadi baru:/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 3000);
          if (!bestSaid) a11yProblems.push('the new personal best was not announced: ' + JSON.stringify((await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`)).slice(0, 140)));
          const bestCard = await waitForSolo(`/Rekor pribadi baru/.test(document.querySelector('.modal')?.innerText || '')`, 3000);
          if (!bestCard) a11yProblems.push('the result card did not name the new personal best: ' + JSON.stringify((await evaluate(cdp, `document.querySelector('.modal')?.innerText || ''`)).slice(0, 140)));
          else a11yNotes.push('personal best on the result card');
          // A record run is a competitive claim, and the card has to name the row
          // the server put it on: the place the completion reported, not a number
          // the page worked out for itself. Read here, while the live region still
          // holds the result announcement - the Baca papan click below replaces it
          // with the board summary.
          const firstDone = watch.complete?.body ? JSON.parse(watch.complete.body) : null;
          const firstSessionId = watch.session?.body ? JSON.parse(watch.session.body)?.session?.id : null;
          const resultShare = await evaluate(cdp, `(async () => {
            const modal = document.querySelector('.modal');
            if (!modal) return { found: false };
            const tpsEl = modal.querySelector('[data-result="tps"]');
            const tps = tpsEl ? (tpsEl.textContent || '').trim() : '';
            const timeEl = modal.querySelector('.chip.cyan');
            const time = timeEl ? (timeEl.textContent || '').trim() : '';
            const btn = [...modal.querySelectorAll('button')].find((b) => /^(Bagikan|Share)$/.test((b.innerText || '').trim()));
            if (!btn) return { found: false, tps, time };
            let copied = null;
            try {
              Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { copied = text; } } });
            } catch (e) { return { found: true, tps, time, error: String(e) }; }
            btn.click();
            for (let i = 0; i < 30 && copied === null; i++) await new Promise((r) => setTimeout(r, 20));
            return { found: true, tps, time, copied };
          })()`);
          if (!resultShare || !resultShare.found) a11yProblems.push('the result card has no Share button: ' + JSON.stringify(resultShare));
          else if (!/^\d+\.\d\d TPS$/.test(resultShare.tps || '')) a11yProblems.push('the result card has no TPS chip: ' + JSON.stringify(resultShare));
          else if (resultShare.error || !resultShare.copied) a11yProblems.push('Share on the result card copied nothing: ' + JSON.stringify(resultShare));
          else if (!resultShare.copied.includes('RUBHYSANT — ') || !resultShare.copied.includes(resultShare.tps) || !resultShare.time || !resultShare.copied.includes(resultShare.time) || !/\d+\.\d\ds/.test(resultShare.copied) || !/(langkah|moves)/.test(resultShare.copied) || !resultShare.copied.includes('/#/play/') || resultShare.copied.includes('@')) a11yProblems.push('Share on the result card did not copy the result summary: ' + JSON.stringify(resultShare));
          else a11yNotes.push('result card ' + resultShare.tps + ' + share summary');
          const firstScrambleViews = watch.session?.body ? (JSON.parse(watch.session.body)?.session?.scramble || []) : [];
          const firstScramble = firstScrambleViews.map((mv) => (typeof mv === 'string' ? mv : (mv.label || mv.token))).filter(Boolean);
          const scrambleUi = await evaluate(cdp, `(() => {
            const box = document.querySelector('[data-scramble="sequence"]');
            if (!box) return null;
            const text = box.querySelector('.scramble-tokens')?.textContent || '';
            const btn = box.querySelector('button');
            return {
              visible: !box.classList.contains('hidden') && box.offsetParent !== null,
              tokens: text.trim().split(/\\s+/).filter(Boolean),
              label: btn ? (btn.getAttribute('aria-label') || '') : '',
              buttonText: btn ? (btn.innerText || '').trim() : '',
            };
          })()`);
          if (!scrambleUi || !scrambleUi.visible) a11yProblems.push('the Play left panel does not show the current scramble sequence: ' + JSON.stringify(scrambleUi));
          else if (scrambleUi.tokens.join(' ') !== firstScramble.join(' ')) a11yProblems.push('the scramble sequence shown does not match the session scramble: ' + JSON.stringify({ shown: scrambleUi.tokens, session: firstScramble }));
          else if (scrambleUi.tokens.some((tok) => tok.includes('@'))) a11yProblems.push('the scramble sequence still shows canonical engine tokens: ' + JSON.stringify(scrambleUi.tokens.slice(0, 4)));
          else if (!/Salin scramble/.test(scrambleUi.label) || !/Salin scramble/.test(scrambleUi.buttonText)) a11yProblems.push('the scramble copy button has no accessible name: ' + JSON.stringify(scrambleUi));
          else a11yNotes.push('scramble sequence ' + scrambleUi.tokens.length + ' friendly labels + copy');
          const historyUi = await evaluate(cdp, `(async () => {
            const btn = [...document.querySelectorAll('.play-panel button')].find((b) => (b.getAttribute('aria-label') || '') === 'Salin riwayat');
            const labels = [...document.querySelectorAll('.history span')].map((s) => (s.textContent || '').trim()).filter(Boolean);
            if (!btn) return { found: false, chips: labels.length };
            let copied = null;
            try {
              Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { copied = text; } } });
            } catch (e) {
              return { found: true, disabled: btn.disabled, text: (btn.innerText || '').trim(), chips: labels.length, labels, copyError: String(e) };
            }
            btn.click();
            for (let i = 0; i < 30 && copied === null; i++) await new Promise((r) => setTimeout(r, 20));
            return { found: true, disabled: btn.disabled, text: (btn.innerText || '').trim(), chips: labels.length, labels, copied };
          })()`);
          if (!historyUi || !historyUi.found) a11yProblems.push('the Play history panel has no Salin riwayat button: ' + JSON.stringify(historyUi));
          else if (historyUi.disabled) a11yProblems.push('the Salin riwayat button is disabled after moves were played: ' + JSON.stringify(historyUi));
          else if (historyUi.copyError || historyUi.copied !== historyUi.labels.join(' ')) a11yProblems.push('Copy history does not copy the friendly labels shown on the history chips: ' + JSON.stringify({ copied: historyUi.copied, labels: historyUi.labels, error: historyUi.copyError }));
          else if (historyUi.copied.includes('@')) a11yProblems.push('Copy history still copies canonical engine tokens: ' + JSON.stringify(historyUi.copied.slice(0, 100)));
          else a11yNotes.push('history copy friendly labels + ' + historyUi.chips + ' chips');
          if (firstDone?.personal_best?.time_ms && firstSessionId) {
            const lp = firstDone.leaderboard_place || null;
            if (!lp || !lp.rank || !lp.total) a11yProblems.push('the first clean run reported no board place: ' + JSON.stringify(lp));
            else {
              const wantPlace = `Peringkat #${lp.rank} dari ${lp.total}`;
              const placeCard = await waitForSolo(`document.querySelector('#modal-root .modal')?.innerText.includes(${JSON.stringify(wantPlace)})`, 4000);
              const placeSaid = await waitForSolo(`document.querySelector('.play-stage [role="status"]')?.textContent.includes(${JSON.stringify(`Peringkat ${lp.rank} dari ${lp.total}`)})`, 4000);
              if (!placeCard) a11yProblems.push('the result card did not name the board place ' + JSON.stringify(wantPlace) + ': ' + JSON.stringify((await evaluate(cdp, `document.querySelector('#modal-root .modal')?.innerText || ''`)).slice(0, 200)));
              if (!placeSaid) a11yProblems.push('the live region did not speak the board place: ' + JSON.stringify((await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`)).slice(0, 200)));
              if (placeCard && placeSaid) a11yNotes.push('board place ' + wantPlace);
            }
          }
          if (!firstAnnounce) a11yProblems.push('a played move was not announced');
          else if (!/langkah/.test(firstAnnounce) || !/stiker/.test(firstAnnounce)) a11yProblems.push('the move announcement carried no board summary: ' + JSON.stringify(firstAnnounce.slice(0, 120)));
          const readBtn = await evaluate(cdp, `(() => {
            const btn = document.querySelector('button[aria-label="Baca papan"], button[aria-label="Read board"]');
            if (!btn) return null;
            btn.click();
            return btn.tagName;
          })()`);
          if (!readBtn) a11yProblems.push('no Baca papan button in the telemetry panel');
          else {
            await waitForSolo(`/stiker/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 2000);
            const spoken = await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`);
            if (!/stiker/.test(spoken)) a11yProblems.push('Baca papan did not announce the board: ' + JSON.stringify(spoken.slice(0, 120)));
          }
          const schedId = await waitForSolo(`document.querySelector('.play-schedule')?.textContent.includes('Reset harian')`, 6000);
          if (!schedId) a11yProblems.push('LiveOps schedule did not render the Indonesian daily reset');
          // The reward rules are told to the player before the run, not on a chip
          // after it: the panel reads GET /api/me prize_state.
          const prizeId = await waitForSolo(`document.querySelector('[data-prize="hint"]')?.textContent.includes('Hadiah & keadilan')`, 6000);
          if (!prizeId) a11yProblems.push('the Play panel did not show the prize hint before the run');
          const palette = await evaluate(cdp, `(() => {
            const btns = [...document.querySelectorAll('.move-btn')];
            return { total: btns.length, notButtons: btns.filter((b) => b.tagName !== 'BUTTON').length };
          })()`);
          if (!palette.total) a11yProblems.push('no move palette buttons on the page');
          else if (palette.notButtons) a11yProblems.push(palette.notButtons + ' move palette controls are not real buttons');
          // The move filter (Semua / Sederhana / Kompleks) is a three-way toggle
          // that used to show its state only through the `.active` class, so a
          // screen reader could not tell which filter was in force.
          const modes = await evaluate(cdp, `(() => {
            const btns = [...document.querySelectorAll('.move-mode-row .chip-btn')];
            return {
              total: btns.length,
              pressed: btns.filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-pressed') === 'false').length,
              active: btns.filter((b) => b.getAttribute('aria-pressed') === 'true').length,
            };
          })()`);
          if (!modes.total) a11yProblems.push('no move filter buttons on the Play page');
          else if (modes.pressed !== modes.total || modes.active !== 1) a11yProblems.push('the Play move filter does not report aria-pressed: ' + JSON.stringify(modes));
          // Auto Rotate changes only the button style; a screen reader needs the
          // toggle state in aria-pressed, and pressing it must flip that state.
          const autoState = await evaluate(cdp, `(() => {
            const b = [...document.querySelectorAll('.play-panel button')].find((x) => /Putar Otomatis/.test(x.innerText || ''));
            if (!b) return null;
            const before = b.getAttribute('aria-pressed');
            b.click();
            const after = b.getAttribute('aria-pressed');
            b.click();
            return { before, after, restored: b.getAttribute('aria-pressed') };
          })()`);
          if (!autoState) a11yProblems.push('the Play panel has no Auto Rotate toggle');
          else if (autoState.before !== 'true' && autoState.before !== 'false') a11yProblems.push('the Auto Rotate toggle does not report aria-pressed: ' + JSON.stringify(autoState));
          else if (autoState.before === autoState.after || (autoState.after !== 'true' && autoState.after !== 'false')) a11yProblems.push('the Auto Rotate toggle did not flip aria-pressed: ' + JSON.stringify(autoState));
          else if (autoState.restored !== autoState.before) a11yProblems.push('the Auto Rotate toggle did not restore its state: ' + JSON.stringify(autoState));
          else a11yNotes.push('auto rotate ' + autoState.before + '→' + autoState.after);
          // A second, slower clean solve must say how far it stayed from the
          // record instead of only repeating the old best or staying silent.
          if (!firstDone?.personal_best?.time_ms || !firstSessionId) a11yProblems.push('no first-run record to measure a slower run against');
          else {
            watch.complete = null;
            watch.moves = [];
            const again = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('#modal-root button')].find((x) => /Main Lagi/.test(x.innerText || '')); if (!b) return false; b.click(); return true; })()`);
            if (!again) a11yProblems.push('the result card has no Play Again button for a second run');
            else {
              let secondOpened = null;
              const sessionEnd = Date.now() + 7000;
              while (Date.now() < sessionEnd) {
                try {
                  const raw = watch.session?.body ? JSON.parse(watch.session.body) : null;
                  if (raw?.session?.id && raw.session.id !== firstSessionId) { secondOpened = raw; break; }
                } catch { /* not the new body yet */ }
                await sleep(100);
              }
              if (!secondOpened) a11yProblems.push('the Play Again button did not open a second session');
              else {
                const invert2 = (tok) => (/^[A-Za-z0-9]+'$/.test(tok) ? tok.slice(0, -1)
                  : /\+$/.test(tok) ? tok.slice(0, -1) + '-'
                    : /-$/.test(tok) ? tok.slice(0, -1) + '+'
                      : tok + "'");
                const scramble2Views = secondOpened.session.scramble || [];
                const scramble2 = scramble2Views.map((mv) => (typeof mv === 'string' ? mv : mv.token)).filter(Boolean);
                const scramble2Labels = scramble2Views.map((mv) => (typeof mv === 'string' ? mv : (mv.label || mv.token))).filter(Boolean);
                const scrambleShown2 = await waitForSolo(`document.querySelector('[data-scramble="sequence"] .scramble-tokens')?.textContent.trim() === ${JSON.stringify(scramble2Labels.join(' '))}`, 3000);
                if (!scrambleShown2) a11yProblems.push('the scramble sequence did not update after Play Again: ' + JSON.stringify(await evaluate(cdp, `document.querySelector('[data-scramble="sequence"] .scramble-tokens')?.textContent || ''`)));
                const tokens2 = scramble2.slice().reverse().map(invert2);
                // The first run reads the live region and prize panel between moves,
                // so its stored time varies with machine load; a fixed 320 ms per move
                // on the second run can still come in under it. Size the second run
                // from the first run's stored time so it is always slower, bounded.
                const firstRunMs = firstDone?.run?.time_ms || firstDone?.personal_best?.time_ms || 0;
                const secondBaseMs = Math.max(0, tokens2.length - 1) * 320;
                const extraPauseMs = Math.min(8000, Math.max(0, firstRunMs + 1200 - secondBaseMs));
                await sleep(150);
                for (const [i, tok] of tokens2.entries()) {
                  await evaluate(cdp, `(() => {
                    const inp = document.querySelector('.move-console input');
                    if (!inp) return false;
                    inp.value = ${JSON.stringify(tok)};
                    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                    return true;
                  })()`);
                  await sleep(320);
                  if (i === 0 && extraPauseMs > 0) await sleep(extraPauseMs);
                }
                const end2 = Date.now() + 8000;
                while (!watch.complete && Date.now() < end2) await sleep(150);
                if (!watch.complete) a11yProblems.push('the second run never posted its completion');
                else {
                  const c2 = JSON.parse(watch.complete.body || '{}');
                  if (!c2.recorded || !c2.personal_best || c2.personal_best.improved !== false) a11yProblems.push('a slower clean run did not report the record it missed: ' + JSON.stringify(c2.personal_best));
                  else if (!(c2.personal_best.time_ms > 0)) a11yProblems.push('the missed record carried no best time: ' + JSON.stringify(c2.personal_best));
                  // The distance is the server's number, not the page's stopwatch:
                  // the card has to carry the exact gap the completion stored.
                  else if (c2.personal_best.gap_ms !== c2.run.time_ms - c2.personal_best.time_ms) a11yProblems.push('the reported gap is not the stored run minus the record: ' + JSON.stringify({ run: c2.run.time_ms, best: c2.personal_best.time_ms, gap: c2.personal_best.gap_ms }));
                  else {
                    const gfmt = (ms) => (ms < 60000 ? (ms / 1000).toFixed(2) + 's' : `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`);
                    // The card's headline time is the number the server stored the
                    // run under, not the page's stopwatch: a completion clamps a
                    // claim to the wall clock it saw, and a card that printed its
                    // own clock would disagree with the record line beside it.
                    const shownFromServer = await waitForSolo(`document.querySelector('#modal-root .modal')?.innerText.includes(${JSON.stringify(gfmt(c2.run.time_ms))})`, 4000);
                    if (!shownFromServer) a11yProblems.push('the result card did not print the time the server stored (' + gfmt(c2.run.time_ms) + '): ' + JSON.stringify((await evaluate(cdp, `document.querySelector('#modal-root .modal')?.innerText || ''`)).slice(0, 160)));
                    const wantMissed = 'Rekor tetap ' + gfmt(c2.personal_best.time_ms) + ' — terpaut ' + gfmt(c2.personal_best.gap_ms) + '.';
                    const missedCard = await waitForSolo(`document.querySelector('#modal-root .modal')?.innerText.includes(${JSON.stringify(wantMissed)})`, 4000);
                    const missedSaid = await waitForSolo(`document.querySelector('.play-stage [role="status"]')?.textContent.includes(${JSON.stringify('terpaut ' + gfmt(c2.personal_best.gap_ms))})`, 4000);
                    if (!missedCard) a11yProblems.push('the result card did not name the record the slower run missed as ' + JSON.stringify(wantMissed) + ': ' + JSON.stringify((await evaluate(cdp, `document.querySelector('#modal-root .modal')?.innerText || ''`)).slice(0, 200)));
                    if (!missedSaid) a11yProblems.push('the live region did not speak the missed record: ' + JSON.stringify((await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`)).slice(0, 200)));
                    if (missedCard && missedSaid) a11yNotes.push('missed record ' + JSON.stringify(wantMissed));
                  }
                }
              }
            }
          }
          // The group strip picks which move grid is open, so it is a tablist over
          // one tabpanel; the palette swatches used to be nameless colour dots
          // whose chosen state lived only in the `.active` class.
          const groups = await evaluate(cdp, `(() => {
            const strip = document.querySelector('.move-groups');
            if (!strip) return null;
            const tabs = [...strip.querySelectorAll('button')];
            const panel = document.getElementById('play-move-grid');
            const sel = tabs.filter((b) => b.getAttribute('aria-selected') === 'true');
            return {
              role: strip.getAttribute('role'),
              label: strip.getAttribute('aria-label') || '',
              total: tabs.length,
              wired: tabs.filter((b) => b.getAttribute('role') === 'tab' && b.id && b.getAttribute('aria-controls') === 'play-move-grid' && /^(0|-1)$/.test(b.getAttribute('tabindex') || '')).length,
              selected: sel.length,
              roving: tabs.filter((b) => b.getAttribute('tabindex') === '0').length,
              panel: panel ? panel.getAttribute('role') : null,
              labelled: panel ? panel.getAttribute('aria-labelledby') : null,
              selId: sel[0] ? sel[0].id : null,
            };
          })()`);
          if (!groups) a11yProblems.push('the Play move group strip is missing');
          else if (groups.role !== 'tablist' || !groups.label) a11yProblems.push('the move group strip is not a labelled tablist: ' + JSON.stringify(groups));
          else if (!groups.total || groups.wired !== groups.total) a11yProblems.push('not every move group is a wired tab: ' + JSON.stringify(groups));
          else if (groups.selected !== 1 || groups.roving !== 1) a11yProblems.push('the move group strip does not keep exactly one selected tab: ' + JSON.stringify(groups));
          else if (groups.panel !== 'tabpanel' || groups.labelled !== groups.selId) a11yProblems.push('the move grid is not the panel of the selected group: ' + JSON.stringify(groups));
          else a11yNotes.push('move groups ' + groups.total + ' tabs');
          const swatches = await evaluate(cdp, `(() => {
            const row = document.querySelector('.skin-row');
            const dots = [...document.querySelectorAll('.skin-dot')];
            return {
              group: row ? row.getAttribute('role') : null,
              rowLabel: row ? (row.getAttribute('aria-label') || '') : null,
              total: dots.length,
              named: dots.filter((d) => (d.getAttribute('aria-label') || '').trim().length > 0).length,
              pressed: dots.filter((d) => /^(true|false)$/.test(d.getAttribute('aria-pressed') || '')).length,
              on: dots.filter((d) => d.getAttribute('aria-pressed') === 'true').length,
            };
          })()`);
          if (!swatches.total) a11yProblems.push('no palette swatches on the Play page');
          else if (swatches.group !== 'group' || !swatches.rowLabel) a11yProblems.push('the palette row is not a labelled group: ' + JSON.stringify(swatches));
          else if (swatches.named !== swatches.total || swatches.pressed !== swatches.total) a11yProblems.push('a palette swatch has no accessible name or pressed state: ' + JSON.stringify(swatches));
          else if (swatches.on !== 1) a11yProblems.push('the palette row does not mark exactly one swatch active: ' + JSON.stringify(swatches));
          else a11yNotes.push('palette swatches ' + swatches.named + '/' + swatches.total + ' named');
          // First-run guided flow (QUALITY C4): pick puzzle -> scramble -> turn
          // -> solve, with persisted progress and a hide control.
          await evaluate(cdp, `localStorage.removeItem('rubhysant_first_run_v1')`);
          const loadedFirstRun = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=firstrun#/play/cube-3' });
          await loadedFirstRun;
          const firstRunReady = await waitForSolo(`document.querySelectorAll('.move-btn').length > 0 && !!document.querySelector('[data-first-run]:not(.hidden)')`, 10000);
          if (!firstRunReady) a11yProblems.push('the first-run guide did not appear on the 3D Play board');
          else {
            const fr0 = await evaluate(cdp, `(() => { const p = document.querySelector('[data-first-run]'); return { progress: p.querySelector('[data-first-run-progress]')?.textContent || '', steps: p.querySelectorAll('[data-first-run-step]').length, done: p.querySelectorAll('[data-first-run-step][data-done="1"]').length, action: p.querySelector('[data-first-run-action="pick"]')?.textContent || '' }; })()`);
            if (!/0\/4/.test(fr0.progress) || fr0.steps !== 4 || fr0.done !== 0) a11yProblems.push('the first-run guide did not start at 0/4 with four steps: ' + JSON.stringify(fr0));
            else if (!fr0.action) a11yProblems.push('the first-run guide has no quick action to pick a puzzle: ' + JSON.stringify(fr0));
            else {
              await evaluate(cdp, `document.querySelector('[data-first-run-action="pick"]')?.click()`);
              const picked = await waitForSolo(`location.hash.includes('#/play/cube-2') && /1\\/4/.test(document.querySelector('[data-first-run-progress]')?.textContent || '') && document.querySelector('[data-first-run-step="pick"]')?.dataset.done === '1'`, 10000);
              if (!picked) a11yProblems.push('the first-run pick step did not open 2×2 at 1/4: ' + JSON.stringify(await evaluate(cdp, `({ hash: location.hash, progress: document.querySelector('[data-first-run-progress]')?.textContent || '', pick: document.querySelector('[data-first-run-step="pick"]')?.dataset.done || '' })`)));
              else {
                await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('.play-actions .btn')].find((x) => /Kocok|Scramble/.test(x.innerText || '')); if (b) b.click(); })()`);
                const scrambled = await waitForSolo(`/2\\/4/.test(document.querySelector('[data-first-run-progress]')?.textContent || '') && document.querySelector('[data-first-run-step="scramble"]')?.dataset.done === '1' && [...document.querySelectorAll('.toast')].some((x) => /Kocok|Scramble/.test(x.innerText || ''))`, 6000);
                if (!scrambled) a11yProblems.push('the first-run scramble step did not mark progress: ' + JSON.stringify(await evaluate(cdp, `({ progress: document.querySelector('[data-first-run-progress]')?.textContent || '', scramble: document.querySelector('[data-first-run-step="scramble"]')?.dataset.done || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText) })`)));
                else {
                  await evaluate(cdp, `document.querySelector('.move-btn')?.click()`);
                  const turned = await waitForSolo(`/3\\/4/.test(document.querySelector('[data-first-run-progress]')?.textContent || '') && document.querySelector('[data-first-run-step="turn"]')?.dataset.done === '1'`, 6000);
                  if (!turned) a11yProblems.push('the first-run turn step did not mark progress after a move: ' + JSON.stringify(await evaluate(cdp, `({ progress: document.querySelector('[data-first-run-progress]')?.textContent || '', turn: document.querySelector('[data-first-run-step="turn"]')?.dataset.done || '' })`)));
                  else {
                    await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('.play-actions .btn')].find((x) => /Solver|Solve/.test(x.innerText || '')); if (b) b.click(); })()`);
                    const solved = await waitForSolo(`/4\\/4/.test(document.querySelector('[data-first-run-progress]')?.textContent || '') && !!document.querySelector('[data-first-run-complete]')`, 20000);
                    if (!solved) a11yProblems.push('the first-run solve step did not finish at 4/4: ' + JSON.stringify(await evaluate(cdp, `({ progress: document.querySelector('[data-first-run-progress]')?.textContent || '', solve: document.querySelector('[data-first-run-step="solve"]')?.dataset.done || '', complete: !!document.querySelector('[data-first-run-complete]') })`)));
                    else {
                      const frDone = await evaluate(cdp, `(() => { const raw = JSON.parse(localStorage.getItem('rubhysant_first_run_v1') || '{}'); return { pick: !!raw.pick, scramble: !!raw.scramble, turn: !!raw.turn, solve: !!raw.solve, hidden: !!raw.hidden }; })()`);
                      if (!frDone.pick || !frDone.scramble || !frDone.turn || !frDone.solve) a11yProblems.push('the first-run progress was not persisted: ' + JSON.stringify(frDone));
                      else {
                        await evaluate(cdp, `document.querySelector('[data-first-run-hide]')?.click()`);
                        await sleep(100);
                        const hidden = await evaluate(cdp, `document.querySelector('[data-first-run]')?.classList.contains('hidden') && JSON.parse(localStorage.getItem('rubhysant_first_run_v1') || '{}').hidden === true`);
                        if (!hidden) a11yProblems.push('hiding the first-run guide did not persist: ' + JSON.stringify(await evaluate(cdp, `({ hidden: document.querySelector('[data-first-run]')?.classList.contains('hidden'), raw: localStorage.getItem('rubhysant_first_run_v1') })`)));
                        else a11yNotes.push('first-run guide 4 steps + progress + hide/persist');
                      }
                    }
                  }
                }
              }
            }
          }
          // First-run interactive how-to-play guide: auto-opens once, advances
          // through real targets, stores the seen flag, reopens and closes with Esc.
          await evaluate(cdp, `localStorage.removeItem('rubhysant_play_tour_v1')`);
          const loadedTour = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=tour#/play/cube-3' });
          await loadedTour;
          const tourReady = await waitForSolo(`document.querySelectorAll('.move-btn').length > 0 && !!document.querySelector('.play-stage canvas')`, 10000);
          const tourShown = tourReady && await waitForSolo(`!document.querySelector('[data-play-tour]')?.classList.contains('hidden')`, 4000);
          if (!tourShown) a11yProblems.push('the first-run how-to-play guide did not open automatically on the 3D Play board');
          else {
            const tour1 = await evaluate(cdp, `(() => { const t = document.querySelector('[data-play-tour]'); return { step: t.dataset.step, target: t.dataset.target, title: t.querySelector('[data-tour-title]')?.textContent || '', body: t.querySelector('[data-tour-body]')?.textContent || '', stepText: t.querySelector('[data-tour-step]')?.textContent || '', next: t.querySelector('[data-tour-next]')?.textContent || '', focus: document.querySelectorAll('.tour-focus').length, focusStage: document.querySelector('.play-stage')?.classList.contains('tour-focus') || false, role: t.getAttribute('role'), label: t.getAttribute('aria-labelledby') }; })()`);
            if (tour1.step !== '1' || !tour1.title || !tour1.body || !tour1.focusStage || tour1.focus !== 1) a11yProblems.push('the how-to-play guide did not start on the board step with a highlighted target: ' + JSON.stringify(tour1));
            else if (tour1.role !== 'dialog' || tour1.label !== 'play-tour-title') a11yProblems.push('the how-to-play guide is not a labelled dialog: ' + JSON.stringify(tour1));
            else {
              await evaluate(cdp, `document.querySelector('[data-tour-next]')?.click()`);
              await sleep(80);
              const tour2 = await evaluate(cdp, `(() => { const t = document.querySelector('[data-play-tour]'); return { step: t.dataset.step, target: t.dataset.target, title: t.querySelector('[data-tour-title]')?.textContent || '', body: t.querySelector('[data-tour-body]')?.textContent || '', focusCanvas: document.querySelector('.play-stage canvas')?.classList.contains('tour-focus') || false, focus: document.querySelectorAll('.tour-focus').length }; })()`);
              await evaluate(cdp, `document.querySelector('[data-tour-next]')?.click()`);
              await sleep(80);
              const tour3 = await evaluate(cdp, `(() => { const t = document.querySelector('[data-play-tour]'); return { step: t.dataset.step, target: t.dataset.target, focusConsole: document.querySelector('.move-console')?.classList.contains('tour-focus') || false, focus: document.querySelectorAll('.tour-focus').length }; })()`);
              if (tour2.step !== '2' || tour2.target !== 'camera' || !tour2.focusCanvas || tour2.focus !== 1) a11yProblems.push('the guide did not advance to the camera step: ' + JSON.stringify(tour2));
              else if (tour3.step !== '3' || tour3.target !== 'console' || !tour3.focusConsole || tour3.focus !== 1) a11yProblems.push('the guide did not advance to the console step: ' + JSON.stringify(tour3));
              else {
                await evaluate(cdp, `document.querySelector('[data-tour-next]')?.click()`);
                await sleep(80);
                const tour4 = await evaluate(cdp, `(() => { const t = document.querySelector('[data-play-tour]'); return { step: t.dataset.step, target: t.dataset.target, focusTimer: document.querySelector('[data-inspection-start]')?.classList.contains('tour-focus') || false, next: t.querySelector('[data-tour-next]')?.textContent || '', focus: document.querySelectorAll('.tour-focus').length }; })()`);
                if (tour4.step !== '4' || tour4.target !== 'timer' || !tour4.focusTimer || tour4.focus !== 1) a11yProblems.push('the guide did not finish on the timer step: ' + JSON.stringify(tour4));
                else {
                  await evaluate(cdp, `document.querySelector('[data-tour-next]')?.click()`);
                  await sleep(100);
                  const tourDone = await evaluate(cdp, `({ hidden: document.querySelector('[data-play-tour]')?.classList.contains('hidden'), flag: localStorage.getItem('rubhysant_play_tour_v1'), focus: document.querySelectorAll('.tour-focus').length, said: document.querySelector('.play-stage [role="status"]')?.textContent || '' })`);
                  if (!tourDone.hidden || tourDone.flag !== '1' || tourDone.focus !== 0) a11yProblems.push('finishing the guide did not hide it and store the seen flag: ' + JSON.stringify(tourDone));
                  else {
                    await evaluate(cdp, `document.querySelector('[data-play-tour-open]')?.click()`);
                    await sleep(100);
                    const reopened = await evaluate(cdp, `!document.querySelector('[data-play-tour]')?.classList.contains('hidden')`);
                    await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
                    await sleep(80);
                    const closedByEsc = await evaluate(cdp, `document.querySelector('[data-play-tour]')?.classList.contains('hidden')`);
                    if (!reopened || !closedByEsc) a11yProblems.push('the how-to-play guide did not reopen from Cara bermain or close with Esc: ' + JSON.stringify({ reopened, closedByEsc }));
                    else a11yNotes.push('how-to-play guide 4 steps + targets + reopen/Esc');
                  }
                }
              }
            }
          }
          // Q3 play-quality sprint: 15 s inspection + penalty + TPS, then a fresh
          // board for hover highlight/arrow, pointer drag-to-turn and move queue.
          const loadedInteract = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=interact#/play/cube-3' });
          await loadedInteract;
          const interactReady = await waitForSolo(`document.querySelectorAll('.move-btn').length > 0 && !!document.querySelector('.play-stage canvas')`, 10000);
          if (!interactReady) a11yProblems.push('the 3D Play board did not render for the interaction check');
          else {
            await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('.play-panel button')].find((x) => /Putar Otomatis/.test(x.innerText || '')); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); })()`);
            await sleep(150);
            const inspectStart = await evaluate(cdp, `(() => { const b = document.querySelector('[data-inspection-start]'); if (!b) return null; b.click(); const stage = document.querySelector('.play-stage'); return { disabled: b.disabled, state: stage.dataset.inspection, timer: document.querySelector('.play-stage [role="timer"] b')?.textContent || '' }; })()`);
            if (!inspectStart) a11yProblems.push('no 15-second inspection control on the Play board');
            else if (inspectStart.state !== 'running' || !inspectStart.disabled) a11yProblems.push('inspection did not start or lock the button: ' + JSON.stringify(inspectStart));
            else {
              const cancelUi = await evaluate(cdp, `(() => { const b = document.querySelector('[data-inspection-cancel]'); return b ? { found: true, hidden: b.classList.contains('hidden') || b.offsetParent === null, label: b.getAttribute('aria-label') || '', text: (b.innerText || '').trim() } : { found: false }; })()`);
              if (!cancelUi || !cancelUi.found || cancelUi.hidden || !/Batalkan inspeksi/.test(cancelUi.label) || !/Batalkan inspeksi/.test(cancelUi.text)) a11yProblems.push('the running inspection has no visible touch Cancel button: ' + JSON.stringify(cancelUi));
              else {
                await evaluate(cdp, `document.querySelector('[data-inspection-cancel]')?.click()`);
                const cancelSaid = await waitForSolo(`/dibatalkan|cancelled/i.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 1500);
                const inspectCancel = await evaluate(cdp, `({ state: document.querySelector('.play-stage').dataset.inspection, disabled: document.querySelector('[data-inspection-start]')?.disabled, timer: document.querySelector('.play-stage [role="timer"] b')?.textContent || '', call: document.querySelector('.play-stage').dataset.inspectionCall || '', cancelHidden: document.querySelector('[data-inspection-cancel]')?.classList.contains('hidden') ?? true })`);
                if (!cancelSaid || inspectCancel.state !== 'idle' || inspectCancel.disabled || inspectCancel.call || !/^0\.00s$/.test(inspectCancel.timer) || !inspectCancel.cancelHidden) a11yProblems.push('Cancel inspection button did not cancel cleanly: ' + JSON.stringify({ cancelSaid, ...inspectCancel }));
                else a11yNotes.push('Cancel inspection button + touch');
              }
              await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true, cancelable: true }))`);
              await sleep(150);
              const iStart = await evaluate(cdp, `({ state: document.querySelector('.play-stage').dataset.inspection, disabled: document.querySelector('[data-inspection-start]')?.disabled, cancelHidden: document.querySelector('[data-inspection-cancel]')?.classList.contains('hidden') ?? true })`);
              if (iStart.state !== 'running' || !iStart.disabled || iStart.cancelHidden) a11yProblems.push('I did not start inspection: ' + JSON.stringify(iStart));
              await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
              const escSaid = await waitForSolo(`/dibatalkan|cancelled/i.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 1500);
              const escCancel = await evaluate(cdp, `({ state: document.querySelector('.play-stage').dataset.inspection, disabled: document.querySelector('[data-inspection-start]')?.disabled, timer: document.querySelector('.play-stage [role="timer"] b')?.textContent || '', call: document.querySelector('.play-stage').dataset.inspectionCall || '' })`);
              if (!escSaid || escCancel.state !== 'idle' || escCancel.disabled || escCancel.call || !/^0\.00s$/.test(escCancel.timer)) a11yProblems.push('Escape did not cancel inspection cleanly: ' + JSON.stringify({ escSaid, ...escCancel }));
              else a11yNotes.push('I starts + Esc cancels inspection');
              await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true, cancelable: true }))`);
              await sleep(300);
              const inspectTick = await evaluate(cdp, `document.querySelector('.play-stage [role="timer"] b')?.textContent || ''`);
              if (!/^1[45]\.\d\ds$/.test(inspectTick) || inspectTick === inspectStart.timer) a11yProblems.push('inspection countdown did not tick from 15 s: ' + JSON.stringify({ start: inspectStart.timer, tick: inspectTick }));
              const inspectLog = await evaluate(cdp, `(async () => {
                const stage = document.querySelector('.play-stage');
                const el = stage?.querySelector('[role="status"]');
                const chip = document.querySelector('[data-inspection-callout]');
                const log = [];
                const seen = new Set();
                const rec = () => {
                  const said = (el?.textContent || '').trim();
                  const call = stage?.dataset.inspectionCall || '';
                  const chipText = chip && chip.style.display !== 'none' ? (chip.textContent || '').trim() : '';
                  for (const [kind, val] of [['said', said], ['call', call], ['chip', chipText]]) {
                    if (!val) continue;
                    const k = kind + ':' + val;
                    if (!seen.has(k)) { seen.add(k); log.push(k); }
                  }
                };
                for (let i = 0; i < 80 && stage?.dataset.inspection !== 'over'; i++) {
                  rec();
                  await new Promise((r) => setTimeout(r, 250));
                }
                rec();
                return { ended: stage?.dataset.inspection === 'over', log };
              })()`);
              if (!inspectLog || !inspectLog.ended) a11yProblems.push('inspection did not end after 15 s: ' + JSON.stringify(inspectLog));
              else {
                const saw8 = inspectLog.log.some((x) => x === 'call:8' || x === 'said:8 detik' || x === 'said:8 seconds' || x === 'chip:8 detik' || x === 'chip:8 seconds');
                const saw12 = inspectLog.log.some((x) => x === 'call:12' || x === 'said:12 detik' || x === 'said:12 seconds' || x === 'chip:12 detik' || x === 'chip:12 seconds');
                if (!saw8 || !saw12) a11yProblems.push('inspection did not call 8 s and 12 s: ' + JSON.stringify(inspectLog.log));
                else a11yNotes.push('inspection calls 8s + 12s');
              }
              await waitForSolo(`(document.querySelector('.play-stage [role="status"]')?.textContent || '').includes('+2') || (document.querySelector('.play-stage [role="status"]')?.textContent || '').includes('penalti')`, 2000);
              const inspectOver = await evaluate(cdp, `({ state: document.querySelector('.play-stage').dataset.inspection, timer: document.querySelector('.play-stage [role="timer"] b')?.textContent || '', said: document.querySelector('.play-stage [role="status"]')?.textContent || '', call: document.querySelector('.play-stage').dataset.inspectionCall || '', calloutShown: !!document.querySelector('[data-inspection-callout]') && document.querySelector('[data-inspection-callout]').style.display !== 'none' })`);
              if (inspectOver.state !== 'over') a11yProblems.push('inspection did not reach the over state: ' + JSON.stringify(inspectOver));
              if (!/\+2|penalti/.test(inspectOver.said)) a11yProblems.push('inspection overrun did not announce the +2 s penalty: ' + JSON.stringify(inspectOver.said));
              else if (inspectOver.call || inspectOver.calloutShown) a11yProblems.push('inspection callout stayed visible after time ran out: ' + JSON.stringify(inspectOver));
              await evaluate(cdp, `(() => { const inp = document.querySelector('.move-console input'); inp.value = 'R'; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
              await sleep(220);
              const afterMove = await evaluate(cdp, `({ state: document.querySelector('.play-stage').dataset.inspection, timer: document.querySelector('.play-stage [role="timer"] b')?.textContent || '', tps: document.querySelector('[data-tps] b')?.textContent || '', hist: document.querySelectorAll('.history span').length })`);
              const tsec = parseFloat(afterMove.timer);
              if (afterMove.state !== 'solve' || !(tsec >= 2.0)) a11yProblems.push('solve timer did not include the +2 s inspection penalty: ' + JSON.stringify(afterMove));
              else if (!(parseFloat(afterMove.tps) > 0)) a11yProblems.push('TPS did not update after the first move: ' + JSON.stringify(afterMove));
              else a11yNotes.push('inspection 15s + penalty ' + afterMove.timer + ' · TPS ' + afterMove.tps);
            }
            const loadedDrag = waitLoad();
            await cdp.send('Page.navigate', { url: base + '/?smoke=drag#/play/cube-3' });
            await loadedDrag;
            const dragReady = await waitForSolo(`document.querySelectorAll('.move-btn').length > 0 && !!document.querySelector('.play-stage canvas')`, 10000);
            if (!dragReady) a11yProblems.push('the 3D Play board did not render for drag-to-turn');
            else {
              await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('.play-panel button')].find((x) => /Putar Otomatis/.test(x.innerText || '')); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); })()`);
              await sleep(200);
              const rect = await evaluate(cdp, `(() => { const r = document.querySelector('.play-stage canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
              let hit = null;
              const cx = rect.x + rect.w * 0.5, cy = rect.y + rect.h * 0.5;
              const offsets = [[0,0],[0.08,0],[-0.08,0],[0,0.08],[0,-0.08],[0.14,0.1],[-0.14,0.1],[0.14,-0.1],[-0.14,-0.1],[0.2,0],[-0.2,0],[0,0.18],[0,-0.18],[0.1,0.16],[-0.1,0.16]];
              for (const [ox, oy] of offsets) {
                const x = Math.round(cx + ox * rect.w), y = Math.round(cy + oy * rect.h);
                await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
                await sleep(30);
                const hov = await evaluate(cdp, `(() => { const c = document.querySelector('.play-stage canvas'); const h = document.querySelector('[data-turn-hint]'); return { layer: c.dataset.hoverLayer || '', sticker: c.dataset.hoverSticker || '', active: h?.dataset.active || '', face: h?.dataset.face || '', deg: parseFloat(h?.dataset.angleDeg || 'NaN') }; })()`);
                if (hov.layer && hov.active === '1' && hov.face) { hit = { x, y, ...hov }; break; }
              }
              if (!hit) a11yProblems.push('hovering a visible 3D sticker did not highlight its layer or draw the turn arrow');
              else {
                a11yNotes.push('hover layer ' + hit.layer + ' (' + hit.face + ') + arrow');
                const rad = (hit.deg || 0) * Math.PI / 180;
                const dist = 110;
                const ex = hit.x + Math.cos(rad) * dist, ey = hit.y + Math.sin(rad) * dist;
                await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hit.x, y: hit.y, button: 'left', buttons: 1, clickCount: 1 });
                let draggingSeen = false;
                for (let s = 1; s <= 6; s++) {
                  const x = Math.round(hit.x + (ex - hit.x) * s / 6), y = Math.round(hit.y + (ey - hit.y) * s / 6);
                  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
                  await sleep(35);
                  const dr = await evaluate(cdp, `(() => { const h = document.querySelector('[data-turn-hint]'); return { drag: h?.dataset.dragging || '', ang: parseFloat(h?.dataset.angle || '0') }; })()`);
                  if (dr.drag === '1' && Math.abs(dr.ang) > 0.1) draggingSeen = true;
                }
                await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(ex), y: Math.round(ey), button: 'left', buttons: 0, clickCount: 1 });
                await sleep(260);
                const afterDrag = await evaluate(cdp, `({ chips: document.querySelectorAll('.history span').length, tps: document.querySelector('[data-tps] b')?.textContent || '' })`);
                if (!draggingSeen) a11yProblems.push('dragging a sticker did not rotate the layer with the pointer');
                else if (afterDrag.chips !== 1) a11yProblems.push('releasing the drag did not snap one 90° turn into history: ' + JSON.stringify(afterDrag));
                else a11yNotes.push('drag turn follows pointer → 1 move + TPS ' + afterDrag.tps);
                await evaluate(cdp, `(() => { for (const k of ['f', 'u']) window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); })()`);
                await sleep(40);
                const qBusy = await evaluate(cdp, `Number(document.querySelector('.play-stage canvas')?.dataset.queue || '0')`);
                let qDone = { queue: -1, chips: 0 };
                for (let w = 0; w < 45; w++) {
                  await sleep(100);
                  qDone = await evaluate(cdp, `({ queue: Number(document.querySelector('.play-stage canvas')?.dataset.queue || '0'), chips: document.querySelectorAll('.history span').length })`);
                  if (qDone.queue === 0) break;
                }
                if (!(qBusy >= 1)) a11yProblems.push('a rapid second move was not queued behind the first: queue=' + qBusy);
                else if (qDone.queue !== 0 || qDone.chips !== 3) a11yProblems.push('the move queue did not drain into three history moves: ' + JSON.stringify(qDone));
                else a11yNotes.push('move queue drained → 3 moves');
                // Standard 3×3 notation: the palette exposes Wide/Slices groups
                // with Rw and M buttons on the 3×3 board.
                const sliceParity = await evaluate(cdp, `(() => {
                  const strip = document.querySelector('.move-groups');
                  const tabs = strip ? [...strip.querySelectorAll('button')] : [];
                  const labels = tabs.map((b) => (b.innerText || '').trim());
                  const wideTab = tabs.find((b) => /Lebar|Wide/.test(b.innerText || ''));
                  const sliceTab = tabs.find((b) => /Irisan|Slices/.test(b.innerText || ''));
                  if (wideTab) wideTab.click();
                  const wideBtns = [...document.querySelectorAll('#play-move-grid .move-btn')].map((b) => (b.innerText || '').trim());
                  if (sliceTab) sliceTab.click();
                  const sliceBtns = [...document.querySelectorAll('#play-move-grid .move-btn')].map((b) => (b.innerText || '').trim());
                  return { labels, wideBtns, sliceBtns };
                })()`);
                if (!sliceParity.wideBtns.includes('Rw') || !sliceParity.wideBtns.includes("Rw'") || !sliceParity.sliceBtns.includes('M') || !sliceParity.sliceBtns.includes("M'")) a11yProblems.push('the 3×3 move palette is missing its wide/slice groups: ' + JSON.stringify(sliceParity));
                else a11yNotes.push("3×3 wide/slice palette Rw/Rw' + M/M'");
              }
            }
          }
          // 4D+ boards use the same direct manipulation as 3D: hovering a sticker
          // lights its whole cell layer and shows the rotation plane, and dragging
          // picks the plane whose projected tangent matches the pointer.
          const loadedNdDrag = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=nddrag#/play/hyper-24' });
          await loadedNdDrag;
          const ndDragReady = await waitForSolo(`document.querySelectorAll('.move-btn').length > 0 && !!document.querySelector('.play-stage canvas')`, 10000);
          if (!ndDragReady) a11yProblems.push('the 4D Play board did not render for drag-to-turn');
          else {
            const ndScramble = await evaluate(cdp, `document.querySelector('[data-scramble="sequence"] .scramble-tokens')?.textContent || ''`);
            if (!ndScramble.includes('(') || ndScramble.includes('@')) a11yProblems.push('the 4D scramble sequence does not use friendly plane labels: ' + JSON.stringify(ndScramble.slice(0, 100)));
            else a11yNotes.push('4D scramble ' + ndScramble.trim().split(' ').length + ' plane labels');
            await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('.play-panel button')].find((x) => /Putar Otomatis|Auto.rotate/i.test(x.innerText || '')); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); })()`);
            await sleep(200);
            const ndRect = await evaluate(cdp, `(() => { const r = document.querySelector('.play-stage canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
            let ndHit = null;
            const ncx = ndRect.x + ndRect.w * 0.5, ncy = ndRect.y + ndRect.h * 0.5;
            for (let oy = -0.25; oy <= 0.25 && !ndHit; oy += 0.05) {
              for (let ox = -0.25; ox <= 0.25 && !ndHit; ox += 0.05) {
                const x = Math.round(ncx + ox * ndRect.w), y = Math.round(ncy + oy * ndRect.h);
                await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
                await sleep(20);
                const hov = await evaluate(cdp, `(() => { const c = document.querySelector('.play-stage canvas'); const h = document.querySelector('[data-turn-hint]'); return { layer: c.dataset.hoverLayer || '', sticker: c.dataset.hoverSticker || '', active: h?.dataset.active || '', face: h?.dataset.face || '', deg: parseFloat(h?.dataset.angleDeg || 'NaN') }; })()`);
                if (hov.layer && hov.active === '1' && (hov.face || '').includes('(')) { ndHit = { x, y, ...hov }; break; }
              }
            }
            if (!ndHit) a11yProblems.push('hovering a 4D sticker did not highlight its cell layer or draw the plane arrow');
            else {
              a11yNotes.push('4D hover layer ' + ndHit.layer + ' (' + ndHit.face + ') + arrow');
              const ndRad = (ndHit.deg || 0) * Math.PI / 180;
              const ndDist = 90;
              const ndEx = ndHit.x + Math.cos(ndRad) * ndDist, ndEy = ndHit.y + Math.sin(ndRad) * ndDist;
              await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ndHit.x, y: ndHit.y, button: 'left', buttons: 1, clickCount: 1 });
              let ndDragging = false;
              for (let s = 1; s <= 6; s++) {
                const x = Math.round(ndHit.x + (ndEx - ndHit.x) * s / 6), y = Math.round(ndHit.y + (ndEy - ndHit.y) * s / 6);
                await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
                await sleep(35);
                const dr = await evaluate(cdp, `(() => { const h = document.querySelector('[data-turn-hint]'); return { drag: h?.dataset.dragging || '', ang: parseFloat(h?.dataset.angle || '0'), face: h?.dataset.face || '' }; })()`);
                if (dr.drag === '1' && Math.abs(dr.ang) > 0.1 && (dr.face || '').includes('(')) ndDragging = true;
              }
              await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(ndEx), y: Math.round(ndEy), button: 'left', buttons: 0, clickCount: 1 });
              await sleep(320);
              const ndAfter = await evaluate(cdp, `({ chips: document.querySelectorAll('.history span').length, label: document.querySelector('.history span')?.innerText || '', tps: document.querySelector('[data-tps] b')?.textContent || '' })`);
              if (!ndDragging) a11yProblems.push('dragging a 4D sticker did not rotate its cell layer with the pointer');
              else if (ndAfter.chips !== 1 || !(ndAfter.label || '').includes('(')) a11yProblems.push('releasing the 4D drag did not snap one plane turn into history: ' + JSON.stringify(ndAfter));
              else {
                a11yNotes.push('4D drag turn → ' + ndAfter.label + ' + TPS ' + ndAfter.tps);
                const ndCopy = await evaluate(cdp, `(async () => {
                  const btn = [...document.querySelectorAll('.play-panel button')].find((b) => (b.getAttribute('aria-label') || '') === 'Salin riwayat');
                  if (!btn) return { found: false };
                  let copied = null;
                  try {
                    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { copied = text; } } });
                  } catch (e) { return { found: true, error: String(e) }; }
                  btn.click();
                  for (let i = 0; i < 30 && copied === null; i++) await new Promise((r) => setTimeout(r, 20));
                  return { found: true, copied };
                })()`);
                if (!ndCopy || !ndCopy.found) a11yProblems.push('the 4D Play history has no Salin riwayat button');
                else if (!ndCopy.copied || !ndCopy.copied.includes('(') || ndCopy.copied.includes('@')) a11yProblems.push('4D Copy history does not copy the friendly plane label: ' + JSON.stringify(ndCopy));
                else a11yNotes.push('4D history copy ' + ndCopy.copied + ' plane label');
              }
            }
          }
          // 4D puzzles expose rotation-lens sliders. Their range inputs used to have
          // only a sibling <label> with the axis letters and no for/id, so a screen
          // reader announced an unnamed slider with no degree value.
          const loadedLens = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=lens#/play/hyper-24' });
          await loadedLens;
          const lensReady = await waitForSolo(`document.querySelectorAll('.lens-row input[type="range"]').length > 0`, 10000);
          if (!lensReady) a11yProblems.push('a 4D puzzle rendered no lens sliders');
          else {
            const lens = await evaluate(cdp, `(() => {
              const rows = [...document.querySelectorAll('.lens-row')];
              const inputs = rows.map((row) => row.querySelector('input[type="range"]')).filter(Boolean);
              return {
                rows: rows.length,
                labelled: inputs.filter((i) => (i.getAttribute('aria-label') || '').trim().length > 0).length,
                named: inputs.filter((i) => /Lensa Dimensi (XW|YW|ZW)/.test(i.getAttribute('aria-label') || '')).length,
                valuetext: inputs.filter((i) => /°/.test(i.getAttribute('aria-valuetext') || '')).length,
                labels: inputs.map((i) => i.getAttribute('aria-label')),
              };
            })()`);
            if (!lens.rows || lens.labelled !== lens.rows) a11yProblems.push('a 4D lens slider has no accessible name: ' + JSON.stringify(lens));
            else if (lens.named !== lens.rows) a11yProblems.push('a 4D lens slider name lacks its axis plane: ' + JSON.stringify(lens.labels));
            else if (lens.valuetext !== lens.rows) a11yProblems.push('a 4D lens slider has no degree aria-valuetext: ' + JSON.stringify(lens.labels));
            else a11yNotes.push('lens sliders ' + lens.labelled + '/' + lens.rows + ' labelled');
            const lensReset = await evaluate(cdp, `(async () => {
              const first = document.querySelector('.lens-row input[type="range"]');
              if (!first) return null;
              first.value = '1.57';
              first.dispatchEvent(new Event('input', { bubbles: true }));
              const before = first.value;
              const btn = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '') === 'Reset lensa');
              if (!btn) return { before, button: false };
              btn.click();
              await new Promise((r) => setTimeout(r, 120));
              const inputs = [...document.querySelectorAll('.lens-row input[type="range"]')];
              const outs = [...document.querySelectorAll('.lens-row output')];
              return {
                before,
                button: true,
                after: inputs.map((i) => i.value),
                outs: outs.map((o) => o.textContent),
                valuetext: inputs.map((i) => i.getAttribute('aria-valuetext')),
                said: document.querySelector('.play-stage [role="status"]')?.textContent || '',
              };
            })()`);
            if (!lensReset || !lensReset.button) a11yProblems.push('the 4D lens panel has no Reset lensa button: ' + JSON.stringify(lensReset));
            else if (lensReset.before !== '1.57') a11yProblems.push('the lens slider did not take the test value: ' + JSON.stringify(lensReset));
            else if (!lensReset.after.every((v) => v === '0') || !lensReset.outs.every((v) => v === '0°') || !lensReset.valuetext.every((v) => v === '0°')) a11yProblems.push('Reset lensa did not zero every lens plane: ' + JSON.stringify(lensReset));
            else if (!/Semua lensa dimensi direset/.test(lensReset.said)) a11yProblems.push('Reset lensa did not announce the lens reset: ' + JSON.stringify(lensReset.said));
            else a11yNotes.push('lens reset ' + lensReset.after.length + '/' + lensReset.after.length + ' + spoken');
            const lensActive = await evaluate(cdp, `(() => {
              const rows = [...document.querySelectorAll('.lens-row')];
              if (rows.length < 2) return { rows: rows.length };
              const second = rows[1].querySelector('input[type="range"]');
              second.focus();
              second.value = '0.5';
              second.dispatchEvent(new Event('input', { bubbles: true }));
              second.blur();
              window.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
              const vals = [...document.querySelectorAll('.lens-row input[type="range"]')].map((i) => i.value);
              const marks = [...document.querySelectorAll('.lens-row')].map((r) => ({ active: r.classList.contains('active'), current: r.getAttribute('aria-current') || '' }));
              return { rows: rows.length, vals, marks };
            })()`);
            if (!lensActive || lensActive.rows < 2) a11yProblems.push('the 4D lens panel has fewer than two lens planes: ' + JSON.stringify(lensActive));
            else if (lensActive.vals[0] !== '0' || Math.abs(parseFloat(lensActive.vals[1]) - 0.7) > 0.02) a11yProblems.push('] did not rotate the active lens plane: ' + JSON.stringify(lensActive));
            else if (!lensActive.marks[1]?.active || lensActive.marks[1]?.current !== 'true' || lensActive.marks[0]?.active) a11yProblems.push('the active lens plane is not marked in the slider list: ' + JSON.stringify(lensActive.marks));
            else a11yNotes.push('lens ] rotates active ' + lensActive.vals[1] + ' + marker');
            const camReset = await evaluate(cdp, `(() => {
              const btn = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '') === 'Reset kamera');
              if (!btn) return { button: false };
              btn.click();
              return { button: true };
            })()`);
            if (!camReset || !camReset.button) a11yProblems.push('the Play panel has no Reset kamera button');
            else {
              const camSaid = await waitForSolo(`/Kamera direset/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 2500);
              const lensAfterCam = await evaluate(cdp, `[...document.querySelectorAll('.lens-row input[type="range"]')].map((i) => i.value)`);
              if (!camSaid) a11yProblems.push('Reset kamera did not announce the camera reset');
              else if (Math.abs(parseFloat(lensAfterCam[1] || '0') - 0.7) > 0.02) a11yProblems.push('Reset kamera changed the lens angles: ' + JSON.stringify(lensAfterCam));
              else a11yNotes.push('camera reset + lens kept');
              await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.replaceChildren()`);
              await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))`);
              const homeSaid = await waitForSolo(`/Kamera direset/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 2500);
              const lensAfterHome = await evaluate(cdp, `[...document.querySelectorAll('.lens-row input[type="range"]')].map((i) => i.value)`);
              if (!homeSaid) a11yProblems.push('Home did not reset the camera');
              else if (Math.abs(parseFloat(lensAfterHome[1] || '0') - 0.7) > 0.02) a11yProblems.push('Home changed the lens angles: ' + JSON.stringify(lensAfterHome));
              else {
                await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', shiftKey: true, bubbles: true }))`);
                const lensAfterShiftHome = await evaluate(cdp, `[...document.querySelectorAll('.lens-row input[type="range"]')].map((i) => i.value)`);
                if (!lensAfterShiftHome.every((v) => v === '0')) a11yProblems.push('Shift+Home did not reset every lens plane: ' + JSON.stringify(lensAfterShiftHome));
                else a11yNotes.push('Home + Shift+Home reset camera/lens');
                const planeReset = await evaluate(cdp, `(async () => {
                  const rows = [...document.querySelectorAll('.lens-row')];
                  if (rows.length < 2) return { rows: rows.length };
                  const first = rows[0].querySelector('input[type="range"]');
                  const second = rows[1].querySelector('input[type="range"]');
                  first.value = '0.4'; first.dispatchEvent(new Event('input', { bubbles: true }));
                  second.value = '0.5'; second.dispatchEvent(new Event('input', { bubbles: true }));
                  const btn = rows[0].querySelector('button');
                  const label = btn ? (btn.getAttribute('aria-label') || '') : '';
                  const label2 = rows[1].querySelector('button')?.getAttribute('aria-label') || '';
                  if (btn) btn.click();
                  await new Promise((r) => setTimeout(r, 120));
                  const said = document.querySelector('.play-stage [role="status"]')?.textContent || '';
                  const vals = [first.value, second.value];
                  const out = rows[0].querySelector('output')?.textContent || '';
                  const vt = first.getAttribute('aria-valuetext') || '';
                  first.value = '0.4'; first.dispatchEvent(new Event('input', { bubbles: true }));
                  second.value = '0.5'; second.dispatchEvent(new Event('input', { bubbles: true }));
                  second.focus();
                  second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
                  await new Promise((r) => setTimeout(r, 120));
                  const keySaid = document.querySelector('.play-stage [role="status"]')?.textContent || '';
                  const keyVals = [first.value, second.value];
                  const keyOut = rows[1].querySelector('output')?.textContent || '';
                  second.value = '0.7'; second.dispatchEvent(new Event('input', { bubbles: true }));
                  second.focus();
                  second.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true, cancelable: true }));
                  const bracketVals = [first.value, second.value];
                  const bracketOut = rows[1].querySelector('output')?.textContent || '';
                  second.value = '0'; second.dispatchEvent(new Event('input', { bubbles: true }));
                  second.blur();
                  return { rows: rows.length, label, label2, vals, out, vt, keyVals, keyOut, said, keySaid, bracketVals, bracketOut };
                })()`);
                if (!planeReset || planeReset.rows < 2) a11yProblems.push('the 4D lens panel has fewer than two lens planes for a per-plane reset: ' + JSON.stringify(planeReset));
                else if (!/^Reset lensa /.test(planeReset.label)) a11yProblems.push('the lens row reset button has no plane name: ' + JSON.stringify(planeReset));
                else if (planeReset.vals[0] !== '0' || planeReset.vals[1] !== '0.5' || planeReset.out !== '0°' || planeReset.vt !== '0°') a11yProblems.push('the per-plane lens reset did not zero only that plane: ' + JSON.stringify(planeReset));
                else if (planeReset.keyVals[0] !== '0.4' || planeReset.keyVals[1] !== '0' || planeReset.keyOut !== '0°') a11yProblems.push('Home on a focused lens slider did not reset only that plane: ' + JSON.stringify(planeReset));
                else if (!planeReset.said.includes('Lensa ' + planeReset.label.replace(/^Reset lensa /, '') + ' direset')) a11yProblems.push('the per-plane reset button did not announce the plane reset: ' + JSON.stringify(planeReset));
                else if (!planeReset.keySaid.includes('Lensa ' + planeReset.label2.replace(/^Reset lensa /, '') + ' direset')) a11yProblems.push('Home on a lens slider did not announce the plane reset: ' + JSON.stringify(planeReset));
                else if (planeReset.bracketVals[0] !== '0.4' || Math.abs(parseFloat(planeReset.bracketVals[1]) - 0.5) > 0.02 || !/^2[89]°$/.test(planeReset.bracketOut)) a11yProblems.push('[ on a focused lens slider did not rotate only that plane: ' + JSON.stringify(planeReset));
                else a11yNotes.push('per-plane reset ' + planeReset.label + ' → 0, other kept + Home/[ on slider + spoken');
              }
            }
            // The view buttons used to be 3D only, so a 4D board could be yawed and
            // pitched (arrow keys) but never rolled: the projection had no way to turn
            // around the view axis. The group is open on every hypercube now, and the
            // renderer publishes the pose, so the roll it applies can be read.
            const ndView = await evaluate(cdp, `(() => {
              const tabs = [...document.querySelectorAll('.move-group-btn')];
              const view = tabs.find((b) => /^(Putar Pandangan|Turn View)$/.test((b.innerText || '').trim()));
              if (!view) return { found: false, groups: tabs.map((b) => (b.innerText || '').trim()) };
              const canvas = document.querySelector('.play-stage canvas');
              const before = canvas ? (canvas.dataset.roll || '') : '';
              view.click();
              const btns = [...document.querySelectorAll('#play-move-grid .move-btn')];
              const labels = btns.map((b) => (b.innerText || '').trim());
              const z = btns.find((b) => (b.innerText || '').trim() === 'Z');
              if (z) z.click();
              const afterBtn = canvas ? (canvas.dataset.roll || '') : '';
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
              const afterKey = canvas ? (canvas.dataset.roll || '') : '';
              return { found: true, labels, before, afterBtn, afterKey };
            })()`);
            if (!ndView || !ndView.found) a11yProblems.push('the 4D move palette has no view group: ' + JSON.stringify(ndView));
            else if (ndView.labels.length !== 6) a11yProblems.push('the 4D view group does not offer six view turns: ' + JSON.stringify(ndView.labels));
            else if (Math.abs(parseFloat(ndView.before || '0')) > 0.001) a11yProblems.push('the 4D board did not start unrolled: ' + JSON.stringify(ndView));
            else if (Math.abs(parseFloat(ndView.afterBtn || '0') - 0.35) > 0.02) a11yProblems.push('the 4D Z view button did not roll the board: ' + JSON.stringify(ndView));
            else if (Math.abs(parseFloat(ndView.afterKey || '0') - 0.7) > 0.02) a11yProblems.push('the Z shortcut did not roll the 4D board: ' + JSON.stringify(ndView));
            else a11yNotes.push('4D view roll ' + ndView.afterBtn + '→' + ndView.afterKey);
            // A first-time 4D player has no solver and no tutorial, so the Play page
            // carries one page of its own: the faces, the lens, the view and the
            // console repeat. It has to be reachable by its accessible name and say
            // all four things.
            const ndGuide = await evaluate(cdp, `(() => {
              const btn = [...document.querySelectorAll('.play-actions button')].find((b) => (b.getAttribute('aria-label') || '') === 'Panduan dimensi N');
              if (!btn) return { found: false, labels: [...document.querySelectorAll('.play-actions button')].map((b) => b.getAttribute('aria-label') || '') };
              btn.click();
              const guide = document.querySelector('[data-guide="nd"]');
              const out = {
                found: true,
                title: document.querySelector('.modal h3')?.innerText || '',
                groups: guide ? guide.querySelectorAll('.shortcut-group').length : 0,
                rows: guide ? guide.querySelectorAll('.shortcut-row').length : 0,
                intro: guide ? (guide.querySelector('p')?.innerText || '').length : 0,
                goal: guide ? (guide.querySelector('[data-goal="nd"]')?.innerText || '') : '',
                progress: guide ? (guide.querySelector('[data-goal-progress="nd"]')?.innerText || '') : '',
                next: guide ? (guide.querySelector('[data-goal-next="nd"]')?.innerText || '') : '',
                hint: (document.querySelector('[data-hint="face"]')?.innerText || ''),
                telAll: [...document.querySelectorAll('.telemetry .tel-item')]
                  .map((el) => [(el.querySelector('small')?.innerText || '').trim(), (el.querySelector('b')?.innerText || '').trim()]),
              };
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
              out.closed = !document.querySelector('[data-guide="nd"]');
              // The strip is uppercased by CSS, so match the label case-insensitively.
              out.tel = out.telAll.find(([k]) => k.toLowerCase() === 'wajah sewarna') || null;
              out.telSettled = out.telAll.find(([k]) => k.toLowerCase() === 'wajah selesai') || null;
              out.telNext = out.telAll.find(([k]) => k.toLowerCase() === 'wajah berikutnya') || null;
              return out;
            })()`);
            if (!ndGuide || !ndGuide.found) a11yProblems.push('the 4D Play page has no ND guide button: ' + JSON.stringify(ndGuide));
            else if (ndGuide.groups !== 4 || ndGuide.rows !== 10 || !ndGuide.intro) a11yProblems.push('the ND guide does not explain the four 4D controls: ' + JSON.stringify(ndGuide));
            // The controls say which key does what; a learner also has to know what
            // the board is asking for. The guide states the goal of *this* board, so
            // the hyper-24 page has to name its 64 stickers.
            else if (!/64/.test(ndGuide.goal)) a11yProblems.push('the ND guide does not state the goal of the board it is on: ' + JSON.stringify(ndGuide));
            else if (!ndGuide.closed) a11yProblems.push('the ND guide did not close on Escape: ' + JSON.stringify(ndGuide));
            // The guide tells a learner to finish one face at a time, so both the
            // guide and the telemetry strip have to say how many faces of this
            // board are already one colour (8 on the 2⁴ tesseract).
            else if (!/8/.test(ndGuide.progress) || !/[0-9]+\D+8/.test(ndGuide.progress)) a11yProblems.push('the ND guide does not report face progress for this board: ' + JSON.stringify(ndGuide));
            // One colour is progress, not a solve: a face can be monochrome with
            // its stickers still swapped, so the guide has to say how many faces
            // are really finished too.
            else if (!/(benar-benar selesai|really finished)/i.test(ndGuide.progress)) a11yProblems.push('the ND guide does not say how many faces are really finished, only how many are one colour: ' + JSON.stringify(ndGuide));
            else if (!ndGuide.tel || !/^\d+\/8$/.test(ndGuide.tel[1] || '')) a11yProblems.push('the telemetry strip has no monochrome-face count on the 4D board: ' + JSON.stringify(ndGuide.tel));
            // One colour is not a solve, so the strip the guide points at has to
            // carry the really-finished count beside the monochrome one.
            else if (!ndGuide.telSettled || !/^\d+\/8$/.test(ndGuide.telSettled[1] || '')) a11yProblems.push('the telemetry strip does not say how many faces are really finished: ' + JSON.stringify(ndGuide.telAll));
            // "Finish one cell at a time" is only advice until the board says
            // which cell: the guide, the strip and the HUD chip all have to name
            // the first unfinished face and the turn that works it.
            else if (!/(Langkah berikutnya|Next step)/.test(ndGuide.next) || !/[A-Z]/.test(ndGuide.next)) a11yProblems.push('the ND guide does not name the face to work on next: ' + JSON.stringify(ndGuide.next));
            // The strip names one checked turn, or a pair / three-move plan when
            // no single turn adds anything, so a move token (or a chain of them
            // joined by an arrow) is what a reader is looking for there.
            else if (!ndGuide.telNext || !String(ndGuide.telNext[1] || '').split(/\s*(?:→|->)\s*/).every((p) => /^[A-Z][+\-]?(\([A-Z]{2}\))?['2]?$/.test(p))) a11yProblems.push('the telemetry strip does not name the next face to work on: ' + JSON.stringify(ndGuide.telNext));
            else if (!/(Berikutnya|Next)/.test(ndGuide.hint || '')) a11yProblems.push('the Play HUD does not show the next-face hint chip: ' + JSON.stringify(ndGuide.hint));
            else a11yNotes.push('ND guide ' + ndGuide.groups + ' groups / ' + ndGuide.rows + ' rows · goal states 64 stickers · faces ' + ndGuide.tel[1] + ' · finished ' + ndGuide.telSettled[1] + ' (one colour ≠ solved) · next ' + ndGuide.telNext[1]);
            // The guide names the face to work on next but had nothing to do about
            // it: a learner closed the dialog and had to find Belajar on their own.
            // The dialog now starts the guided walk it just described.
            if (!a11yProblems.length) {
              const ndWalk = await evaluate(cdp, `(() => {
                const btn = [...document.querySelectorAll('.play-actions button')].find((b) => (b.getAttribute('aria-label') || '') === 'Panduan dimensi N');
                if (!btn) return { found: false };
                btn.click();
                const start = document.querySelector('[data-guide="nd"] [data-guide-start="nd"]');
                if (!start) return { found: true, start: false, keys: [...document.querySelectorAll('[data-guide="nd"] button')].map((b) => b.getAttribute('aria-label') || b.innerText) };
                start.click();
                return { found: true, start: true };
              })()`);
              if (!ndWalk || !ndWalk.found) a11yProblems.push('the 4D Play page has no ND guide button for the guided walk: ' + JSON.stringify(ndWalk));
              else if (!ndWalk.start) a11yProblems.push('the ND guide offers no way to start the guided walk it describes: ' + JSON.stringify(ndWalk));
              else {
                const walkOpen = await waitForSolo(`!document.querySelector('.coach-box')?.classList.contains('hidden')`, 5000);
                if (!walkOpen) a11yProblems.push('the ND guide start button did not open the guided walk');
                else {
                  const walk = await evaluate(cdp, `({ modal: !!document.querySelector('[data-guide="nd"]'), next: document.querySelector('.coach-box [data-coach="next"]')?.innerText || '' })`);
                  if (walk.modal) a11yProblems.push('the ND guide stayed open on top of the guided walk');
                  else if (!/Berikutnya|Next/.test(walk.next)) a11yProblems.push('the ND guide walk does not name the step it will play: ' + JSON.stringify(walk));
                  else {
                    await evaluate(cdp, `document.querySelector('.coach-box button[aria-label="Keluar dari mode belajar"]')?.click()`);
                    await sleep(120);
                    const walkClosed = await evaluate(cdp, `document.querySelector('.coach-box')?.classList.contains('hidden')`);
                    if (!walkClosed) a11yProblems.push('the ND guide walk did not close');
                    else a11yNotes.push('ND guide starts the walk · ' + walk.next);
                  }
                }
              }
            }
            const ndHint = await evaluate(cdp, `(() => { const inp = document.querySelector('.move-console input'); return inp ? inp.placeholder : ''; })()`);
            if (!/R\(YZ\)/.test(ndHint)) a11yProblems.push('the 4D move console placeholder does not show a plane token: ' + JSON.stringify(ndHint));
            else {
              await evaluate(cdp, `(() => { const inp = document.querySelector('.move-console input'); inp.value = 'R'; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
              const ndMove = await waitForSolo(`/R\\(YZ\\)/.test(document.querySelector('.history')?.innerText || '')`, 3000);
              if (!ndMove) a11yProblems.push('typing R in the 4D console did not apply the default R(YZ) move: ' + JSON.stringify(await evaluate(cdp, `({ hist: document.querySelector('.history')?.innerText || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText), inputs: document.querySelectorAll('.move-console input').length })`)));
              else {
                a11yNotes.push('4D console hint + bare R→R(YZ)');
                const recalled = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  if (!inp) return null;
                  const key = (k) => inp.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
                  inp.value = '';
                  key('ArrowUp'); const up1 = inp.value;
                  key('ArrowUp'); const up2 = inp.value;
                  key('ArrowDown'); const down = inp.value;
                  inp.value = 'U';
                  key('ArrowUp'); const draftUp = inp.value;
                  key('ArrowDown'); const draftDown = inp.value;
                  inp.value = '';
                  return { up1, up2, down, draftUp, draftDown };
                })()`);
                if (!recalled || recalled.up1 !== 'R' || recalled.up2 !== 'R' || recalled.down !== '' || recalled.draftUp !== 'R' || recalled.draftDown !== 'U') a11yProblems.push('console history recall failed: ' + JSON.stringify(recalled));
                else a11yNotes.push('console ↑ recalls command + keeps draft');
                // A hypercube is solved by running the same short algorithm over and
                // over, so a parenthesised group takes a repeat count and expands into
                // the flat token list the move loop plays.
                const repeat = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  if (!inp) return null;
                  const count = () => document.querySelectorAll('.history > span').length;
                  const before = count();
                  inp.value = '(R U)*2';
                  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
                  return { before, after: count(), hist: document.querySelector('.history')?.innerText || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText) };
                })()`);
                if (!repeat || repeat.after - repeat.before !== 4) a11yProblems.push('the console repeat group did not expand into four moves: ' + JSON.stringify(repeat));
                else a11yNotes.push('console (R U)*2 → 4 moves');
                // A mistyped command is a sentence the player reads, not a stack
                // trace, and the page is bilingual: the parser throws a key and the
                // toast prints it in the page's own language.
                const badGroup = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  if (!inp) return null;
                  const before = document.querySelectorAll('.history > span').length;
                  inp.value = '(R U';
                  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
                  const lang = document.documentElement.lang === 'en' ? 'en' : 'id';
                  const want = lang === 'en' ? 'Bracket not closed' : 'Kurung tidak ditutup';
                  return { lang, want, before, after: document.querySelectorAll('.history > span').length, toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' | ') };
                })()`);
                if (!badGroup || badGroup.after !== badGroup.before || !badGroup.toast.includes(badGroup.want) || /call stack/i.test(badGroup.toast)) a11yProblems.push('an unclosed console group did not answer in the page language: ' + JSON.stringify(badGroup));
                else a11yNotes.push('console error localized (' + badGroup.lang + '): ' + badGroup.toast.split('\n').pop());
const lowerBefore = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  const before = (document.querySelector('.history')?.innerText || '').split('R(YZ)').length;
                  inp.value = 'r';
                  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                  return before;
                })()`);
                const lowerMove = await waitForSolo(`(document.querySelector('.history')?.innerText || '').split('R(YZ)').length > ${lowerBefore}`, 3000);
                if (!lowerMove) a11yProblems.push('typing lowercase r in the 4D console did not apply R(YZ): ' + JSON.stringify(await evaluate(cdp, `({ hist: document.querySelector('.history')?.innerText || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText) })`)));
                else {
                  const planeBefore = await evaluate(cdp, `(() => {
                    const inp = document.querySelector('.move-console input');
                    const before = (document.querySelector('.history')?.innerText || '').split('R(YZ)').length;
                    inp.value = 'r(yz)';
                    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                    return before;
                  })()`);
                  const lowerPlane = await waitForSolo(`(document.querySelector('.history')?.innerText || '').split('R(YZ)').length > ${planeBefore}`, 3000);
                  if (!lowerPlane) a11yProblems.push('typing lowercase r(yz) in the 4D console did not apply R(YZ): ' + JSON.stringify(await evaluate(cdp, `({ hist: document.querySelector('.history')?.innerText || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText) })`)));
                  else a11yNotes.push('lowercase console r / r(yz)→R(YZ)');
                }
                // A 4D+ solve is the same short sequence played over and over, so the
                // algorithm the player just typed has to be saveable and playable
                // again with one tap. The library lives in the browser, per board,
                // and plays back through the same move path - ordinary moves, nothing
                // marked - so the check types a two-move algorithm, saves it under a
                // name, replays it from the list and deletes it again.
                const algBefore = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  const nameInput = document.querySelector('.alg-name');
                  if (!inp || !nameInput || !document.querySelector('[data-alg-save]')) return { missing: true };
                  const count = () => document.querySelectorAll('.history > span').length;
                  const before = count();
                  inp.value = "R U'";
                  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                  return { before };
                })()`);
                if (!algBefore || algBefore.missing) a11yProblems.push('the 4D panel has no saved-algorithm library: ' + JSON.stringify(algBefore));
                else {
                  const algTyped = await waitForSolo(`document.querySelectorAll('.history > span').length >= ${algBefore.before + 2}`, 3000);
                  const algSaved = await evaluate(cdp, `(() => {
                    const nameInput = document.querySelector('.alg-name');
                    nameInput.value = 'Sisi L';
                    document.querySelector('[data-alg-save]').click();
                    const items = [...document.querySelectorAll('[data-alg]')].map((b) => ({ name: b.innerText.trim(), title: b.getAttribute('title') || '' }));
                    const before = document.querySelectorAll('.history > span').length;
                    const apply = document.querySelector('[data-alg]');
                    if (apply) apply.click();
                    return { items, before, stored: localStorage.getItem('rubhysant_algs_v1') || '' };
                  })()`);
                  const algReplayed = await waitForSolo(`document.querySelectorAll('.history > span').length >= ${(algSaved?.before || 0) + 2}`, 3000);
                  if (!algTyped || !algSaved || !algSaved.items.some((i) => i.name === 'Sisi L') || !/R\(YZ\)/.test(algSaved.items[0]?.title || '') || /@/.test(algSaved.items[0]?.title || '') || !algSaved.stored.includes('Sisi L') || !algReplayed) a11yProblems.push('saving and replaying a 4D algorithm did not work: ' + JSON.stringify({ algTyped, algSaved, algReplayed }));
                  else {
                    // The library is on this device only, so the sequence has to be
                    // carryable: the copy button writes the friendly notation, and
                    // pasting that text straight back into the console plays the
                    // same two moves again.
                    const algCopyClick = await evaluate(cdp, `(() => {
                      const btn = document.querySelector('[data-alg-copy]');
                      if (!btn) return { missing: true };
                      window.__algClip = null;
                      try {
                        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__algClip = text; } } });
                      } catch (e) { return { error: String(e) }; }
                      btn.click();
                      return { clicked: true };
                    })()`);
                    await new Promise((r) => setTimeout(r, 150));
                    const algClip = await evaluate(cdp, `window.__algClip || ''`);
                    const algPasteBefore = await evaluate(cdp, `(() => {
                      const inp = document.querySelector('.move-console input');
                      if (!inp) return null;
                      const before = document.querySelectorAll('.history > span').length;
                      inp.value = ${JSON.stringify(algClip)};
                      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                      return { before };
                    })()`);
                    const algPasted = await waitForSolo(`document.querySelectorAll('.history > span').length >= ${(algPasteBefore?.before || 0) + 2}`, 3000);
                    // The copied line has to name the board it was written for - a
                    // 4D sequence in a 3x3 console is a broken move - so the clip is
                    // `<moves>  # <puzzle id>` and the moves are what the console plays.
                    const algClipMoves = algClip.split('#')[0].trim().split(/\s+/).filter(Boolean);
                    if (!algCopyClick || algCopyClick.missing || !algClip || algClip.includes('@') || algClipMoves.length !== 2 || !/# hyper-24$/.test(algClip) || !algPasted) a11yProblems.push('copying a saved algorithm did not round-trip into the console: ' + JSON.stringify({ algCopyClick, algClip, algClipMoves, algPasteBefore, algPasted }));
                    else a11yNotes.push('4D algorithm copied (' + algClip + ') and pasted back (+2 moves)');
                    // A line that says it belongs to another board is refused with
                    // that board's name instead of being half-played here.
                    const foreignBoard = await evaluate(cdp, `(() => {
                      const inp = document.querySelector('.move-console input');
                      if (!inp) return null;
                      const before = document.querySelectorAll('.history > span').length;
                      inp.value = "R(YZ) U(XZ)'  # hyper-34";
                      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                      return { before, after: document.querySelectorAll('.history > span').length, toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' | '), field: inp.value };
                    })()`);
                    if (!foreignBoard || foreignBoard.after !== foreignBoard.before || !/Tesseract 3/.test(foreignBoard.toast)) a11yProblems.push('a sequence tagged for another board was not refused: ' + JSON.stringify(foreignBoard));
                    else a11yNotes.push('a sequence tagged for another board was refused (no move) · ' + (foreignBoard.toast.split('|').find((x) => /Tesseract 3/.test(x)) || foreignBoard.toast).trim());
                    const algDropped = await evaluate(cdp, `(() => {
                      const drop = document.querySelector('[data-alg-drop]');
                      if (!drop) return null;
                      drop.click();
                      return { left: document.querySelectorAll('[data-alg]').length, stored: localStorage.getItem('rubhysant_algs_v1') || '' };
                    })()`);
                    if (!algDropped || algDropped.left !== 0 || algDropped.stored.includes('Sisi L')) a11yProblems.push('deleting a saved algorithm did not clear it: ' + JSON.stringify(algDropped));
                    else a11yNotes.push('4D algorithm saved, replayed (+2 moves), copied and deleted');
                    // The library reads the line the player is looking at, not only
                    // the one that last ran: typing an algorithm into the console and
                    // pressing Simpan without Enter used to save nothing at all, and
                    // an edited line used to save the previous sequence.
                    const liveTyped = await evaluate(cdp, `(() => {
                      const inp = document.querySelector('.move-console input');
                      const nameInput = document.querySelector('.alg-name');
                      if (!inp || !nameInput || !document.querySelector('[data-alg-save]')) return { missing: true };
                      inp.value = "R' U2";
                      nameInput.value = 'Tanpa Enter';
                      const before = document.querySelectorAll('.history > span').length;
                      document.querySelector('[data-alg-save]').click();
                      return {
                        before,
                        items: [...document.querySelectorAll('[data-alg]')].map((b) => ({ name: b.innerText.trim(), title: b.getAttribute('title') || '' })),
                        stored: localStorage.getItem('rubhysant_algs_v1') || '',
                        toasts: [...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' | '),
                      };
                    })()`);
                    const liveChip = (liveTyped?.items || []).find((i) => i.name === 'Tanpa Enter');
                    // The sequence has to be the one in the field, not the one that
                    // last ran: `R' U2` on the 2⁴ is `R(YZ)' U(XZ)2`, and the line
                    // that had just been pasted and played was `R(YZ) U(XZ)'`.
                    const wantTyped = "R(YZ)' U(XZ)2";
                    if (!liveTyped || liveTyped.missing || !liveChip || liveChip.title !== wantTyped || /@/.test(liveChip.title || '') || !liveTyped.stored.includes('Tanpa Enter') || (liveTyped.items || []).length !== 1) a11yProblems.push('a console line that was typed but not played did not save what the field said (want ' + wantTyped + '): ' + JSON.stringify(liveTyped));
                    else {
                      // The saved chip plays what the field said, so the line the
                      // player typed is the algorithm they get back.
                      const liveBefore = await evaluate(cdp, `(() => {
                        const n = document.querySelectorAll('.history > span').length;
                        const chip = document.querySelector('[data-alg]');
                        if (chip) chip.click();
                        return n;
                      })()`);
                      const livePlayed = await waitForSolo(`document.querySelectorAll('.history > span').length >= ${liveBefore + 2}`, 3000);
                      const liveDropped = await evaluate(cdp, `(() => {
                        const drop = document.querySelector('[data-alg-drop]');
                        if (drop) drop.click();
                        return { left: document.querySelectorAll('[data-alg]').length, stored: localStorage.getItem('rubhysant_algs_v1') || '' };
                      })()`);
                      if (!livePlayed || !liveDropped || liveDropped.left !== 0 || liveDropped.stored.includes('Tanpa Enter')) a11yProblems.push('the algorithm saved from an unplayed console line did not replay: ' + JSON.stringify({ liveBefore, livePlayed, liveDropped }));
                      else a11yNotes.push('4D algorithm saved from an unplayed console line (' + liveChip.title + ') and replayed (+2 moves)');
                    }
                  }
                }
                // A saved algorithm only helps a learner who can also write a new
                // one, and the console takes a notation the page never spelled out
                // anywhere on screen: `R(YZ) U(XW)'`, `(R U)*6`. The notation card
                // has to read the board it sits on - the faces and the planes of
                // this dimension - so it can never describe another puzzle.
                const notationKey = await evaluate(cdp, `(() => {
                  const card = document.querySelector('[data-notation-help]');
                  if (!card) return { missing: true };
                  card.open = true;
                  const faces = card.querySelector('[data-notation-faces]')?.innerText || '';
                  const planes = card.querySelector('[data-notation-planes]')?.innerText || '';
                  const mods = card.querySelector('[data-notation-mods]')?.innerText || '';
                  const repeat = card.querySelector('[data-notation-repeat]')?.innerText || '';
                  return { faces, planes, mods, repeat, visible: card.getBoundingClientRect().height > 0, summary: card.querySelector('summary')?.innerText || '' };
                })()`);
                if (!notationKey || notationKey.missing || !notationKey.visible || !notationKey.faces.includes('L R D U B F K A') || !notationKey.planes.includes('XY XZ XW YZ YW ZW') || !notationKey.planes.includes('R(YZ)') || !/R'/.test(notationKey.mods) || !/\(R U\)\*6/.test(notationKey.repeat)) a11yProblems.push('the 4D notation key does not read this board: ' + JSON.stringify(notationKey));
                else a11yNotes.push('4D notation key: ' + notationKey.summary + ' · ' + notationKey.faces + ' · ' + notationKey.planes);
                // A key a learner can only read is a paragraph to transcribe by
                // hand: each sample is a chip that writes its line into the
                // console and plays it, so the notation is something to press.
                const notationTry = await evaluate(cdp, `(() => {
                  const card = document.querySelector('[data-notation-help]');
                  if (!card) return { missing: true };
                  const chips = [...card.querySelectorAll('[data-notation-sample]')].map((b) => b.innerText.trim());
                  const before = document.querySelectorAll('.history > span').length;
                  const chip = card.querySelector('[data-notation-sample]');
                  if (!chip) return { missing: true, chips };
                  chip.click();
                  return { chips, before, input: document.querySelector('.move-console input')?.value || '', label: card.querySelector('[data-notation-try-label]')?.innerText || '' };
                })()`);
                const notationTried = await waitForSolo(`document.querySelectorAll('.history > span').length >= ${(notationTry?.before || 0) + 1}`, 3000);
                if (!notationTry || notationTry.missing || !notationTry.chips.includes('R(YZ)') || !notationTry.chips.includes("R(YZ)'") || notationTry.chips.length < 4 || notationTry.input !== 'R(YZ)' || !notationTry.label || !notationTried) a11yProblems.push('the 4D notation card has no working sample chips: ' + JSON.stringify({ notationTry, notationTried }));
                else a11yNotes.push('4D notation chips ' + notationTry.chips.join(' ') + ' · R(YZ) played (+1 move) and filled the console');
                // The B face on 4D is written B(XY), which the Rust parser would
                // read as a block coordinate; the board still shows the friendly
                // label while the streamed history carries the safe Z-(XY) token.
                const bPlane = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  if (!inp) return null;
                  inp.value = 'b';
                  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                  return { hist: document.querySelector('.history')?.innerText || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText) };
                })()`);
                const bMove = await waitForSolo(`(document.querySelector('.history')?.innerText || '').includes('B(XY)')`, 3000);
                if (!bPlane || !bMove) a11yProblems.push('typing b in the 4D console did not apply the B-face plane move: ' + JSON.stringify(bPlane));
                else a11yNotes.push('4D console b → B(XY) label + server-safe stream token');
                const consoleView = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  const canvas = document.querySelector('.play-stage canvas');
                  if (!inp || !canvas) return null;
                  const before = canvas.dataset.roll || '';
                  const chips = document.querySelectorAll('.history > span').length;
                  const run = (value) => {
                    inp.value = value;
                    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
                    return canvas.dataset.roll || '';
                  };
                  const afterLower = run('z');
                  const afterUpper = run('Z');
                  return { before, afterLower, afterUpper, chips, chipsAfter: document.querySelectorAll('.history > span').length };
                })()`);
                if (!consoleView || Math.abs(parseFloat(consoleView.afterLower || '0') - (parseFloat(consoleView.before || '0') + 0.35)) > 0.02 || Math.abs(parseFloat(consoleView.afterUpper || '0') - (parseFloat(consoleView.before || '0') + 0.70)) > 0.02 || consoleView.chipsAfter !== consoleView.chips) a11yProblems.push('typing z / Z in the 4D console did not turn the board view: ' + JSON.stringify(consoleView));
                else a11yNotes.push('console z/Z turns 4D view ' + consoleView.before + '→' + consoleView.afterUpper);
              // The hint promises a turn that improves the board, so play it: the
              // suggested token has to be accepted by the console and leave the
              // face counts no worse — the named face's own turn fails this, it
              // only shuffles that face's stickers.
              if (!a11yProblems.length) {
                const hintStep = await evaluate(cdp, `(() => {
                  const inp = document.querySelector('.move-console input');
                  if (!inp) return { skipped: 'no console input' };
                  const items = () => {
                    const out = {};
                    for (const el of document.querySelectorAll('.telemetry .tel-item')) {
                      const k = (el.querySelector('small')?.innerText || '').trim().toLowerCase();
                      out[k] = (el.querySelector('b')?.innerText || '').trim();
                    }
                    return out;
                  };
                  const turn = (items()['wajah berikutnya'] || '').trim().replace(/\s*(?:→|->)\s*/g, ' ');
                  if (!turn) return { skipped: 'no hinted turn' };
                  const read = () => {
                    const it = items();
                    const pair = (v) => (String(v || '0/0').split('/')[0] | 0);
                    return { done: pair(it['wajah sewarna']), settled: pair(it['wajah selesai']), home: String(it['di tempat'] || '0') | 0 };
                  };
                  const before = read();
                  inp.value = turn;
                  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
                  return { turn, before, toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText) };
                })()`);
                const hintApplied = hintStep && !hintStep.skipped
                  ? await waitForSolo(`(() => {
                      const items = () => {
                        const out = {};
                        for (const el of document.querySelectorAll('.telemetry .tel-item')) {
                          const k = (el.querySelector('small')?.innerText || '').trim().toLowerCase();
                          out[k] = (el.querySelector('b')?.innerText || '').trim();
                        }
                        return out;
                      };
                      const it = items();
                      const pair = (v) => (String(v || '0/0').split('/')[0] | 0);
                      const now = { done: pair(it['wajah sewarna']), settled: pair(it['wajah selesai']), home: String(it['di tempat'] || '0') | 0 };
                      const b = ${JSON.stringify(hintStep ? hintStep.before : {})};
                      const improved = (now.done > b.done) || (now.done === b.done && now.settled > b.settled) || (now.done === b.done && now.settled === b.settled && now.home > b.home);
                      return (now.done !== b.done || now.settled !== b.settled || now.home !== b.home) && improved && now.done >= b.done && now.settled >= b.settled;
                    })()`, 3000)
                  : false;
                if (hintStep && !hintStep.skipped && !hintApplied) a11yProblems.push('the hinted turn did not improve the board: ' + JSON.stringify(hintStep));
                else if (hintStep && hintStep.turn) a11yNotes.push('hinted turn ' + hintStep.turn + ' improves ' + JSON.stringify(hintStep.before));
              }
              // The hint on a 4D board is one to three plane-carrying tokens, so
              // the chip carries a button that plays exactly what it names: a
              // learner who cannot type `D(XZ)` yet still gets the checked step.
              if (!a11yProblems.length) {
                const hintGo = await evaluate(cdp, `(() => {
                  const btn = document.querySelector('[data-hint-go]');
                  if (!btn) return { skipped: 'no button' };
                  const chip = (document.querySelector('[data-hint="face"]')?.textContent || '').trim();
                  if (btn.style.display === 'none') {
                    const namesMove = /(?:putar|turn)\s+[A-Z]|(?:langkah:|moves:)/i.test(chip);
                    return namesMove ? { skipped: 'hidden', chip } : { skipped: 'quiet', chip };
                  }
                  const before = document.querySelectorAll('.history > span').length;
                  const label = btn.getAttribute('aria-label') || '';
                  btn.click();
                  return { before, label, chip };
                })()`);
                if (hintGo && hintGo.skipped === 'no button') a11yProblems.push('the Play HUD has no button to play the hinted moves');
                else if (hintGo && hintGo.skipped === 'hidden') a11yProblems.push('the hint button stayed hidden while the hint chip was showing a move: ' + JSON.stringify(hintGo));
                else if (hintGo && hintGo.skipped === 'quiet') a11yNotes.push('hint quiet: ' + hintGo.chip);
                else if (hintGo) {
                  // Wait for the plan result announcement first: the queue adds
                  // moves one at a time, so reading the history as soon as the
                  // first chip lands would count a partial plan.
                  const said = await waitForSolo(`/Rencana \\d+ langkah|move plan/i.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 4000);
                  const line = await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`);
                  const after = await evaluate(cdp, `document.querySelectorAll('.history > span').length`);
                  const played = after - hintGo.before;
                  if (played <= 0) a11yProblems.push('the hint button played nothing: ' + JSON.stringify({ ...hintGo, said, line }));
                  else if (played > 3) a11yProblems.push('the hint button played more than a three-move plan: ' + JSON.stringify({ before: hintGo.before, after }));
                  else if (!/Putar|Play/.test(hintGo.label || '')) a11yProblems.push('the hint button is not labelled: ' + JSON.stringify(hintGo.label));
                  else {
                    const named = new RegExp('Rencana ' + played + ' langkah', 'i');
                    const counts = /\d+\/\d+ wajah sewarna/i;
                    if (!said) a11yProblems.push('the hint button played ' + played + ' move(s) and said nothing about the plan: ' + JSON.stringify(line));
                    else if (!named.test(line) || !counts.test(line)) a11yProblems.push('the spoken plan result does not report the counts it landed on: ' + JSON.stringify(line));
                    else a11yNotes.push('hint button plays ' + played + ' move — ' + hintGo.label + ' · said "' + line + '"');
                  }
                }
              }
              const rewind = await evaluate(cdp, `(() => {
                const chips = [...document.querySelectorAll('.history span')];
                if (chips.length < 2) return { before: chips.length };
                const first = chips[0];
                const before = chips.length;
                const label = first.getAttribute('aria-label') || '';
                first.click();
                return { before, after: document.querySelectorAll('.history span').length, label };
              })()`);
              if (!rewind || rewind.before < 2 || rewind.after !== 1 || !/Kembali ke gerakan 1/.test(rewind.label || '')) a11yProblems.push('clicking the first history chip did not rewind to move 1: ' + JSON.stringify(rewind));
              else {
                const rewindSaid = await waitForSolo(`/Kembali ke gerakan 1/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 3000);
                if (!rewindSaid) a11yProblems.push('rewinding via a history chip was not announced: ' + JSON.stringify(await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`)));
                else {
                  const redone = await evaluate(cdp, `(() => {
                    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
                    return document.querySelectorAll('.history span').length;
                  })()`);
                  if (redone !== 2) a11yProblems.push('Ctrl+Y after a history rewind did not restore the next move: ' + JSON.stringify({ redone }));
                  else a11yNotes.push('history chip rewind → 1 move + spoken + Ctrl+Y');
                }
              }
              // A 4D+ board has no server solver, so Belajar there cannot walk a
              // solution: it walks the board's own checked hint instead, one
              // step per click, and says how many steps it has taken and the
              // face counts the board is on.
              if (!a11yProblems.length) {
                const ndCoach = await evaluate(cdp, `(() => {
                  const btn = document.querySelector('button[aria-label="Belajar"]');
                  if (!btn) return { skipped: 'no Belajar button' };
                  btn.click();
                  return { clicked: true };
                })()`);
                if (ndCoach && ndCoach.skipped) a11yProblems.push('the 4D Play page has no Belajar button: ' + JSON.stringify(ndCoach));
                else {
                  const opened = await waitForSolo(`!document.querySelector('.coach-box')?.classList.contains('hidden')`, 5000);
                  if (!opened) a11yProblems.push('the 4D Belajar button did not open its panel');
                  else {
                    const before = await evaluate(cdp, `({ moves: document.querySelectorAll('.history > span').length, next: document.querySelector('.coach-box [data-coach="next"]')?.innerText || '' })`);
                    const applied = await evaluate(cdp, `(() => {
                      const b = [...document.querySelectorAll('.coach-box button')].find((x) => /Terapkan|Apply/.test(x.getAttribute('aria-label') || ''));
                      if (!b) return false;
                      b.click();
                      return true;
                    })()`);
                    if (!applied) a11yProblems.push('the ND guide has no apply-step button');
                    else {
                      const grew = await waitForSolo(`document.querySelectorAll('.history > span').length > ${before.moves}`, 5000);
                      if (!grew) a11yProblems.push('the ND guide applied no move: ' + JSON.stringify(before));
                      else {
                        // A plan can be three moves long, so the step is only
                        // counted once the whole plan has landed.
                        await waitForSolo(`/Langkah 1 dari panduan/.test(document.querySelector('.coach-box [data-coach="progress"]')?.innerText || '')`, 3000);
                        const after = await evaluate(cdp, `({ moves: document.querySelectorAll('.history > span').length, progress: document.querySelector('.coach-box [data-coach="progress"]')?.innerText || '', said: document.querySelector('.play-stage [role="status"]')?.textContent || '' })`);
                        const played = after.moves - before.moves;
                        if (played > 3) a11yProblems.push('the ND guide played more than a three-move plan: ' + JSON.stringify({ played }));
                        else if (!/(Berikutnya|Next)/.test(before.next)) a11yProblems.push('the ND guide panel does not name the hinted step: ' + JSON.stringify(before));
                        else if (!/Langkah 1 dari panduan/.test(after.progress)) a11yProblems.push('the ND guide does not count the steps it applied: ' + JSON.stringify(after.progress));
                        else if (!/\d+\/\d+ wajah sewarna/.test(after.progress)) a11yProblems.push('the ND guide does not report the face counts: ' + JSON.stringify(after.progress));
                        else {
                          const said = await waitForSolo(`/Panduan langkah 1/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 2000);
                          if (!said) a11yProblems.push('the ND guide step was not announced: ' + JSON.stringify(after.said));
                          else {
                            // Walking a 4D board by hand is one click per step, so
                            // the guide walks itself: one press has to take the
                            // step count past the single step played above, and
                            // the button has to be the walk's own stop control.
                            const deepProbe = async () => {
                              // Every guided walk on every board family ends on a
                              // quiet board (12/12 measured), which is where the
                              // learner was stranded. Let the walk run to that
                              // end and require the way out of it.
                              // The walk ignores a press while a step is still
                              // landing, so wait for it to be idle before resuming.
                              await waitForSolo(`[...document.querySelectorAll('.coach-box button')].every((b) => !b.disabled)`, 15000);
                              await evaluate(cdp, `document.querySelector('.coach-box [data-coach="auto"]')?.click()`);
                              await waitForSolo(`!document.querySelector('.coach-box [data-coach="next"]') || /Selesai!|Done!/.test(document.querySelector('.coach-box')?.innerText || '')`, 25000);
                              await waitForSolo(`[...document.querySelectorAll('.coach-box button')].every((b) => !b.disabled)`, 15000);
                              const stuckEnd = await evaluate(cdp, `({ solved: /Selesai!|Done!/.test(document.querySelector('.coach-box')?.innerText || ''), next: !!document.querySelector('.coach-box [data-coach="next"]'), deep: !!document.querySelector('.coach-box [data-coach="deep"]'), label: document.querySelector('.coach-box [data-coach="deep"]')?.getAttribute('aria-label') || '', steps: Number((/Langkah (\\d+) dari panduan/.exec(document.querySelector('.coach-box [data-coach="progress"]')?.innerText || '') || [])[1] || 0) })`);
                              // A quiet end is a legitimate end of the walk and the
                              // step count is not the measure of it: a walk that
                              // broke its own plateaus was measured to end on the
                              // same board (identical counts and misplaced
                              // stickers), so the walk stops here and the panel
                              // has to offer the way out instead.
                              if (!stuckEnd.solved && !stuckEnd.deep) a11yProblems.push('the quiet ND guide offers no way out of the plateau: ' + JSON.stringify(stuckEnd));
                              else if (!stuckEnd.solved) {
                                if (!/(Cari langkah lebih dalam|Search deeper)/.test(stuckEnd.label || '')) a11yProblems.push('the deeper-search button is not labelled: ' + JSON.stringify(stuckEnd));
                                await evaluate(cdp, `document.querySelector('.coach-box [data-coach="deep"]')?.click()`);
                                const deeped = await waitForSolo(`/Pencarian lebih dalam/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 15000);
                                const deep = await evaluate(cdp, `({ next: document.querySelector('.coach-box [data-coach="next"]')?.innerText || '', said: document.querySelector('.play-stage [role="status"]')?.textContent || '', busy: !!document.querySelector('.coach-box [data-coach="deep"]')?.disabled })`);
                                if (!deeped) a11yProblems.push('the deeper search said nothing: ' + JSON.stringify(deep));
                                else if (deep.busy) a11yProblems.push('the deeper-search button stayed disabled: ' + JSON.stringify(deep));
                                else if (deep.next) {
                                  // A deep plan is up to four moves, so the panel has to
                                  // name every one of them and the spoken line has to be
                                  // the same plan, not the first three of four.
                                  const m = /(\d+) (?:langkah|moves): ([^·]+) ·/.exec(deep.next);
                                  const named = m ? m[2].split('→').map((s) => s.trim()).filter(Boolean) : [];
                                  if (!m || named.length !== Number(m[1])) a11yProblems.push('the deeper plan does not name every move it plays: ' + JSON.stringify(deep.next));
                                  else if (!named.every((tk) => (deep.said || '').includes(tk))) a11yProblems.push('the deeper search spoke a different plan than the panel: ' + JSON.stringify(deep.said));
                                  else a11yNotes.push('walk stopped on a quiet board after ' + stuckEnd.steps + ' steps · deep search plan ' + named.length + ' moves: ' + named.join(' ') + ' · ' + deep.said);
                                } else {
                                  // Empty at four plies too, which is the bottom of
                                  // the guide: the panel has to offer the named
                                  // face's own turn as a practice turn, and that
                                  // turn has to reopen the guide.
                                  await waitForSolo(`[...document.querySelectorAll('.coach-box button')].every((b) => !b.disabled)`, 15000);
                                  const own = await evaluate(cdp, `({ own: !!document.querySelector('.coach-box [data-coach="own"]'), label: document.querySelector('.coach-box [data-coach="own"]')?.getAttribute('aria-label') || '', moves: document.querySelectorAll('.history > span').length })`);
                                  if (!own.own) a11yProblems.push('the empty deeper search offered no practice turn: ' + JSON.stringify(own));
                                  else if (!/(Putar wajah|Turn face)/.test(own.label)) a11yProblems.push('the practice-turn button is not labelled: ' + JSON.stringify(own));
                                  else {
                                    await evaluate(cdp, `document.querySelector('.coach-box [data-coach="own"]')?.click()`);
                                    const turned = await waitForSolo(`document.querySelectorAll('.history > span').length > ${own.moves}`, 15000);
                                    // The live region is written a frame after the
                                    // call (announce clears, then speaks), so wait
                                    // for the words instead of reading once.
                                    const spoken = await waitForSolo(`/Latihan|Practice/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 3000);
                                    await waitForSolo(`[...document.querySelectorAll('.coach-box button')].every((b) => !b.disabled)`, 15000);
                                    const back = await evaluate(cdp, `({ said: document.querySelector('.play-stage [role="status"]')?.textContent || '', next: !!document.querySelector('.coach-box [data-coach="next"]'), deep: !!document.querySelector('.coach-box [data-coach="deep"]'), solved: /Selesai!|Done!/.test(document.querySelector('.coach-box')?.innerText || '') })`);
                                    if (!turned) a11yProblems.push('the practice turn played nothing: ' + JSON.stringify(own));
                                    else if (!spoken) a11yProblems.push('the practice turn was not announced: ' + JSON.stringify(back));
                                    else if (back.next || back.deep || back.solved) a11yNotes.push('deep search found none · practice turn ' + own.label + ' · ' + back.said);
                                    else a11yProblems.push('the practice turn did not reopen the guide: ' + JSON.stringify(back));
                                  }
                                }
                              }
                            };
                            const closeCoachBox = async () => {
                              await evaluate(cdp, `document.querySelector('.coach-box button[aria-label="Keluar dari mode belajar"]')?.click()`);
                              await sleep(120);
                              const closed = await evaluate(cdp, `document.querySelector('.coach-box')?.classList.contains('hidden')`);
                              if (!closed) a11yProblems.push('the ND guide panel did not close');
                              return closed;
                            };
                            const walk = await evaluate(cdp, `(() => {
                              const box = document.querySelector('.coach-box');
                              const b = document.querySelector('.coach-box [data-coach="auto"]');
                              if (!b) return { skipped: true, solved: /Selesai!|Done!/.test(box?.innerText || ''), quiet: !!document.querySelector('.coach-box [data-coach="deep"]') };
                              const label = b.getAttribute('aria-label') || '';
                              b.click();
                              return { label, pressed: b.getAttribute('aria-pressed') };
                            })()`);
                            // Some boards are out of cheap moves right after the very
                            // first guided step; that is the quiet end of the walk,
                            // which is what the deeper-search probe answers, not a
                            // missing walk button.
                            if (walk && walk.skipped && (walk.quiet || walk.solved)) {
                              a11yNotes.push('ND guide quiet after 1 step' + (walk.solved ? ' (solved)' : ''));
                              await deepProbe();
                              if (await closeCoachBox()) a11yNotes.push('ND guide step ' + played + ' move · ' + after.progress + ' · quiet end');
                            } else if (walk && walk.skipped) a11yProblems.push('the ND guide has no walk-itself button');
                            else if (!/(Ikuti sampai selesai|Walk it to the end)/.test(walk.label || '')) a11yProblems.push('the ND walk button is not labelled: ' + JSON.stringify(walk));
                            else {
                              const walked = await waitForSolo(`(() => {
                                const t = document.querySelector('.coach-box [data-coach="progress"]')?.innerText || '';
                                const m = /Langkah (\\d+) dari panduan/.exec(t);
                                return (m && Number(m[1]) > 1) || /Selesai!|Done!/.test(document.querySelector('.coach-box')?.innerText || '');
                              })()`, 25000);
                              if (!walked) {
                                const stuck = await evaluate(cdp, `({ progress: document.querySelector('.coach-box [data-coach="progress"]')?.innerText || '', moves: document.querySelectorAll('.history > span').length })`);
                                a11yProblems.push('the ND walk button applied no further step: ' + JSON.stringify(stuck));
                              } else {
                                // Stop it before reading the result, so the walk
                                // cannot keep moving the board under the checks,
                                // and wait for the loop to let go of the button.
                                await evaluate(cdp, `document.querySelector('.coach-box [data-coach="auto"]')?.click()`);
                                await waitForSolo(`[...document.querySelectorAll('.coach-box button')].every((b) => !b.disabled)`, 15000);
                                await sleep(300);
                                const done = await evaluate(cdp, `({ progress: document.querySelector('.coach-box [data-coach="progress"]')?.innerText || '', moves: document.querySelectorAll('.history > span').length, said: document.querySelector('.play-stage [role="status"]')?.textContent || '' })`);
                                const steps = Number((/Langkah (\d+) dari panduan/.exec(done.progress) || [])[1] || 0);
                                if (steps < 2) a11yProblems.push('the ND walk did not count its steps: ' + JSON.stringify(done.progress));
                                else {
                                  await deepProbe();
                                  if (await closeCoachBox()) a11yNotes.push('ND guide step ' + played + ' move · ' + after.progress + ' · walk-itself ' + steps + ' steps, ' + done.moves + ' moves');
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
              }
            }
          }
          // The spoken text follows the player's language: switch the app to English,
          // reload the Play page and read the board there.
          await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
          const loadedEn = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=a11y#/play/cube-2' });
          await loadedEn;
          const spokeEn = await waitForSolo(`document.querySelector('button[aria-label="Read board"]') !== null`);
          if (!spokeEn) a11yProblems.push('the English Play page has no Read board button');
          else {
            await evaluate(cdp, `document.querySelector('button[aria-label="Read board"]').click()`);
            await waitForSolo(`/moves/.test(document.querySelector('.play-stage [role="status"]')?.textContent || '')`, 2000);
            const enText = await evaluate(cdp, `document.querySelector('.play-stage [role="status"]')?.textContent || ''`);
            if (!/moves/.test(enText) || !/stickers/.test(enText)) a11yProblems.push('the English board summary was not English: ' + JSON.stringify(enText.slice(0, 120)));
          }
          const schedEn = await waitForSolo(`document.querySelector('.play-schedule')?.textContent.includes('Daily reset')`, 6000);
          if (!schedEn) a11yProblems.push('LiveOps schedule did not follow the English toggle');
          const prizeEn = await waitForSolo(`document.querySelector('[data-prize="hint"]')?.textContent.includes('Prizes & fair play')`, 6000);
          if (!prizeEn) a11yProblems.push('the prize hint did not follow the English toggle');
          // The whole Play page follows the language toggle, not just the spoken text.
          const enBody = await evaluate(cdp, `document.querySelector('.play-layout')?.innerText || ''`);
          const idLeft = enBody.match(/\b(Stiker|Siklus|Orde|Paritas|Mesin|Di tempat|Semua|Sederhana|Kompleks|Hadiah|Tanggal|tersedia|meditasi|Palet bawaan|Laporkan Bug|klasemen)\b/i);
          if (idLeft) a11yProblems.push('the English Play page still shows Indonesian text: ' + JSON.stringify(idLeft[0]));
          if (!/stickers/i.test(enBody) || !/in place/i.test(enBody) || !/engine/i.test(enBody)) a11yProblems.push('the English Play page telemetry is not English: ' + JSON.stringify(enBody.slice(0, 120)));
          await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
          // The replay theatre has its own step slider and play/pause button; in
          // Indonesian a screen reader should hear "Langkah 3 dari 11" and see
          // Putar/Jeda, not a bare number or hard-coded English labels.
          const runsRes = await fetch(base + '/api/me/runs', { headers: { Authorization: 'Bearer ' + token } }).then((r) => r.json()).catch(() => null);
          const replayRun = (runsRes?.runs || [])[0];
          if (!replayRun) a11yProblems.push('no run available for the replay slider check');
          else {
            const loadedReplay = waitLoad();
            await cdp.send('Page.navigate', { url: base + '/?smoke=replay#/play/' + encodeURIComponent(replayRun.puzzle_id) + '?replay=' + encodeURIComponent(replayRun.id) });
            await loadedReplay;
            const replayReady = await waitForSolo(`!!document.querySelector('.move-console input[type="range"]')`, 10000);
            if (!replayReady) a11yProblems.push('the replay page rendered no progress slider');
            else {
              const replaySlider = await evaluate(cdp, `(() => { const el = document.querySelector('.move-console input[type="range"]'); return { label: el?.getAttribute('aria-label') || '', text: el?.getAttribute('aria-valuetext') || '', value: el?.value || '', max: el?.max || '' }; })()`);
              if (!replaySlider.label) a11yProblems.push('the replay slider has no accessible name');
              else if (!/^Langkah [0-9]+ dari [0-9]+$/.test(replaySlider.text)) a11yProblems.push('the replay slider has no Indonesian step aria-valuetext: ' + JSON.stringify(replaySlider));
              else a11yNotes.push('replay slider ' + JSON.stringify(replaySlider.text));
              const replayInfo = await evaluate(cdp, `document.querySelector('.play-info')?.innerText || ''`);
              if (!/Putar Ulang Run/.test(replayInfo)) a11yProblems.push('the Indonesian replay info box still shows an English title: ' + JSON.stringify(replayInfo.slice(0, 120)));
              else if (!/\bMode\b/.test(replayInfo) || !/\bPuzzle\b/.test(replayInfo)) a11yProblems.push('the replay info box lacks Mode/Puzzle labels: ' + JSON.stringify(replayInfo.slice(0, 120)));
              else if (/\bfree\b/i.test(replayInfo)) a11yProblems.push('the replay info box shows the raw mode key instead of its label: ' + JSON.stringify(replayInfo.slice(0, 160)));
              else a11yNotes.push('replay info Indonesian');
              const replayBtn = await evaluate(cdp, `(() => { const b = document.querySelector('.move-console button.btn-primary'); if (!b) return null; const before = (b.innerText || '').trim(); b.click(); const during = (b.innerText || '').trim(); b.click(); const after = (b.innerText || '').trim(); return { before, during, after }; })()`);
              if (!replayBtn) a11yProblems.push('the replay page rendered no play/pause button');
              else if (replayBtn.before !== 'Putar' || replayBtn.during !== 'Jeda' || replayBtn.after !== 'Putar') a11yProblems.push('the replay play/pause labels are not Indonesian: ' + JSON.stringify(replayBtn));
              else a11yNotes.push('replay button ' + replayBtn.before + '→' + replayBtn.during);
            }
          }
          // Learn mode: fetch the solver once, then apply exactly one step per click.
          const loadedCoach = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=coach#/play/cube-2' });
          await loadedCoach;
          const coachReady = await waitForSolo(`document.querySelector('button[aria-label="Belajar"]') !== null`);
          if (!coachReady) a11yProblems.push('the Play page has no Belajar button');
          else {
            await evaluate(cdp, `document.querySelector('button[aria-label="Belajar"]').click()`);
            const coachOpen = await waitForSolo(`!document.querySelector('.coach-box')?.classList.contains('hidden')`, 8000);
            if (!coachOpen) a11yProblems.push('Learn mode did not open its panel');
            else {
              const stepBefore = await evaluate(cdp, `document.querySelector('.coach-box')?.innerText || ''`);
              const apply = await evaluate(cdp, `(() => { const b = document.querySelector('button[aria-label="Terapkan langkah berikutnya"]'); if (!b) return false; b.click(); return true; })()`);
              if (!apply) a11yProblems.push('Learn mode has no apply-step button');
              else {
                await sleep(450);
                const after = await evaluate(cdp, `(() => ({ moves: document.querySelectorAll('.hud-box')[1]?.querySelector('b')?.textContent || '', text: document.querySelector('.coach-box')?.innerText || '' }))()`);
                if (after.moves !== '1') a11yProblems.push('Learn mode did not apply exactly one move: ' + JSON.stringify(after.moves));
                if (!/Langkah 2|Selesai/.test(after.text)) a11yProblems.push('Learn mode did not advance to the next step: ' + JSON.stringify(after.text.slice(0, 80)));
                if (stepBefore === after.text) a11yProblems.push('Learn mode panel did not change after a step');
                await evaluate(cdp, `document.querySelector('button[aria-label="Keluar dari mode belajar"]')?.click()`);
                await sleep(120);
                const hidden = await evaluate(cdp, `document.querySelector('.coach-box')?.classList.contains('hidden')`);
                if (!hidden) a11yProblems.push('Learn mode panel did not close');
                a11yNotes.push('Belajar step 1→' + after.moves);
              }
            }
          }
          // A wrong-board tag must also stop **Simpan algoritma** before C15's
          // live-console save turns it into moves on this board.
          const wrongSave = await evaluate(cdp, `(() => {
            const inp = document.querySelector('.move-console input');
            const name = document.querySelector('.alg-name');
            const save = document.querySelector('[data-alg-save]');
            if (!inp || !name || !save) return null;
            const before = document.querySelectorAll('[data-alg]').length;
            inp.value = "R(YZ) U(XZ)'  # hyper-24";
            name.value = 'Papan salah';
            save.click();
            return { before, after: document.querySelectorAll('[data-alg]').length, stored: localStorage.getItem('rubhysant_algs_v1') || '', toast: [...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' | '), input: inp.value };
          })()`);
          if (!wrongSave || wrongSave.after !== wrongSave.before || wrongSave.stored.includes('Papan salah') || !/Tesseract 2/.test(wrongSave.toast) || !/hyper-24/.test(wrongSave.input)) a11yProblems.push('saving a console line tagged for another board was not refused: ' + JSON.stringify(wrongSave));
          else a11yNotes.push('algorithm save rejects wrong board tag');
          // A long 4D solve passes the 40-chip history window; the panel keeps
          // its compact tail by default but must expose every move on demand.
          const historyAll = await evaluate(cdp, `(() => {
            const inp = document.querySelector('.move-console input');
            const btn = () => document.querySelector('[data-history-more]');
            const chips = () => document.querySelectorAll('.history > span').length;
            const before = { hidden: btn()?.classList.contains('hidden'), chips: chips() };
            if (!inp) return null;
            inp.value = '(R U)*21';
            inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            const after = { hidden: btn()?.classList.contains('hidden'), expanded: btn()?.getAttribute('aria-expanded'), label: btn()?.textContent || '', chips: chips() };
            btn()?.click();
            const open = { expanded: btn()?.getAttribute('aria-expanded'), chips: chips(), label: btn()?.textContent || '' };
            btn()?.click();
            const closed = { expanded: btn()?.getAttribute('aria-expanded'), chips: chips() };
            [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Ulangi')?.click();
            return { before, after, open, closed, resetChips: document.querySelectorAll('.history > span[role="button"]').length, resetHidden: btn()?.classList.contains('hidden') };
          })()`);
          if (!historyAll || !historyAll.before || !historyAll.before.hidden || historyAll.before.chips !== 1) a11yProblems.push('the history Show-all button should stay hidden at one move: ' + JSON.stringify(historyAll));
          else if (historyAll.after.hidden || historyAll.after.expanded !== 'false' || historyAll.after.chips !== 40 || !historyAll.after.label.includes('43')) a11yProblems.push('43 moves should keep the 40-chip tail and show the Show-all button with the count: ' + JSON.stringify(historyAll.after));
          else if (historyAll.open.expanded !== 'true' || historyAll.open.chips !== 43 || !/Ringkas|Show last/.test(historyAll.open.label)) a11yProblems.push('Show all did not reveal every history chip or switch its label: ' + JSON.stringify(historyAll.open));
          else if (historyAll.closed.expanded !== 'false' || historyAll.closed.chips !== 40) a11yProblems.push('the history toggle did not return to the 40-chip tail: ' + JSON.stringify(historyAll.closed));
          else if (historyAll.resetChips !== 0 || !historyAll.resetHidden) a11yProblems.push('Reset did not clear history and hide the Show-all button: ' + JSON.stringify({ resetChips: historyAll.resetChips, resetHidden: historyAll.resetHidden }));
          else a11yNotes.push('history all 43 moves + last 40 toggle');
          a11yNotes.push('live region + Baca papan + ' + palette.total + ' palette buttons · filters ' + modes.pressed + '/' + modes.total);
          // The notation key has to work on every board family: a mosaic spells
          // its moves as tile blocks (`B(0,0)+`), so its card needs the same
          // pressable sample row the 3D and 4D boards carry - the tile line on
          // its own was a key a player could only read.
          const loadedMosaic = waitLoad();
          await cdp.send('Page.navigate', { url: base + '/?smoke=mosaic#/play/mosaic-3' });
          await loadedMosaic;
          const mosaicReady = await waitForSolo(`!!document.querySelector('[data-notation-help]')`, 10000);
          const mosaicTry = await evaluate(cdp, `(() => {
            const card = document.querySelector('[data-notation-help]');
            if (!card) return { missing: true };
            card.open = true;
            const chips = [...card.querySelectorAll('[data-notation-sample]')].map((b) => b.innerText.trim());
            const chip = card.querySelector('[data-notation-sample]');
            if (!chip) return { missing: true, chips, tile: card.querySelector('[data-notation-faces]')?.innerText || '' };
            chip.click();
            return { chips, input: document.querySelector('.move-console input')?.value || '', tile: card.querySelector('[data-notation-faces]')?.innerText || '', label: card.querySelector('[data-notation-try-label]')?.innerText || '' };
          })()`);
          const mosaicTried = await waitForSolo(`[...document.querySelectorAll('.history > span')].some((x) => /^B\\(/.test(x.innerText.trim()))`, 4000);
          if (!mosaicReady || !mosaicTry || mosaicTry.missing || !mosaicTry.chips.includes('B(0,0)+') || !mosaicTry.chips.includes('B(0,0)-') || !mosaicTry.tile.includes('B(0,0)+') || mosaicTry.input !== 'B(0,0)+' || !mosaicTried) a11yProblems.push('the mosaic notation card has no working tile sample chips: ' + JSON.stringify({ mosaicReady, mosaicTry, mosaicTried }));
          else a11yNotes.push('mosaic notation chips ' + mosaicTry.chips.join(' ') + ' · ' + mosaicTry.input + ' played (+1 move) and filled the console');
        }
      }
    } catch (err) {
      soloProblems.push('solo witness flow failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'solo-witness', heading: soloNotes.join(' · ') || 'play page streams a record', ok: soloProblems.length === 0, problems: soloProblems });
    if (soloProblems.length) failures.push('solo-witness: ' + soloProblems.join(', '));
    if (a11yRan) {
      results.push({ route: 'play-a11y', heading: a11yNotes.join(' · ') || 'screen-reader play', ok: a11yProblems.length === 0, problems: a11yProblems });
      if (a11yProblems.length) failures.push('play-a11y: ' + a11yProblems.join(', '));
    }
  }

  // The Codex follows the language toggle too: the encyclopedia used to render
  // every section in Indonesian whatever language the app was set to.
  if (runRoomFlow && routes.includes('codex')) {
    const codexProblems = [];
    let codexNote = '';
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedCodex = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=codex#/codex' });
      await loadedCodex;
      const end = Date.now() + 8000;
      let text = '';
      while (Date.now() < end) {
        text = await evaluate(cdp, `document.querySelector('.codex-layout')?.innerText || ''`);
        if (text.length > 800) break;
        await sleep(120);
      }
      if (!text) codexProblems.push('the Codex rendered no text');
      else {
        const idLeft = text.match(/\b(Berapa Banyak|Dimensi & Geometri|Notasi Gerakan|Katalog 34 Dunia|Arsitektur Semesta|Mengapa Rust|Rahasia Penjelajah|Posisi yang mungkin|Kata sandi|menempati|hiperkubus|penjelajah|Ke Ruang Main)\b/);
        if (idLeft) codexProblems.push('the English Codex still shows Indonesian text: ' + JSON.stringify(idLeft[0]));
        // Table headers are styled uppercase, so innerText comes back shouting.
        const low = text.toLowerCase();
        for (const want of ['reachable positions', 'move notation', 'explorer secrets', 'to the play lab']) {
          if (!low.includes(want)) codexProblems.push('the English Codex is missing ' + JSON.stringify(want));
        }
        codexNote = 'English Codex · ' + text.length + ' chars';
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      codexProblems.push('codex language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'codex-lang', heading: codexNote || 'Codex follows the language toggle', ok: codexProblems.length === 0, problems: codexProblems });
    if (codexProblems.length) failures.push('codex-lang: ' + codexProblems.join(', '));
  }

  // The Commons compose forms carry labels only as sibling text, so every
  // control needs its own accessible name; the comment box relied on its
  // placeholder alone.
  if (runRoomFlow && routes.includes('commons')) {
    const caProblems = [];
    let caNote = '';
    const waitCa = async (expr, timeoutMs = 6000) => {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (await evaluate(cdp, expr)) return true;
        await sleep(120);
      }
      return false;
    };
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedCa = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=commons-a11y#/commons' });
      await loadedCa;
      const caReady = await waitCa(`!![...document.querySelectorAll('#view button')].find((b) => /write transmission/i.test(b.innerText || ''))`, 8000);
      if (!caReady) {
        caProblems.push('the Commons page has no Write Transmission button');
      } else {
        const commentLabels = await evaluate(cdp, `[...document.querySelectorAll('#view .comment-list input[type="text"]')].map((el) => el.getAttribute('aria-label') || '')`);
        if (commentLabels.some((x) => !x)) caProblems.push('a Commons comment input has no accessible name');
        const chatLog = await evaluate(cdp, `(() => { const el = document.querySelector('#view .chat-messages'); return el ? { role: el.getAttribute('role'), live: el.getAttribute('aria-live'), label: el.getAttribute('aria-label') } : null; })()`);
        if (!chatLog) caProblems.push('the Commons chat has no message log');
        else if (chatLog.role !== 'log' || chatLog.live !== 'polite' || !chatLog.label) caProblems.push('the Commons chat log lacks role=log/aria-live/label: ' + JSON.stringify(chatLog));
        const postsReady = await waitCa(`document.querySelectorAll('#view .post-action').length > 0`, 8000);
        if (!postsReady) caProblems.push('the Commons page rendered no post actions');
        const postActions = await evaluate(cdp, `(() => {
          const btns = [...document.querySelectorAll('#view .post-action')];
          const likes = btns.filter((b) => b.hasAttribute('aria-pressed'));
          const comments = btns.filter((b) => b.hasAttribute('aria-expanded'));
          const chatBtn = document.querySelector('#view .chat-form button[type="submit"]');
          return {
            total: btns.length,
            likes: likes.length,
            comments: comments.length,
            likeNamed: likes.filter((b) => /^Like this post \\(\\d+\\)$/.test(b.getAttribute('aria-label') || '')).length,
            likePressed: likes.filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-pressed') === 'false').length,
            commentExpanded: comments.filter((b) => b.getAttribute('aria-expanded') === 'true' || b.getAttribute('aria-expanded') === 'false').length,
            chatLabel: chatBtn ? (chatBtn.getAttribute('aria-label') || '') : '',
          };
        })()`);
        if (!postActions.chatLabel) caProblems.push('the Commons chat send button has no accessible name');
        if (!postActions.likes || postActions.likes !== postActions.likeNamed || postActions.likePressed !== postActions.likes) caProblems.push('Commons like buttons lack names or pressed state: ' + JSON.stringify(postActions));
        if (!postActions.comments || postActions.commentExpanded !== postActions.comments) caProblems.push('Commons comment toggles lack expanded state: ' + JSON.stringify(postActions));
        const checkModal = async (opener, minFields, label) => {
          const clicked = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('#view button')].find((x) => ${opener}.test(x.innerText || '')); if (!b) return false; b.click(); return true; })()`);
          if (!clicked) { caProblems.push('the Commons page has no ' + label + ' button'); return; }
          const modalOpen = await waitCa(`document.querySelectorAll('#modal-root .modal input, #modal-root .modal select, #modal-root .modal textarea').length >= ${minFields}`, 4000);
          if (!modalOpen) { caProblems.push('the Commons ' + label + ' modal did not open its fields'); return; }
          const fields = await evaluate(cdp, `[...document.querySelectorAll('#modal-root .modal input, #modal-root .modal select, #modal-root .modal textarea')].map((el) => el.getAttribute('aria-label') || '')`);
          if (fields.length < minFields || fields.some((x) => !x)) caProblems.push('a Commons ' + label + ' field has no accessible name: ' + JSON.stringify(fields));
          await evaluate(cdp, `(() => { const b = document.querySelector('#modal-root .modal-close'); if (b) b.click(); })()`);
          await sleep(120);
        };
        await checkModal('/write transmission/i', 4, 'Write Transmission');
        await checkModal('/new crew/i', 2, 'New Crew');
        caNote = 'comment input + ' + 'new post + new crew fields labelled · chat/like buttons named · chat log polite';
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      caProblems.push('commons accessibility check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'commons-a11y', heading: caNote || 'Commons forms have accessible names', ok: caProblems.length === 0, problems: caProblems });
    if (caProblems.length) failures.push('commons-a11y: ' + caProblems.join(', '));
  }

  // The Manager follows the language toggle too: the release manager used to
  // render every label in Indonesian whatever language the app was set to.
  if (runRoomFlow && routes.includes('manager')) {
    const mgrProblems = [];
    let mgrNote = '';
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedMgr = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=manager#/manager' });
      await loadedMgr;
      const end = Date.now() + 8000;
      let text = '';
      while (Date.now() < end) {
        // The in-app docs panel renders the repository markdown (Indonesian), so
        // it is dropped: this check is about the Manager's own chrome.
        text = await evaluate(cdp, `(() => { const root = document.querySelector('.manager-grid'); if (!root) return ''; const copy = root.cloneNode(true); copy.querySelectorAll('.mgr-doc-body').forEach((n) => n.remove()); return copy.innerText || ''; })()`);
        if (text.length > 400 && !/Memuat versi/.test(text)) break;
        await sleep(120);
      }
      if (!text) mgrProblems.push('the Manager rendered no text');
      else {
        // innerText joins block elements without a separator ("…versi…PEMILIH VERSIReleases"),
        // so the markers are matched as case-insensitive substrings, not \b words.
        const idLeft = text.match(/(PEMILIH VERSI|LOKASI & DATA|PRATINJAU 3D|DOKUMENTASI IN-APP|Versi Rilis|Ganti Versi|Jadikan aktif|Catatan rilis|Unduh Linux|Unduh Windows|Belum ada daftar versi|tanpa GitHub|data aman|Memasang|Pasang ulang|Pasang|Salin perintah|Terpasang:|Versi aktif|Direktori data pengguna|Simpan direktori|pilihanmu|berkas lama tidak dipindahkan)/i);
        if (idLeft) mgrProblems.push('the English Manager still shows Indonesian text: ' + JSON.stringify(idLeft[0]));
        const low = text.toLowerCase();
        for (const want of ['version picker', 'locations & data', '3d / webgl preview', 'in-app docs', 'no github needed', 'data safe', 'open play lab', 'user data directory', 'save directory']) {
          if (!low.includes(want)) mgrProblems.push('the English Manager is missing ' + JSON.stringify(want));
        }
        mgrNote = 'English Manager · ' + text.length + ' chars';
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      mgrProblems.push('manager language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'manager-lang', heading: mgrNote || 'Manager follows the language toggle', ok: mgrProblems.length === 0, problems: mgrProblems });
    if (mgrProblems.length) failures.push('manager-lang: ' + mgrProblems.join(', '));
  }

  // The Manager's docs row opens one document panel, so it is a tablist and
  // not a pile of pressed chips: the old row was six `aria-pressed` buttons
  // with no owner for the panel below and no arrow-key move.
  if (runRoomFlow && routes.includes('manager')) {
    const maProblems = [];
    let maNote = '';
    try {
      const loadedMgrA11y = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=manager-a11y#/manager' });
      await loadedMgrA11y;
      const end = Date.now() + 8000;
      let st = null;
      while (Date.now() < end) {
        st = await evaluate(cdp, `(() => {
          const strip = document.querySelector('.manager-grid [role="tablist"]');
          if (!strip) return null;
          const tabs = [...strip.querySelectorAll('[role="tab"]')];
          if (tabs.length < 3) return null;
          const panel = document.getElementById('mgr-doc-panel');
          const on = tabs.find((tb) => tb.getAttribute('aria-selected') === 'true');
          const label = strip.getAttribute('aria-label') || document.getElementById(strip.getAttribute('aria-labelledby') || '')?.textContent || '';
          return {
            label: (label || '').trim(),
            count: tabs.length,
            selected: tabs.filter((tb) => tb.getAttribute('aria-selected') === 'true').length,
            on: on?.id || '',
            wiring: tabs.every((tb) => tb.id && tb.getAttribute('aria-controls') === 'mgr-doc-panel'),
            panelRole: panel?.getAttribute('role') || '',
            panelLabel: panel?.getAttribute('aria-labelledby') || '',
            pressed: tabs.filter((tb) => tb.hasAttribute('aria-pressed')).length,
            roving: tabs.filter((tb) => tb.tabIndex === 0).length + '|' + tabs.filter((tb) => tb.tabIndex === -1).length,
          };
        })()`);
        if (st && st.selected === 1 && st.panelLabel) break;
        await sleep(120);
      }
      if (!st) maProblems.push('the Manager docs row is not a tablist of at least three tabs');
      else {
        if (!st.label) maProblems.push('the docs tablist has no accessible name');
        if (st.selected !== 1) maProblems.push('the docs tablist has ' + st.selected + ' selected tabs, expected 1');
        if (!st.wiring) maProblems.push('a docs tab is missing its id or aria-controls="mgr-doc-panel"');
        if (st.panelRole !== 'tabpanel') maProblems.push('the docs panel is not role="tabpanel" (got ' + JSON.stringify(st.panelRole) + ')');
        if (st.panelLabel !== st.on) maProblems.push('the docs panel is labelled by ' + JSON.stringify(st.panelLabel) + ', not the selected tab ' + JSON.stringify(st.on));
        if (st.pressed) maProblems.push(st.pressed + ' docs chips still report aria-pressed');
        if (st.roving !== '1|' + (st.count - 1)) maProblems.push('the docs tabs do not use a roving tabindex (got ' + st.roving + ')');
        if (!maProblems.length) {
          const arrow = await evaluate(cdp, `(() => { const strip = document.querySelector('.manager-grid [role="tablist"]'); const on = strip?.querySelector('[role="tab"][aria-selected="true"]'); if (!on) return 'missing||'; const before = on.id; on.focus(); on.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); return before + '|' + (strip.querySelector('[role="tab"][aria-selected="true"]')?.id || '') + '|' + document.activeElement?.id; })()`);
          const [before, after, focused] = String(arrow).split('|');
          await sleep(200);
          const panelNow = await evaluate(cdp, `document.getElementById('mgr-doc-panel')?.getAttribute('aria-labelledby') || ''`);
          if (!after || after === before) maProblems.push('ArrowRight did not move the docs tab (' + arrow + ')');
          if (focused !== after) maProblems.push('the arrow key lost the focus (' + arrow + ')');
          if (panelNow && panelNow !== after) maProblems.push('the docs panel still names ' + JSON.stringify(panelNow) + ' after the arrow move');
          maNote = `docs tablist ${st.count} tabs · ${st.label} · arrow ${before}>${after}`;
        }
      }
      // The location rows have icon-only copy buttons: each needs its own name
      // (not just the shared title "Salin") so a screen reader can tell which
      // path it is about to copy.
      let copies = { n: 0, labels: [] };
      const copyEnd = Date.now() + 6000;
      while (Date.now() < copyEnd) {
        copies = await evaluate(cdp, `(() => {
          const btns = [...document.querySelectorAll('.manager-grid button')].filter((b) => b.querySelector('svg') && !(b.innerText || '').trim());
          return { n: btns.length, labels: btns.map((b) => (b.getAttribute('aria-label') || '').trim()) };
        })()`);
        if (copies.n > 0 && copies.labels.every(Boolean)) break;
        await sleep(150);
      }
      if (!copies.n) maProblems.push('the Manager locations rendered no icon-only copy buttons');
      else if (copies.labels.some((l) => !l)) maProblems.push('a Manager location copy button has no accessible name: ' + JSON.stringify(copies.labels));
      else if (new Set(copies.labels).size !== copies.n) maProblems.push('Manager location copy buttons share the same accessible name: ' + JSON.stringify(copies.labels));
      else maNote += ' · copy labels ' + copies.n + '/' + copies.n;
    } catch (err) {
      maProblems.push('manager accessibility check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'manager-a11y', heading: maNote || 'Manager docs chips are a real tablist', ok: maProblems.length === 0, problems: maProblems });
    if (maProblems.length) failures.push('manager-a11y: ' + maProblems.join(', '));
  }

  // The Masukan board follows the language toggle too: the consumer feedback
  // page - the surface this loop is fed from - used to render every label,
  // placeholder, empty state and toast in Indonesian whatever the app language.
  if (runRoomFlow && routes.includes('feedback')) {
    const fbProblems = [];
    let fbNote = '';
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedFb = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=feedback#/feedback' });
      await loadedFb;
      const end = Date.now() + 8000;
      // The board renders the hero, then the filters and the list in separate
      // passes, so poll until every English label is on screen instead of
      // reading the first frame that happens to be non-empty.
      const wants = ['community feedback', 'feedback board & owner inbox', 'community board', 'my feedback', 'send feedback', 'all statuses', 'send the first feedback'];
      let text = '';
      while (Date.now() < end) {
        text = await evaluate(cdp, `document.querySelector('#view')?.innerText || ''`);
        const ready = text.length > 200 && !/Memuat masukan/.test(text) && wants.every((w) => text.toLowerCase().includes(w));
        if (ready) break;
        await sleep(120);
      }
      if (!text) fbProblems.push('the Masukan board rendered no text');
      else {
        // innerText joins block elements without a separator, so the markers are
        // matched as case-insensitive substrings, not \b words.
        const idLeft = text.match(/(MASUKAN KOMUNITAS|Papan Masukan|Kirim Masukan|Papan Komunitas|Masukan Saya|Semua status|Cari masukan|Tulis di aplikasi|Masuk inbox pemilik|Ditriase|Status diumumkan|Belum ada masukan|Terbaru|Terpopuler)/i);
        if (idLeft) fbProblems.push('the English Masukan board still shows Indonesian text: ' + JSON.stringify(idLeft[0]));
        const low = text.toLowerCase();
        for (const want of wants) {
          if (!low.includes(want)) fbProblems.push('the English Masukan board is missing ' + JSON.stringify(want));
        }
        const fbTabs = await evaluate(cdp, `(() => { const tl = document.querySelector('#view [role="tablist"]'); const t = tl?.querySelector('[role="tab"][aria-selected="true"]'); const p = document.querySelector('#view [role="tabpanel"]'); if (!tl || !t || !p) return 'missing'; return t.tabIndex + '|' + (t.getAttribute('aria-controls') === p.id) + '|' + (p.getAttribute('aria-labelledby') === t.id); })()`);
        if (fbTabs !== '0|true|true') fbProblems.push('the Masukan tablist/tabpanel wiring is ' + fbTabs);
        const fbA11y = await evaluate(cdp, `(() => {
          const selects = [...document.querySelectorAll('#view .fb-filters select')];
          const search = document.querySelector('#view .fb-search');
          const kinds = [...document.querySelectorAll('#view .fb-filter-row .chip-btn')];
          return {
            selects: selects.map((s) => s.getAttribute('aria-label') || ''),
            search: search ? search.getAttribute('aria-label') || '' : '',
            kinds: kinds.length,
            pressed: kinds.filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-pressed') === 'false').length,
            active: kinds.filter((b) => b.getAttribute('aria-pressed') === 'true').length,
          };
        })()`);
        if (!fbA11y.selects.length || fbA11y.selects.some((x) => !x)) fbProblems.push('a Masukan filter select has no accessible name: ' + JSON.stringify(fbA11y.selects));
        if (!fbA11y.search) fbProblems.push('the Masukan search input has no accessible name');
        if (!fbA11y.kinds || fbA11y.pressed !== fbA11y.kinds || fbA11y.active !== 1) fbProblems.push('the Masukan kind filter buttons do not report aria-pressed: ' + JSON.stringify(fbA11y));
        fbNote = 'English Masukan board · ' + text.length + ' chars · tabs ' + fbTabs + ' · filters ' + fbA11y.selects.length + ' · kinds ' + fbA11y.pressed + '/' + fbA11y.kinds;
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      fbProblems.push('feedback language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'feedback-lang', heading: fbNote || 'Masukan board follows the language toggle', ok: fbProblems.length === 0, problems: fbProblems });
    if (fbProblems.length) failures.push('feedback-lang: ' + fbProblems.join(', '));
  }

  // The Arena follows the language toggle too: its tabs, leaderboard columns,
  // event cards and room controls used to render in Indonesian whatever
  // language the app was set to. All three tabs are checked.
  if (runRoomFlow && routes.includes('arena')) {
    const arenaProblems = [];
    const arenaNotes = [];
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const tabs = [
        { tab: 'boards', idLeft: /(Papan Peringkat|Room Langsung|Harian|Mingguan|Sepanjang Masa|Peringkat XP|Semua puzzle|Penjelajah|Gelar|Penaklukan|Jadilah yang pertama)/i, want: ['leaderboards', 'daily', 'weekly', 'all-time', 'xp ranking'] },
        // The weekly official board is always live, so its English title proves
        // the event card renders `title_en` rather than the Indonesian `title`.
        // The weekly official board is always live, so its English title proves
        // the event card renders `title_en` rather than the Indonesian `title`,
        // and its kind chip proves an official weekly board is labelled as one
        // instead of being filed under `community`.
        { tab: 'events', idLeft: /(Buat Event|Belum ada event|Buat event komunitas|KLASEMEN EVENT|Gabung Event|Sprint Mingguan|papan mingguan)/i, want: ['create event', 'weekly sprint', 'weekly board'] },
        { tab: 'rooms', idLeft: /(Room Langsung|Buat Room|Belum ada room|Arsiparis|Salin kode room|Quick Match mencari|Nama room|Kode room|Kirim pesan)/i, want: ['create room', 'quick match'] },
      ];
      for (const { tab, idLeft, want } of tabs) {
        const loadedArena = waitLoad();
        await cdp.send('Page.navigate', { url: base + '/?smoke=arena-' + tab + '#/arena?tab=' + tab });
        await loadedArena;
        const end = Date.now() + 8000;
        let text = '';
        while (Date.now() < end) {
          text = await evaluate(cdp, `document.querySelector('#view')?.innerText || ''`);
          if (text.length > 120 && want.every((w) => text.toLowerCase().includes(w))) break;
          await sleep(120);
        }
        if (!text) { arenaProblems.push('the Arena ' + tab + ' tab rendered no text'); continue; }
        // innerText joins block elements without a separator, so the markers are
        // matched as case-insensitive substrings, not \b words.
        const left = text.match(idLeft);
        if (left) arenaProblems.push('the English Arena ' + tab + ' tab still shows Indonesian text: ' + JSON.stringify(left[0]));
        const low = text.toLowerCase();
        for (const w of want) {
          if (!low.includes(w)) arenaProblems.push('the English Arena ' + tab + ' tab is missing ' + JSON.stringify(w));
        }
        arenaNotes.push(tab + ' ' + text.length + ' chars');
        const tabWiring = await evaluate(cdp, `(() => { const tl = document.querySelector('#view [role="tablist"]'); const t = tl?.querySelector('[role="tab"][aria-selected="true"]'); const p = document.querySelector('#view [role="tabpanel"]'); if (!tl || !t || !p) return 'missing'; return t.tabIndex + '|' + (t.getAttribute('aria-controls') === p.id) + '|' + (p.getAttribute('aria-labelledby') === t.id); })()`);
        if (tabWiring !== '0|true|true') arenaProblems.push('the Arena ' + tab + ' tablist/tabpanel wiring is ' + tabWiring);
        // The leaderboard scope strip is a second, nested tablist: it needs its own
        // labelled strip, a tabpanel owner and a roving tabindex, and an arrow key
        // must move the scope (which re-reads the board) without losing the focus.
        if (tab === 'boards') {
          const scopeWiring = await evaluate(cdp, `(() => { const tl = [...document.querySelectorAll('#view [role="tablist"]')][1]; if (!tl) return 'missing'; const on = tl.querySelector('[role="tab"][aria-selected="true"]'); if (!on) return 'no-selected'; const panel = document.getElementById(on.getAttribute('aria-controls') || ''); if (!panel || panel.getAttribute('role') !== 'tabpanel') return 'no-panel'; const off = [...tl.querySelectorAll('[role="tab"]')].filter((b) => b !== on); return (tl.getAttribute('aria-label') || '') + '|' + (panel.getAttribute('aria-labelledby') === on.id) + '|' + (on.tabIndex === 0) + '|' + off.every((b) => b.tabIndex === -1); })()`);
          if (!/^.+\|true\|true\|true$/.test(scopeWiring)) arenaProblems.push('the Arena scope strip is ' + scopeWiring);
          else arenaNotes.push('scope ' + scopeWiring.split('|')[0]);
          const scopeArrow = await evaluate(cdp, `(() => { const tl = [...document.querySelectorAll('#view [role="tablist"]')][1]; const on = tl?.querySelector('[role="tab"][aria-selected="true"]'); if (!on) return 'missing|'; on.focus(); on.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); const now = document.querySelector('#view [role="tablist"] [data-scope][aria-selected="true"]'); return (on.dataset.scope || '') + '|' + (now?.dataset.scope || '') + '|' + (document.activeElement === now); })()`);
          const [beforeScope, afterScope, scopeFocus] = scopeArrow.split('|');
          if (!beforeScope || !afterScope || beforeScope === afterScope || scopeFocus !== 'true') arenaProblems.push('the Arena scope strip did not follow an arrow key: ' + scopeArrow);
          else arenaNotes.push('scope arrow ' + beforeScope + '>' + afterScope);
        }
        // The community prize allowance (`MAX_COMMUNITY_PRIZES_PER_DAY`, shared by
        // event challenges and expeditions) is named on the card where a player
        // picks a board, not only after the lap is played.
        if (tab === 'events') {
          const allowance = await evaluate(cdp, `(() => { const el = document.querySelector('#view [data-community-left]'); return el ? el.getAttribute('data-community-left') + '|' + el.textContent : 'missing'; })()`);
          if (allowance === 'missing') arenaProblems.push('the Arena events tab does not name the community prize allowance');
          else if (!/community board prizes left today/i.test(allowance)) arenaProblems.push('the Arena events allowance chip reads ' + JSON.stringify(allowance));
          else arenaNotes.push('allowance ' + allowance.split('|')[0]);
        }
        // The race prize allowance (`MAX_ROOM_PRIZES_PER_DAY`) is named where a
        // player creates or joins a room, not only on the Play panel afterwards.
        if (tab === 'rooms') {
          const raceAllowance = await evaluate(cdp, `(() => { const el = document.querySelector('#view [data-room-left]'); return el ? el.getAttribute('data-room-left') + '|' + el.textContent : 'missing'; })()`);
          if (raceAllowance === 'missing') arenaProblems.push('the Arena rooms tab does not name the race prize allowance');
          else if (!/race prizes left today/i.test(raceAllowance)) arenaProblems.push('the Arena rooms allowance chip reads ' + JSON.stringify(raceAllowance));
          else arenaNotes.push('races ' + raceAllowance.split('|')[0]);
        }
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      arenaProblems.push('arena language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'arena-lang', heading: arenaNotes.join(' · ') || 'Arena follows the language toggle', ok: arenaProblems.length === 0, problems: arenaProblems });
    if (arenaProblems.length) failures.push('arena-lang: ' + arenaProblems.join(', '));
  }

  // The Studio follows the language toggle too: its tab bar, the forge, skin and
  // event forms with their placeholders and tips, the blueprint list and the
  // replay theatre used to render in Indonesian whatever language the app was
  // set to. Three tabs are checked.
  if (runRoomFlow && routes.includes('studio')) {
    const studioProblems = [];
    const studioNotes = [];
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const tabs = [
        { tab: 'forge', quota: true, idLeft: /(Terbitkan Ekspedisi|EKSPEDISI TERBARU|Judul ekspedisi|Panjang kocokan|Par langkah|Par waktu|Seed \(opsional\)|Skin hadiah|Tanpa skin khusus|Belum ada ekspedisi|dimainkan|Forge Ekspedisi)/i, want: ['expedition forge', 'publish expedition', 'latest expeditions', 'scramble length'] },
        { tab: 'skin', idLeft: /(Terbitkan Skin|Warna skin|Puzzle pratinjau|Nama skin|Harga|Buka Bazaar|Atelier Skin|Gunakan kontras tinggi)/i, want: ['skin atelier', 'skin colours (6)', 'publish skin'] },
        { tab: 'event', quota: true, idLeft: /(Terbitkan Event|CATATAN|Judul event|Durasi \(jam\)|Arsitek Event|Lihat Event|berhadiah XP)/i, want: ['event architect', 'publish event', 'duration (hours)'] },
      ];
      for (const { tab, idLeft, want, quota } of tabs) {
        const loadedStudio = waitLoad();
        await cdp.send('Page.navigate', { url: base + '/?smoke=studio-' + tab + '#/studio?tab=' + tab });
        await loadedStudio;
        const end = Date.now() + 8000;
        let text = '';
        while (Date.now() < end) {
          text = await evaluate(cdp, `document.querySelector('#view')?.innerText || ''`);
          if (text.length > 120 && want.every((w) => text.toLowerCase().includes(w))) break;
          await sleep(120);
        }
        if (!text) { studioProblems.push('the Studio ' + tab + ' tab rendered no text'); continue; }
        // innerText joins block elements without a separator, so the markers are
        // matched as case-insensitive substrings, not \b words.
        const left = text.match(idLeft);
        if (left) studioProblems.push('the English Studio ' + tab + ' tab still shows Indonesian text: ' + JSON.stringify(left[0]));
        const low = text.toLowerCase();
        for (const w of want) {
          if (!low.includes(w)) studioProblems.push('the English Studio ' + tab + ' tab is missing ' + JSON.stringify(w));
        }
        studioNotes.push(tab + ' ' + text.length + ' chars');
        const studioTabs = await evaluate(cdp, `(() => { const tl = document.querySelector('#view [role="tablist"]'); const t = tl?.querySelector('[role="tab"][aria-selected="true"]'); const p = document.querySelector('#view [role="tabpanel"]'); if (!tl || !t || !p) return 'missing'; return t.tabIndex + '|' + (t.getAttribute('aria-controls') === p.id) + '|' + (p.getAttribute('aria-labelledby') === t.id); })()`);
        if (studioTabs !== '0|true|true') studioProblems.push('the Studio ' + tab + ' tablist/tabpanel wiring is ' + studioTabs);
        // The publishing allowance the server enforces (MAX_BOARDS_PER_DAY, shared
        // by events and expeditions) used to be discovered only from the 409 the
        // publish button returned after the whole form was filled: both forms now
        // read prize_state.boards_left before the form and say what is left.
        if (quota) {
          const quotaState = await evaluate(cdp, `(() => { const q = document.querySelector('#view [data-quota="boards"]'); if (!q) return 'missing'; const chip = q.querySelector('[data-boards-left]'); if (!chip) return 'no-chip'; const btn = q._publishBtn; return (q.hidden ? 'hidden' : 'shown') + '|' + chip.getAttribute('data-boards-left') + '|' + (btn ? (btn.disabled ? 'off' : 'on') : 'no-button'); })()`);
          const leftN = Number((quotaState.split('|')[1] ?? '0'));
          if (!/^shown\|\d+\|(on|off)$/.test(quotaState)) studioProblems.push('the Studio ' + tab + ' publish allowance reads ' + quotaState);
          else if (leftN > 0 && quotaState.endsWith('|off')) studioProblems.push('the Studio ' + tab + ' publish button is off with ' + leftN + ' boards left');
          else studioNotes.push(tab + ' boards left ' + leftN);
        }
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      studioProblems.push('studio language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'studio-lang', heading: studioNotes.join(' · ') || 'Studio follows the language toggle', ok: studioProblems.length === 0, problems: studioProblems });
    if (studioProblems.length) failures.push('studio-lang: ' + studioProblems.join(', '));
  }

  // The Bazaar follows the language toggle too: the category/sort filters, the
  // item cards and the whole publish modal (labels, placeholders, aria labels)
  // used to render in Indonesian whatever language the app was set to.
  if (runRoomFlow && routes.includes('bazaar')) {
    const bazaarProblems = [];
    const bazaarNotes = [];
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedBazaar = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=bazaar#/bazaar' });
      await loadedBazaar;
      const want = ['popular', 'newest', 'price', 'my collection', 'publish work'];
      const end = Date.now() + 8000;
      let text = '';
      while (Date.now() < end) {
        text = await evaluate(cdp, `document.querySelector('#view')?.innerText || ''`);
        if (text.length > 80 && want.every((w) => text.toLowerCase().includes(w))) break;
        await sleep(120);
      }
      if (!text) {
        bazaarProblems.push('the Bazaar page rendered no text');
      } else {
        const left = text.match(/(Koleksi Saya|Terbitkan Karya|Populer|Terbaru|Tidak ada karya ditemukan|Koleksimu masih kosong| diambil|oleh )/i);
        if (left) bazaarProblems.push('the English Bazaar still shows Indonesian text: ' + JSON.stringify(left[0]));
        const low = text.toLowerCase();
        for (const w of want) {
          if (!low.includes(w)) bazaarProblems.push('the English Bazaar is missing ' + JSON.stringify(w));
        }
        const bzA11y = await evaluate(cdp, `(() => {
          const tl = document.querySelector('#view [role="tablist"]');
          const tabs = tl ? [...tl.querySelectorAll('[role="tab"]')] : [];
          const sel = tabs.filter((b) => b.getAttribute('aria-selected') === 'true');
          const panel = document.querySelector('#view [role="tabpanel"]');
          const roving = tabs.every((b) => b.tabIndex === (b.getAttribute('aria-selected') === 'true' ? 0 : -1));
          const search = document.querySelector('#view .bz-search');
          const sort = document.querySelector('#view .bz-sort');
          const mine = [...document.querySelectorAll('#view button')].find((b) => /my collection/i.test(b.innerText || ''));
          return {
            tabs: tabs.length,
            selected: sel.length,
            roving,
            label: tl ? tl.getAttribute('aria-label') || '' : '',
            controls: tabs.every((b) => !!panel && b.getAttribute('aria-controls') === panel.id),
            labelledBy: panel && sel.length === 1 ? panel.getAttribute('aria-labelledby') === sel[0].id : false,
            search: search ? search.getAttribute('aria-label') || '' : '',
            sort: sort ? sort.getAttribute('aria-label') || '' : '',
            mine: mine ? mine.getAttribute('aria-pressed') : null,
          };
        })()`);
        if (!bzA11y.tabs || bzA11y.selected !== 1 || !bzA11y.label || !bzA11y.controls || !bzA11y.roving || !bzA11y.labelledBy) bazaarProblems.push('the Bazaar category strip is not a labelled tablist: ' + JSON.stringify(bzA11y));
        if (!bzA11y.search) bazaarProblems.push('the Bazaar search input has no accessible name');
        if (!bzA11y.sort) bazaarProblems.push('the Bazaar sort select has no accessible name');
        if (bzA11y.mine !== 'true' && bzA11y.mine !== 'false') bazaarProblems.push('the Bazaar My Collection toggle has no aria-pressed: ' + JSON.stringify(bzA11y.mine));
        bazaarNotes.push('market ' + text.length + ' chars · filters ' + bzA11y.tabs + ' · selected ' + bzA11y.selected + ' · ' + bzA11y.label);
      }
      // The publish modal carries most of the page's labels, so it is opened and
      // read too.
      const opened = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('button')].find((x) => /publish work/i.test(x.innerText || '')); if (!b) return false; b.click(); return true; })()`);
      if (!opened) {
        bazaarProblems.push('the Bazaar has no Publish Work button');
      } else {
        let modalText = '';
        const modalEnd = Date.now() + 5000;
        while (Date.now() < modalEnd) {
          modalText = await evaluate(cdp, `document.querySelector('#modal-root .modal[role="dialog"]')?.innerText || ''`);
          if (modalText.length > 60) break;
          await sleep(120);
        }
        if (!modalText) {
          bazaarProblems.push('the Bazaar publish modal did not open');
        } else {
          const modalLeft = modalText.match(/(Jenis karya|Nama karya|Deskripsi singkat|Harga \(Kredit|Enam warna skin|Daftar item)/i);
          if (modalLeft) bazaarProblems.push('the English Bazaar publish modal still shows Indonesian text: ' + JSON.stringify(modalLeft[0]));
          const mlow = modalText.toLowerCase();
          for (const w of ['work type', 'name', 'price (prism credits)', 'six skin colours']) {
            if (!mlow.includes(w)) bazaarProblems.push('the English Bazaar publish modal is missing ' + JSON.stringify(w));
          }
          const colorA11y = await evaluate(cdp, `(() => { const ins = [...document.querySelectorAll('#modal-root input[type="color"]')]; return { n: ins.length, labelled: ins.filter((i) => (i.getAttribute('aria-label') || '').trim().length > 0).length }; })()`);
          if (!colorA11y.n || colorA11y.labelled !== colorA11y.n) bazaarProblems.push('the Bazaar colour inputs are not all labelled: ' + JSON.stringify(colorA11y));
          bazaarNotes.push('publish modal ' + modalText.length + ' chars · colours ' + colorA11y.labelled + '/' + colorA11y.n);
        }
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      bazaarProblems.push('bazaar language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'bazaar-lang', heading: bazaarNotes.join(' · ') || 'Bazaar follows the language toggle', ok: bazaarProblems.length === 0, problems: bazaarProblems });
    if (bazaarProblems.length) failures.push('bazaar-lang: ' + bazaarProblems.join(', '));
  }

  // The Explorer Profile follows the language toggle too: the statistics,
  // season tiers, inventory, records, settings switches and the edit modal used
  // to render in Indonesian whatever language the app was set to.
  if (runRoomFlow && routes.includes('profile')) {
    const profileProblems = [];
    const profileNotes = [];
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedProfile = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=profile#/profile' });
      await loadedProfile;
      const want = ['achievements', 'inventory', 'history', 'replay', 'best times', 'settings', 'sound:', 'auto rotate:', 'language: english', 'account', 'registered', 'server', 'version'];
      const end = Date.now() + 8000;
      let text = '';
      while (Date.now() < end) {
        text = await evaluate(cdp, `document.querySelector('#view')?.innerText || ''`);
        if (text.length > 120 && want.every((w) => text.toLowerCase().includes(w))) break;
        await sleep(120);
      }
      if (!text) {
        profileProblems.push('the Profile page rendered no text');
      } else {
        const left = text.match(/(Penaklukan|Total langkah|Total waktu|Koleksi|Ujian tuntas|Waktu Terbaik|Suara:|Putar Otomatis|Bahasa:|Akun|Terdaftar|Belum ada item|Belum ada rekor|Riwayat|Belum ada percobaan|masuk rekor|Pencapaian|Klaim|Diklaim|Terbuka|Terkunci|hari lagi|Kumpulkan XP musim)/i);
        if (left) profileProblems.push('the English Profile still shows Indonesian text: ' + JSON.stringify(left[0]));
        const low = text.toLowerCase();
        for (const w of want) {
          if (!low.includes(w)) profileProblems.push('the English Profile is missing ' + JSON.stringify(w));
        }
        // The attempt log card renders its body, not just its title: either the
        // empty line or the "{n} attempts · {k} counted" chip needs the word.
        if (!/attempts/i.test(text)) profileProblems.push('the English Profile shows no attempt history line: ' + JSON.stringify(text.slice(0, 160)));
        // Every attempt on record can be watched again: the history rows carry a
        // Replay button that opens the play page in replay mode for that run id.
        const replayBtns = await evaluate(cdp, `[...document.querySelectorAll('#view button')].filter((b) => /^replay$/i.test((b.innerText || '').trim()) && /^Replay: /.test(b.getAttribute('aria-label') || '')).length`);
        if (!replayBtns) profileProblems.push('the English Profile history has no Replay button for its attempts');
        // The Records card reads like a record table: the header counts how many
        // boards hold one at all, and every row can be opened to be beaten again.
        const recordChip = await evaluate(cdp, `[...document.querySelectorAll('#view .chip')].map((c) => (c.innerText || '').trim()).find((x) => /^Records \\d+\\/\\d+ boards$/i.test(x)) || ''`);
        if (!recordChip) profileProblems.push('the English Profile records card does not count the boards it has a record on');
        const beatBtns = await evaluate(cdp, `[...document.querySelectorAll('#view button')].filter((b) => /^beat it$/i.test((b.innerText || '').trim()) && /^Beat it: /.test(b.getAttribute('aria-label') || '')).length`);
        if (!beatBtns) profileProblems.push('the English Profile records card has no button to reopen a board it holds a record on');
        profileNotes.push('records ' + JSON.stringify(recordChip) + ' · beat buttons ' + beatBtns);
        const pressed = await evaluate(cdp, `[...document.querySelectorAll('#view button[aria-pressed]')].map((b) => b.getAttribute('aria-pressed'))`);
        if (pressed.length < 2) profileProblems.push('the Profile settings toggles do not expose aria-pressed: ' + JSON.stringify(pressed));
        if (pressed.some((v) => v !== 'true' && v !== 'false')) profileProblems.push('a Profile settings toggle has a non-boolean aria-pressed: ' + JSON.stringify(pressed));
        const docTitle = await evaluate(cdp, `document.title || ''`);
        if (!/Explorer Profile/i.test(docTitle) || !/RUBHYSANT/.test(docTitle)) profileProblems.push('the Profile route did not set an English document title: ' + JSON.stringify(docTitle));
        const serverVer = await fetch(base + '/api/version').then((r) => r.json()).then((v) => v.version || '').catch(() => '');
        const verRow = await evaluate(cdp, `[...document.querySelectorAll('#view .kv')].map((r) => (r.innerText || '').trim()).find((x) => /RUBHYSANT v/i.test(x)) || ''`);
        if (!serverVer || !verRow.includes('v' + serverVer)) profileProblems.push('the Profile version row is ' + JSON.stringify(verRow) + ' instead of v' + serverVer);
        profileNotes.push('page ' + text.length + ' chars');
        profileNotes.push('replay buttons ' + replayBtns);
        profileNotes.push('pressed ' + JSON.stringify(pressed));
        profileNotes.push('version ' + JSON.stringify(verRow.replace(/\s+/g, ' ').slice(0, 40)));
        const practice = await evaluate(cdp, `(() => {
          const card = document.querySelector('#view [data-practice-stats]');
          if (!card) return null;
          const rows = [...card.querySelectorAll('[data-practice-row]')].map((r) => ({
            id: r.getAttribute('data-practice-row') || '',
            text: (r.innerText || '').trim(),
            tps: r.querySelector('[data-practice-tps]')?.getAttribute('data-practice-tps') || '',
            bars: r.querySelectorAll('svg.practice-spark rect').length,
            aria: r.querySelector('svg.practice-spark')?.getAttribute('aria-label') || '',
          }));
          return { title: (card.querySelector('h3')?.innerText || '').trim(), rows };
        })()`);
        if (!practice) profileProblems.push('the Profile has no practice stats card');
        else if (!/Practice Stats/i.test(practice.title)) profileProblems.push('the practice stats card title is not translated: ' + JSON.stringify(practice.title));
        else if (!practice.rows.length) profileProblems.push('the practice stats card lists no puzzles after recorded runs');
        else {
          const row = practice.rows.find((r) => r.id === 'cube-2') || practice.rows[0];
          const tpsVal = parseFloat(row.tps);
          if (!/sessions/i.test(row.text) || !/Best/i.test(row.text) || !/Avg 5/i.test(row.text) || !/TPS \d+\.\d{2}/.test(row.text)) profileProblems.push('a practice stats row is missing time/TPS wording: ' + JSON.stringify(row));
          else if (!(tpsVal > 0) || row.bars < 1 || !/Chart of the last/i.test(row.aria)) profileProblems.push('the practice stats row has no live TPS, sparkline bars or chart label: ' + JSON.stringify(row));
          else profileNotes.push('practice ' + practice.rows.length + ' boards · ' + row.id + ' ' + row.tps + ' TPS · ' + row.bars + ' bars');
        }
        profileNotes.push('title ' + JSON.stringify(docTitle));
        // The rank title next to the player's own title is server-written: it used
        // to stay Indonesian in English mode even once every label was translated.
        const rankLine = await evaluate(cdp, `document.querySelector('.profile-title')?.innerText || ''`);
        if (!/Wanderer|Explorer|Dimensional Architect|Prism Guardian|Archivist|Universe Legend/.test(rankLine)) {
          profileProblems.push('the English Profile shows no translated rank title: ' + JSON.stringify(rankLine));
        }
        profileNotes.push('rank ' + JSON.stringify(rankLine));
      }
      // The edit modal carries the profile field labels and aria labels.
      const opened = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('button')].find((x) => /edit profile/i.test(x.innerText || '')); if (!b) return false; b.click(); return true; })()`);
      if (!opened) {
        profileProblems.push('the Profile has no Edit Profile button');
      } else {
        let modalText = '';
        const modalEnd = Date.now() + 5000;
        while (Date.now() < modalEnd) {
          modalText = await evaluate(cdp, `document.querySelector('#modal-root .modal[role="dialog"]')?.innerText || ''`);
          if (modalText.length > 20) break;
          await sleep(120);
        }
        if (!modalText) {
          profileProblems.push('the Profile edit modal did not open');
        } else {
          const modalLeft = modalText.match(/(Nama tampilan|Gelar|Ubah Profil)/i);
          if (modalLeft) profileProblems.push('the English Profile edit modal still shows Indonesian text: ' + JSON.stringify(modalLeft[0]));
          const mlow = modalText.toLowerCase();
          for (const w of ['display name', 'title', 'bio']) {
            if (!mlow.includes(w)) profileProblems.push('the English Profile edit modal is missing ' + JSON.stringify(w));
          }
          profileNotes.push('edit modal ' + modalText.length + ' chars');
        }
        await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('#modal-root button')].find((x) => /cancel/i.test(x.innerText || '')); if (b) b.click(); })()`);
      }
      // A record is worth chasing only if the button that chases it really opens
      // the board: counting the buttons would pass even if the row routed
      // nowhere, so the check presses the first one and reads what opens.
      // The time the Profile row printed is the record the next board has to name.
      const beatTime = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('#view button')].find((x) => /^beat it$/i.test((x.innerText || '').trim()) && /^Beat it: /.test(x.getAttribute('aria-label') || '')); const row = b && b.closest('.kv'); const m = row ? (row.innerText || '').match(/\\d+:\\d\\d\\.\\d|\\d+\\.\\d\\ds/) : null; return m ? m[0] : ''; })()`);
      const beatTarget = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('#view button')].find((x) => /^beat it$/i.test((x.innerText || '').trim()) && /^Beat it: /.test(x.getAttribute('aria-label') || '')); if (!b) return ''; const name = (b.getAttribute('aria-label') || '').replace(/^Beat it: /, ''); b.click(); return name; })()`);
      if (!beatTarget) {
        profileProblems.push('the English Profile records card has no Beat it button to press');
      } else {
        let beatHash = '';
        const beatEnd = Date.now() + 8000;
        while (Date.now() < beatEnd) {
          beatHash = await evaluate(cdp, `location.hash || ''`);
          if (/^#\/play\/[a-z0-9-]+$/i.test(beatHash)) break;
          await sleep(120);
        }
        if (!/^#\/play\/[a-z0-9-]+$/i.test(beatHash)) {
          profileProblems.push('the Beat it button did not open a board: ' + JSON.stringify(beatHash));
        } else {
          // The whole page names every board in its pick list, so the board that
          // actually opened is read off the live canvas label instead.
          let canvasLabel = '';
          const boardEnd = Date.now() + 8000;
          while (Date.now() < boardEnd) {
            canvasLabel = await evaluate(cdp, `document.querySelector('#view canvas[role="application"]')?.getAttribute('aria-label') || ''`);
            if (canvasLabel && canvasLabel.toLowerCase().includes(beatTarget.toLowerCase())) break;
            await sleep(120);
          }
          if (!canvasLabel) {
            profileProblems.push('the Beat it button opened ' + JSON.stringify(beatHash) + ' with no board canvas');
          } else if (!canvasLabel.toLowerCase().includes(beatTarget.toLowerCase())) {
            profileProblems.push('the Beat it button opened ' + JSON.stringify(beatHash) + ' which is not the board it named: ' + JSON.stringify(canvasLabel) + ' vs ' + JSON.stringify(beatTarget));
          }
          // The board opened to beat a record has to name the record: the HUD
          // chip must carry the same time the Profile row read. Counting the
          // route alone would pass a page that gives the player no target.
          let targetChip = '';
          const chipEnd = Date.now() + 6000;
          while (Date.now() < chipEnd) {
            targetChip = await evaluate(cdp, `(() => { const c = document.querySelector('#view [data-pb="target"]'); if (!c || c.offsetParent === null) return ''; return (c.textContent || '').trim() + '|' + (c.getAttribute('aria-label') || ''); })()`);
            if (targetChip) break;
            await sleep(120);
          }
          // The time is compared whole, not by substring: `7.20s` contains
          // `2.20s`, so a chip showing the wrong record would pass a
          // `includes` check (proved by breaking the board on purpose).
          const targetTime = (targetChip.match(/\d+:\d\d\.\d|\d+\.\d\ds/) || [''])[0];
          if (!targetChip) {
            profileProblems.push('the board opened to beat a record does not name the record to beat');
          } else if (!targetTime) {
            profileProblems.push('the record target chip carries no time: ' + JSON.stringify(targetChip));
          } else if (beatTime && targetTime !== beatTime) {
            profileProblems.push('the board names ' + JSON.stringify(targetTime) + ' instead of the record it was opened for: ' + JSON.stringify(beatTime));
          }
          profileNotes.push('beat ' + JSON.stringify(beatTarget) + ' → ' + beatHash + ' · canvas ' + JSON.stringify(canvasLabel) + ' · target ' + JSON.stringify(targetChip));
        }
      }
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
    } catch (err) {
      profileProblems.push('profile language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'profile-lang', heading: profileNotes.join(' · ') || 'Profile follows the language toggle', ok: profileProblems.length === 0, problems: profileProblems });
    if (profileProblems.length) failures.push('profile-lang: ' + profileProblems.join(', '));
  }

  // The last three pages that still carried Indonesian literals follow the
  // toggle too: the Dimensional Ladder, the Observatory dashboard and the
  // Commons hub (with its New Crew modal, which holds labels no page-level text
  // check can reach).
  if (runRoomFlow) {
    const pageChecks = [
      {
        name: 'ladder-lang', route: 'ladder', url: '/?smoke=ladder#/ladder',
        want: ['trials cleared', 'total stars', 'up next', 'enter trial', 'acts'],
        left: /(Ujian Tuntas|Total Bintang|Masuk Ujian|UJIAN \d|BERIKUTNYA|Terbaik:|Semua ujian telah dituntaskan|\bAkta\b)/i,
      },
      {
        name: 'observatory-lang', route: 'observatory', url: '/?smoke=observatory#/observatory',
        want: ['simulated worlds', 'daily challenge', 'live feed', 'presence', 'fair play', 'bazaar works', 'expedition pays in full', 'community boards may be published', 'official weekly board rolls over every monday'],
        left: /(Dunia Simulasi|Tantangan Harian|ARUS LANGSUNG|Belum dimainkan|Papan Harian|34 ujian dalam lima akta|Papan peringkat, event|TIER TERBUKA|Lihat Hadiah|Tidak ada event aktif|Buka Arena|Belum ada penjelajah lain|ekspedisi membayar|ujian membayar| stiker)/i,
      },
      {
        name: 'commons-lang', route: 'commons', url: '/?smoke=commons#/commons',
        want: ['write transmission', 'live comms', 'crews', 'community expeditions', 'new crew', 'community board prizes left today'],
        left: /(Tulis Transmisi|Comms Langsung|Buat Kru|Tulis pesan ke semesta|Belum ada transmisi|Mulai percakapan pertama|Belum ada kru|Belum ada ekspedisi|Mainkan ekspedisi|Kirim pesan)/i,
        modal: {
          open: `(() => { const b = [...document.querySelectorAll('button')].find((x) => /new crew/i.test(x.innerText || '')); if (!b) return false; b.click(); return true; })()`,
          want: ['crew name', 'motto', 'found crew'],
          left: /(Nama kru|Motto kru|Dirikan Kru|Belum ada kru)/i,
        },
        // The channel strip filters the board below it, so it is a real tablist:
        // a labelled container, one selected tab reporting aria-selected, the
        // panel naming the tab that opened it, and a roving tabindex.
        probe: {
          note: 'channels',
          fail: 'the Commons channel strip is not a labelled tablist',
          expr: `(() => {
            const tl = document.querySelector('#view [role="tablist"]');
            const tabs = tl ? [...tl.querySelectorAll('[role="tab"]')] : [];
            const sel = tabs.filter((b) => b.getAttribute('aria-selected') === 'true');
            const panel = document.querySelector('#view [role="tabpanel"]');
            const roving = tabs.every((b) => b.tabIndex === (b.getAttribute('aria-selected') === 'true' ? 0 : -1));
            return {
              ok: !!tl && tabs.length > 1 && sel.length === 1 && !!panel && roving
                && (tl.getAttribute('aria-label') || '').length > 0
                && sel[0].getAttribute('aria-controls') === panel.id
                && panel.getAttribute('aria-labelledby') === sel[0].id,
              tabs: tabs.length, selected: sel.length, roving, label: tl ? tl.getAttribute('aria-label') : '',
              controls: sel[0] ? sel[0].getAttribute('aria-controls') : '',
              panel: panel ? panel.id : '',
              labelledby: panel ? panel.getAttribute('aria-labelledby') : '',
            };
          })()`,
        },
      },
    ];
    for (const check of pageChecks) {
      const problems = [];
      const notes = [];
      try {
        await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
        const loaded = waitLoad();
        await cdp.send('Page.navigate', { url: base + check.url });
        await loaded;
        let text = '';
        const end = Date.now() + 8000;
        while (Date.now() < end) {
          text = await evaluate(cdp, `document.querySelector('#view')?.innerText || ''`);
          if (text.length > 120 && check.want.every((w) => text.toLowerCase().includes(w))) break;
          await sleep(120);
        }
        if (!text) {
          problems.push('the ' + check.route + ' page rendered no text');
        } else {
          const left = text.match(check.left);
          if (left) problems.push('the English ' + check.route + ' still shows Indonesian text: ' + JSON.stringify(left[0]));
          const low = text.toLowerCase();
          for (const w of check.want) {
            if (!low.includes(w)) problems.push('the English ' + check.route + ' is missing ' + JSON.stringify(w));
          }
          notes.push(check.route + ' ' + text.length + ' chars');
        }
        if (check.probe) {
          const probed = await evaluate(cdp, check.probe.expr);
          if (!probed || !probed.ok) problems.push(check.probe.fail + ': ' + JSON.stringify(probed));
          else notes.push(check.probe.note + ' ' + probed.tabs + ' · selected ' + probed.selected + ' · ' + probed.label);
        }
        if (check.modal) {
          const opened = await evaluate(cdp, check.modal.open);
          if (!opened) {
            problems.push('the ' + check.route + ' page has no button to open its modal');
          } else {
            let modalText = '';
            const modalEnd = Date.now() + 5000;
            while (Date.now() < modalEnd) {
              modalText = await evaluate(cdp, `document.querySelector('#modal-root .modal[role="dialog"]')?.innerText || ''`);
              if (modalText.length > 20) break;
              await sleep(120);
            }
            if (!modalText) {
              problems.push('the ' + check.route + ' modal did not open');
            } else {
              const modalLeft = modalText.match(check.modal.left);
              if (modalLeft) problems.push('the English ' + check.route + ' modal still shows Indonesian text: ' + JSON.stringify(modalLeft[0]));
              const mlow = modalText.toLowerCase();
              for (const w of check.modal.want) {
                if (!mlow.includes(w)) problems.push('the English ' + check.route + ' modal is missing ' + JSON.stringify(w));
              }
              notes.push('modal ' + modalText.length + ' chars');
            }
            await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('#modal-root button')].find((x) => /cancel/i.test(x.innerText || '')); if (b) b.click(); })()`);
          }
        }
        await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
      } catch (err) {
        problems.push(check.name + ' failed: ' + (err?.message || String(err)).slice(0, 200));
      }
      results.push({ route: check.name, heading: notes.join(' · ') || check.route + ' follows the language toggle', ok: problems.length === 0, problems });
      if (problems.length) failures.push(check.name + ': ' + problems.join(', '));
    }
  }

  // The app shell follows the language toggle end to end: the static index.html
  // chrome (rail, topbar tooltips, footer, auth gate) plus the modal chrome that
  // lives in main.js and settings-ui.js (settings, keyboard shortcuts,
  // notifications, command palette, toasts) used to stay Indonesian in English
  // mode even after every page was translated.
  if (runRoomFlow && routes.includes('observatory')) {
    const shellProblems = [];
    const shellNotes = [];
    const openModalText = async () => {
      const end = Date.now() + 5000;
      while (Date.now() < end) {
        const txt = await evaluate(cdp, `document.querySelector('#modal-root .modal[role="dialog"]')?.innerText || ''`);
        if (txt.length > 20) return txt;
        await sleep(120);
      }
      return '';
    };
    const closeModal = async () => {
      await evaluate(cdp, `(() => { const b = document.querySelector('#modal-root .modal-close'); if (b) b.click(); })()`);
      await sleep(120);
    };
    const waitFor = async (expr, timeoutMs = 5000) => {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (await evaluate(cdp, expr)) return true;
        await sleep(120);
      }
      return false;
    };
    try {
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'en')`);
      const loadedShell = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=shell#/observatory' });
      await loadedShell;
      await waitFor(`!!document.querySelector('#shell:not(.hidden) .rail-nav')`, 9000);
      const shell = await evaluate(cdp, `(() => {
        const nav = [...document.querySelectorAll('#rail-nav a span[data-i18n]')].map((s) => s.textContent.trim());
        return {
          nav,
          heading: (document.getElementById('tb-heading')?.textContent || '').trim(),
          cmd: (document.querySelector('#cmd-open span')?.textContent || '').trim(),
          cmdTitle: document.getElementById('cmd-open')?.getAttribute('title') || '',
          settingsTitle: document.getElementById('settings-btn')?.getAttribute('title') || '',
          notifTitle: document.getElementById('notif-btn')?.getAttribute('title') || '',
          seasonLabel: (document.querySelector('.rs-label')?.textContent || '').trim(),
          footer: (document.querySelector('.footer span')?.textContent || '').trim(),
          docTitle: document.title,
        };
      })()`);
      if (!shell.nav.includes('Observatory') || !shell.nav.includes('Play Lab') || !shell.nav.includes('Dimensional Ladder') || !shell.nav.includes('Feedback')) {
        shellProblems.push('the English sidebar labels are wrong: ' + JSON.stringify(shell.nav));
      }
      if (shell.nav.some((x) => /Observatorium|Ruang Main|Tangga Dimensi|Masukan/.test(x))) {
        shellProblems.push('the English sidebar still shows Indonesian: ' + JSON.stringify(shell.nav));
      }
      if (!/Universe/i.test(shell.heading)) shellProblems.push('the English topbar heading is ' + JSON.stringify(shell.heading));
      if (!/Search anything/i.test(shell.cmd)) shellProblems.push('the English command button is ' + JSON.stringify(shell.cmd));
      if (!/Notifications/.test(shell.notifTitle)) shellProblems.push('the notification tooltip is ' + JSON.stringify(shell.notifTitle));
      if (!/Settings/.test(shell.settingsTitle)) shellProblems.push('the settings tooltip is ' + JSON.stringify(shell.settingsTitle));
      if (!/ACTIVE SEASON/i.test(shell.seasonLabel)) shellProblems.push('the season label is ' + JSON.stringify(shell.seasonLabel));
      if (!/living twisty universe/i.test(shell.footer)) shellProblems.push('the English footer is ' + JSON.stringify(shell.footer));
      if (!/RUBHYSANT v\d+\.\d+\.\d+ — a living twisty universe/i.test(shell.footer) || /v0\.4\.5/.test(shell.footer)) shellProblems.push('the English footer carries a stale version: ' + JSON.stringify(shell.footer));
      if (!/A Living Rubik Universe/i.test(shell.docTitle)) shellProblems.push('the document title is ' + JSON.stringify(shell.docTitle));
      shellNotes.push('chrome');

      // Live toggle without a reload: the static DOM must re-translate too.
      await evaluate(cdp, `document.getElementById('lang-btn').click()`);
      const toggledId = await waitFor(`(document.querySelector('#rail-nav a span[data-i18n]')?.textContent || '').trim() === 'Observatorium'`, 4000);
      await evaluate(cdp, `document.getElementById('lang-btn').click()`);
      const toggledEn = await waitFor(`(document.querySelector('#rail-nav a span[data-i18n]')?.textContent || '').trim() === 'Observatory'`, 4000);
      if (!toggledId || !toggledEn) shellProblems.push('the sidebar did not follow a live language toggle (id=' + toggledId + ', en=' + toggledEn + ')');

      // Settings modal
      await evaluate(cdp, `document.getElementById('settings-btn').click()`);
      let text = await openModalText();
      if (!text) shellProblems.push('the settings modal did not open');
      else {
        const left = text.match(/(Pengaturan Pengalaman|Fisika & Gerak|Visual & Dimensi|Durasi animasi gerakan|Kurva gerak|Kurangi gerakan|Reset ke Bawaan|Perubahan langsung|Kontrol|Suara & Aksesibilitas)/i);
        if (left) shellProblems.push('the English settings modal still shows Indonesian text: ' + JSON.stringify(left[0]));
        for (const w of ['experience settings', 'physics & motion', 'visuals & dimensions', 'controls', 'audio & accessibility', 'move animation duration', 'reset to defaults']) {
          if (!text.toLowerCase().includes(w)) shellProblems.push('the English settings modal is missing ' + JSON.stringify(w));
        }
        const switches = await evaluate(cdp, `[...document.querySelectorAll('#modal-root [role="switch"]')].map((s) => s.getAttribute('aria-checked'))`);
        if (!switches.length) shellProblems.push('the settings modal has no role=switch toggle with aria-checked');
        if (switches.some((v) => v !== 'true' && v !== 'false')) shellProblems.push('a settings switch has a non-boolean aria-checked: ' + JSON.stringify(switches));
        // Sliders expose the formatted value a player sees, not only the raw
        // number, and their readout is linked to the control by id.
        const sliders = await evaluate(cdp, `(() => {
          const ins = [...document.querySelectorAll('#modal-root input[type="range"]')];
          return {
            n: ins.length,
            named: ins.filter((i) => (i.getAttribute('aria-label') || '').trim().length > 0).length,
            valued: ins.filter((i) => (i.getAttribute('aria-valuetext') || '').trim().length > 0).length,
            linked: ins.filter((i) => {
              if (!i.id) return false;
              const out = [...document.querySelectorAll('#modal-root output')].find((o) => o.getAttribute('for') === i.id);
              return !!out && (out.textContent || '') === (i.getAttribute('aria-valuetext') || '');
            }).length,
          };
        })()`);
        if (!sliders.n) shellProblems.push('the settings modal has no range sliders');
        else if (sliders.named !== sliders.n || sliders.valued !== sliders.n || sliders.linked !== sliders.n) shellProblems.push('settings sliders lack accessible names, formatted values or linked readouts: ' + JSON.stringify(sliders));
        else shellNotes.push('sliders ' + sliders.linked + '/' + sliders.n);
        const tabSem = await evaluate(cdp, `(() => { const tl = document.querySelector('#modal-root [role="tablist"]'); const tab = document.querySelector('#modal-root [role="tab"][aria-selected="true"]'); const panel = document.querySelector('#modal-root [role="tabpanel"]'); if (!tl || !tab || !panel) return 'missing'; return (tl.getAttribute('aria-label') || '') + '|' + (tab.getAttribute('aria-controls') === panel.id) + '|' + (panel.getAttribute('aria-labelledby') === tab.id) + '|' + tab.tabIndex; })()`);
        if (!/^.+\|true\|true\|0$/.test(tabSem)) shellProblems.push('settings tabs lack tablist/tabpanel wiring: ' + tabSem);
        // Arrow keys are the shared wireTablist() wiring now, so the modal tabs
        // must follow an arrow key and keep the focus on the tab they moved to.
        const tabArrow = await evaluate(cdp, `(() => { const tl = document.querySelector('#modal-root [role="tablist"]'); const on = tl?.querySelector('[role="tab"][aria-selected="true"]'); if (!on) return 'missing||'; on.focus(); on.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); const now = document.querySelector('#modal-root [role="tablist"] [role="tab"][aria-selected="true"]'); return (on.id || '') + '|' + (now?.id || '') + '|' + (document.activeElement === now); })()`);
        const [tabBefore, tabAfter, tabFocus] = tabArrow.split('|');
        if (!tabBefore || !tabAfter || tabBefore === tabAfter || tabFocus !== 'true') shellProblems.push('the settings tabs did not follow an arrow key: ' + tabArrow);
        else shellNotes.push('settings arrow ' + tabBefore + '>' + tabAfter);
        shellNotes.push('settings ' + text.length + ' chars · switches ' + switches.length + ' · tabs ' + tabSem);
      }
      const focusRing = await evaluate(cdp, `(() => { for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) { if (r.selectorText && /:focus-visible/.test(r.selectorText) && /button/.test(r.selectorText) && /outline/.test(r.cssText || '')) return (r.cssText || '').slice(0, 80); } } catch {} } return ''; })()`);
      if (!focusRing) shellProblems.push('no button :focus-visible outline rule is shipped in the stylesheet');
      else shellNotes.push('focus ring ' + focusRing);
      const trapped = await evaluate(cdp, `(() => { const m = document.querySelector('#modal-root .modal'); if (!m) return 'no modal'; const f = [...m.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null); if (f.length < 2) return 'few ' + f.length; f[f.length - 1].focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); return document.activeElement === f[0] ? 'wrapped ' + f.length : 'stuck ' + (document.activeElement?.className || ''); })()`);
      if (!/^wrapped/.test(trapped)) shellProblems.push('the modal does not trap Tab focus: ' + trapped);
      else shellNotes.push('focus trap ' + trapped);
      await closeModal();

      // Keyboard shortcuts modal (opened with ? like a player would)
      await evaluate(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))`);
      text = await openModalText();
      if (!text) shellProblems.push('the shortcuts modal did not open');
      else {
        const left = text.match(/(Pintasan Keyboard|Gerakan wajah|Navigasi & kamera|Aksi cepat|Putar wajah searah|Batalkan langkah|Kocok ulang)/i);
        if (left) shellProblems.push('the English shortcuts modal still shows Indonesian text: ' + JSON.stringify(left[0]));
        for (const w of ['keyboard shortcuts', 'face moves', 'navigation & camera', 'quick actions', 'turn a face clockwise', 'undo the last move']) {
          if (!text.toLowerCase().includes(w)) shellProblems.push('the English shortcuts modal is missing ' + JSON.stringify(w));
        }
        shellNotes.push('shortcuts ' + text.length + ' chars');
      }
      await closeModal();

      // Notifications modal chrome
      await evaluate(cdp, `document.getElementById('notif-btn').click()`);
      text = await openModalText();
      if (!text) shellProblems.push('the notifications modal did not open');
      else {
        if (/\bNotifikasi\b/.test(text)) shellProblems.push('the English notifications modal title still reads Notifikasi');
        if (!text.toLowerCase().includes('notifications')) shellProblems.push('the English notifications modal is missing "Notifications"');
        shellNotes.push('notif ' + text.length + ' chars');
      }
      await closeModal();

      // Command palette
      await evaluate(cdp, `document.getElementById('cmd-open').click()`);
      const paletteReady = await waitFor(`!!document.querySelector('.palette-box')`, 4000);
      if (!paletteReady) shellProblems.push('the command palette did not open');
      else {
        const palette = await evaluate(cdp, `(() => ({
          text: document.querySelector('.palette-box')?.innerText || '',
          ph: document.querySelector('.palette-box input')?.getAttribute('placeholder') || '',
          aria: document.querySelector('.palette-box input')?.getAttribute('aria-label') || '',
        }))()`);
        const left = palette.text.match(/(Kirim Masukan ke Pemilik|Pengaturan Pengalaman|Pintasan Keyboard|Ganti bahasa|Keluar dari akun|Nyalakan suara|Matikan suara|Buka Repositori GitHub|\bHalaman\b|\bAksi\b)/i);
        if (left) shellProblems.push('the English command palette still shows Indonesian text: ' + JSON.stringify(left[0]));
        if (!palette.text.toLowerCase().includes('page')) shellProblems.push('the English command palette is missing "page"');
        if (!/search a page, puzzle, or action/i.test(palette.ph)) shellProblems.push('the palette placeholder is ' + JSON.stringify(palette.ph));
        if (!/search commands/i.test(palette.aria)) shellProblems.push('the palette aria label is ' + JSON.stringify(palette.aria));
        // The palette renders the first 40 matches (routes + puzzles), so the
        // action rows are reached by typing a query like a player does.
        const queries = [
          ['feedback', ['send feedback to owner', 'page', 'action']],
          ['settings', ['experience settings']],
          ['keyboard', ['keyboard shortcuts']],
          ['language', ['toggle language']],
          ['sign out', ['sign out of the account']],
        ];
        for (const [q, wants] of queries) {
          const listText = await evaluate(cdp, `(() => {
            const inp = document.querySelector('.palette-box input');
            inp.value = ${JSON.stringify(q)};
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            return document.querySelector('.palette-list')?.innerText || '';
          })()`);
          const qLeft = listText.match(/(Kirim Masukan ke Pemilik|Pengaturan Pengalaman|Pintasan Keyboard|Ganti bahasa|Keluar dari akun|\bHalaman\b|\bAksi\b)/i);
          if (qLeft) shellProblems.push('the English command palette (' + q + ') still shows Indonesian text: ' + JSON.stringify(qLeft[0]));
          for (const w of wants) {
            if (!listText.toLowerCase().includes(w)) shellProblems.push('the English command palette (' + q + ') is missing ' + JSON.stringify(w));
          }
        }
        shellNotes.push('palette ' + palette.text.length + ' chars');
        await evaluate(cdp, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
        await sleep(120);
      }

      // Auth gate in English (drop the token, reload, then restore it)
      const keepToken = await evaluate(cdp, `localStorage.getItem('rubhysant_token')`);
      await evaluate(cdp, `localStorage.removeItem('rubhysant_token')`);
      const loadedAuth = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=shell-auth' });
      await loadedAuth;
      await waitFor(`!!document.querySelector('#auth-gate:not(.hidden)')`, 9000);
      const auth = await evaluate(cdp, `(() => ({
        text: document.getElementById('auth-gate')?.innerText || '',
        aria: document.getElementById('auth-gate')?.getAttribute('aria-label') || '',
        userPh: document.getElementById('auth-username')?.getAttribute('placeholder') || '',
        passPh: document.getElementById('auth-password')?.getAttribute('placeholder') || '',
        guestPh: document.getElementById('auth-guest-name')?.getAttribute('placeholder') || '',
        note: document.getElementById('auth-note')?.textContent || '',
      }))()`);
      const authLeft = auth.text.match(/(Setiap kubus|Setiap dimensi|Masuki semesta|10 Dimensi Nyata|Semesta Hidup|Karya & Komunitas|Kirim masukan|sedang berputar|Gerbang masuk|Masuk ke Semesta|Daftar|Tamu)/i);
      if (authLeft) shellProblems.push('the English auth gate still shows Indonesian text: ' + JSON.stringify(authLeft[0]));
      for (const w of ['every cube is a world', 'every dimension is a destination', '10 real dimensions', 'a living universe', 'works & community', 'enter the universe']) {
        if (!auth.text.toLowerCase().includes(w)) shellProblems.push('the English auth gate is missing ' + JSON.stringify(w));
      }
      if (!/sign-in gate/i.test(auth.aria)) shellProblems.push('the auth gate aria label is ' + JSON.stringify(auth.aria));
      if (!/e\.g\. explorer_01/i.test(auth.userPh)) shellProblems.push('the username placeholder is ' + JSON.stringify(auth.userPh));
      if (!/at least 4 characters/i.test(auth.passPh)) shellProblems.push('the password placeholder is ' + JSON.stringify(auth.passPh));
      if (!/leave blank for a random name/i.test(auth.guestPh)) shellProblems.push('the guest placeholder is ' + JSON.stringify(auth.guestPh));
      if (!/stored on this universe server/i.test(auth.note)) shellProblems.push('the auth note is ' + JSON.stringify(auth.note));
      // Register tab reveals the display-name field and swaps the note.
      await evaluate(cdp, `[...document.querySelectorAll('.auth-tab')].find((b) => b.dataset.authTab === 'register').click()`);
      const reg = await evaluate(cdp, `(() => ({
        label: document.querySelector('label[for="auth-display"]')?.textContent.trim() || '',
        ph: document.getElementById('auth-display')?.getAttribute('placeholder') || '',
        note: document.getElementById('auth-note')?.textContent || '',
        submit: document.querySelector('#auth-submit span')?.textContent || '',
      }))()`);
      if (reg.label !== 'Display name') shellProblems.push('the register display-name label is ' + JSON.stringify(reg.label));
      if (!/the name the universe sees/i.test(reg.ph)) shellProblems.push('the display-name placeholder is ' + JSON.stringify(reg.ph));
      if (!/150 prism credits/i.test(reg.note)) shellProblems.push('the register note is ' + JSON.stringify(reg.note));
      if (!/create explorer account/i.test(reg.submit)) shellProblems.push('the register submit label is ' + JSON.stringify(reg.submit));
      // The sign-in gate is a real ARIA tablist: one selected tab, it is the only one
      // in the tab order, and the panel below names the tab it belongs to (the
      // register tab is selected right now).
      const authWiring = await evaluate(cdp, `(() => {
        const tl = document.querySelector('.auth-tabs');
        const tabs = [...document.querySelectorAll('.auth-tab')];
        const sel = tabs.filter((b) => b.getAttribute('aria-selected') === 'true');
        const p = document.getElementById('auth-panel');
        const t = sel[0];
        if (!tl || tabs.length < 3 || !t || !p) return 'missing';
        return sel.length + '|' + t.tabIndex + '|' + tabs.filter((b) => b.tabIndex === -1).length + '|' + (t.getAttribute('aria-controls') === p.id) + '|' + (p.getAttribute('aria-labelledby') === t.id) + '|' + (tl.getAttribute('role') === 'tablist') + '|' + (p.getAttribute('role') === 'tabpanel');
      })()`);
      if (authWiring !== '1|0|2|true|true|true|true') shellProblems.push('the auth tablist/tabpanel wiring is ' + authWiring);
      shellNotes.push('auth ' + auth.text.length + ' chars');
      // restore the session and the default language for any later check
      await evaluate(cdp, `localStorage.setItem('rubhysant_token', ${JSON.stringify(keepToken)}); localStorage.setItem('rubhysant_lang', 'id');`);
    } catch (err) {
      shellProblems.push('shell language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'shell-lang', heading: shellNotes.join(' · ') || 'Shell follows the language toggle', ok: shellProblems.length === 0, problems: shellProblems });
    if (shellProblems.length) failures.push('shell-lang: ' + shellProblems.join(', '));
  }

  // Server notifications follow the language toggle too. The server stores both
  // the Indonesian sentence it always carried and the key + vars the client
  // renders instead (`notif.*`), so one stored row must read English when the
  // app is in English and Indonesian when it is switched back.
  if (runRoomFlow && routes.includes('observatory')) {
    const notifProblems = [];
    const notifNotes = [];
    try {
      const guestRes = await fetch(base + '/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!guestRes.ok) throw new Error('guest register HTTP ' + guestRes.status);
      const guestToken = (await guestRes.json()).token;
      const keepToken = await evaluate(cdp, `localStorage.getItem('rubhysant_token')`);
      await evaluate(cdp, `localStorage.setItem('rubhysant_token', ${JSON.stringify(guestToken)}); localStorage.setItem('rubhysant_lang', 'en')`);
      // Each read loads a distinct URL: navigating to the identical URL with a
      // fragment does not fire a load event, so the page would keep the previous
      // language in memory.
      const readNotifs = async (tag) => {
        const loadedNotif = waitLoad();
        await cdp.send('Page.navigate', { url: base + '/?smoke=notif-' + tag + '#/observatory' });
        await loadedNotif;
        const ready = `!!document.querySelector('#shell:not(.hidden) #notif-btn')`;
        for (let i = 0; i < 70; i++) {
          if (await evaluate(cdp, ready)) break;
          await sleep(120);
        }
        await evaluate(cdp, `document.getElementById('notif-btn').click()`);
        let txt = '';
        for (let i = 0; i < 40; i++) {
          txt = await evaluate(cdp, `document.querySelector('#modal-root .modal[role="dialog"]')?.innerText || ''`);
          if (txt.length > 40) break;
          await sleep(120);
        }
        await evaluate(cdp, `(() => { const b = document.querySelector('#modal-root .modal-close'); if (b) b.click(); })()`);
        await sleep(120);
        return txt;
      };
      const enText = await readNotifs('en');
      if (!enText) {
        notifProblems.push('the notifications modal rendered no text');
      } else {
        const enLeft = enText.match(/(Selamat datang|Kamu mendapat|Kredit Prisma|Belum ada notifikasi|Pencapaian:)/i);
        if (enLeft) notifProblems.push('an English notification still shows Indonesian text: ' + JSON.stringify(enLeft[0]));
        if (!/welcome, guest/i.test(enText)) notifProblems.push('the English welcome notification is missing (got ' + JSON.stringify(enText.slice(0, 120)) + ')');
        if (!/you received 150 prism credits/i.test(enText)) notifProblems.push('the English notification body is missing (got ' + JSON.stringify(enText.slice(0, 120)) + ')');
        notifNotes.push('en ' + enText.length + ' chars');
      }
      // The same stored rows read Indonesian once the language is switched back.
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', 'id')`);
      const idText = await readNotifs('id');
      if (!/Selamat datang, Tamu/i.test(idText)) notifProblems.push('the Indonesian welcome notification is missing (got ' + JSON.stringify(idText.slice(0, 120)) + ')');
      if (!/Kamu mendapat 150 Kredit Prisma/i.test(idText)) notifProblems.push('the Indonesian notification body is missing');
      notifNotes.push('id ' + idText.length + ' chars');
      await evaluate(cdp, `localStorage.setItem('rubhysant_token', ${JSON.stringify(keepToken)})`);
    } catch (err) {
      notifProblems.push('notification language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'notif-lang', heading: notifNotes.join(' · ') || 'Notifications follow the language toggle', ok: notifProblems.length === 0, problems: notifProblems });
    if (notifProblems.length) failures.push('notif-lang: ' + notifProblems.join(', '));
  }

  // The live activity feed is written server-side too: every row the server
  // broadcasts or returns in GET /api/universe now carries a `key` + `vars`
  // next to its Indonesian sentence, so the same row must read English in
  // English mode and Indonesian when the language is switched back.
  if (runRoomFlow && routes.includes('observatory')) {
    const actProblems = [];
    const actNotes = [];
    const readFeed = async (tag, lang) => {
      await settleBoot();
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', ${JSON.stringify(lang)})`);
      const loadedAct = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=act-' + tag + '#/observatory' });
      await loadedAct;
      await settleBoot('?smoke=act-' + tag);
      let txt = '';
      for (let i = 0; i < 80; i++) {
        txt = await evaluate(cdp, `document.querySelector('.activity-list')?.innerText || ''`);
        if (txt.trim().length > 12) break;
        await sleep(120);
      }
      return txt.trim();
    };
    try {
      const enText = await readFeed('en', 'en');
      if (!enText) {
        actProblems.push('the activity feed rendered no rows');
      } else {
        const left = enText.match(/(menaklukkan|menyelesaikan|membuka event komunitas|menerbitkan|detik)/i);
        if (left) actProblems.push('an English activity row still shows Indonesian text: ' + JSON.stringify(left[0]));
        if (!/(conquered|finished|opened the community event|published)/i.test(enText)) {
          actProblems.push('the English activity wording is missing (got ' + JSON.stringify(enText.slice(0, 120)) + ')');
        }
        actNotes.push('en ' + enText.length + ' chars');
      }
      const idText = await readFeed('id', 'id');
      if (!/(menaklukkan|menyelesaikan|membuka|menerbitkan)/.test(idText)) {
        actProblems.push('the Indonesian activity wording is missing (got ' + JSON.stringify(idText.slice(0, 120)) + ')');
      }
      actNotes.push('id ' + idText.length + ' chars');
    } catch (err) {
      actProblems.push('activity language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'act-lang', heading: actNotes.join(' · ') || 'Activity feed follows the language toggle', ok: actProblems.length === 0, problems: actProblems });
    if (actProblems.length) failures.push('act-lang: ' + actProblems.join(', '));
  }

  // Server-written API errors were the last text a player read in Indonesian:
  // the client toast printed the raw `error` sentence. The server now sends an
  // `err.*` key beside it (`error_key`) and api.js renders that key through
  // errorText(), so the same 401 reads English in English mode and Indonesian
  // again after switching back.
  if (runRoomFlow) {
    const errProblems = [];
    const errNotes = [];
    const readErr = async (tag, lang) => {
      await settleBoot();
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', ${JSON.stringify(lang)})`);
      const loadedErr = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=err-' + tag + '#/' });
      await loadedErr;
      // Never probe the previous document: wait for this URL's boot to settle.
      await settleBoot('?smoke=err-' + tag);
      let msg = '';
      for (let i = 0; i < 40; i++) {
        msg = await evaluate(cdp, `(async () => {
          const { api } = await import('/js/api.js');
          try { await api.post('/auth/login', { username: 'smoke_no_such_explorer', password: 'wrong-password' }); return 'no error'; }
          catch (e) { return e.message; }
        })()`);
        if (msg && msg !== 'Failed to fetch module' && msg !== 'no error') break;
        await sleep(150);
      }
      return msg || '';
    };
    try {
      const enErr = await readErr('en', 'en');
      if (!/wrong username or password/i.test(enErr)) {
        errProblems.push('the English API error is not translated (got ' + JSON.stringify(enErr.slice(0, 120)) + ')');
      }
      if (/salah/i.test(enErr)) errProblems.push('an English API error still shows the Indonesian sentence');
      errNotes.push('en ' + JSON.stringify(enErr.slice(0, 44)));
      const idErr = await readErr('id', 'id');
      if (!/kata sandi salah/i.test(idErr)) {
        errProblems.push('the Indonesian API error is missing (got ' + JSON.stringify(idErr.slice(0, 120)) + ')');
      }
      errNotes.push('id ' + JSON.stringify(idErr.slice(0, 44)));
    } catch (err) {
      errProblems.push('API error language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    // The probe is a deliberate 401, which the browser logs as a failed request:
    // that one console line is the only page error this step is allowed to make.
    for (let i = pageErrors.length - 1; i >= 0; i--) {
      if (/401 \(Unauthorized\)/.test(pageErrors[i]) && /\/api\/auth\/login/.test(pageErrors[i])) pageErrors.splice(i, 1);
    }
    results.push({ route: 'err-lang', heading: errNotes.join(' · ') || 'API errors follow the language toggle', ok: errProblems.length === 0, problems: errProblems });
    if (errProblems.length) failures.push('err-lang: ' + errProblems.join(', '));
  }

  // The Archivists' archived chat lines were the last server-written sentences
  // a player read in Indonesian: the five seeded lines are stored as bare
  // sentences. The server now sends a `chat.seed.*` key beside the sentence and
  // commons.js renders that key through chatText(), so the same line reads
  // English in English mode and Indonesian again after switching back.
  if (runRoomFlow && routes.includes('commons')) {
    const chatProblems = [];
    const chatNotes = [];
    const readChat = async (tag, lang) => {
      await settleBoot();
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', ${JSON.stringify(lang)})`);
      const loadedChat = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=chat-' + tag + '#/commons' });
      await loadedChat;
      await settleBoot('?smoke=chat-' + tag);
      let txt = '';
      for (let i = 0; i < 90; i++) {
        txt = await evaluate(cdp, `[...document.querySelectorAll('.chat-msg p')].map((p) => p.innerText).join(' | ')`);
        if (txt.trim().length > 40) break;
        await sleep(120);
      }
      return txt.trim();
    };
    try {
      const enChat = await readChat('en', 'en');
      if (!enChat) {
        chatProblems.push('the Commons chat rendered no archived lines');
      } else {
        const left = enChat.match(/(Selamat pagi|pemanasan|baru saja terbit|Tips hari ini|tinggal dua hari|bersinar terang)/i);
        if (left) chatProblems.push('an English archived chat line still shows Indonesian text: ' + JSON.stringify(left[0]));
        if (!/Good morning, universe/.test(enChat)) {
          chatProblems.push('the English archived chat line is missing (got ' + JSON.stringify(enChat.slice(0, 120)) + ')');
        }
        chatNotes.push('en ' + enChat.length + ' chars');
      }
      const idChat = await readChat('id', 'id');
      if (!/Selamat pagi, semesta/.test(idChat)) {
        chatProblems.push('the Indonesian archived chat line is missing (got ' + JSON.stringify(idChat.slice(0, 120)) + ')');
      }
      chatNotes.push('id ' + idChat.length + ' chars');
    } catch (err) {
      chatProblems.push('chat language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'chat-lang', heading: chatNotes.join(' · ') || 'Archived chat follows the language toggle', ok: chatProblems.length === 0, problems: chatProblems });
    if (chatProblems.length) failures.push('chat-lang: ' + chatProblems.join(', '));
  }

  // The Archivists' role titles were the last server-written strings a player
  // read in Indonesian: `Penjaga Fajar`, `Kurir Prisma`, `Penenun Mosaik` were
  // stored on the simulated users as bare sentences. The server now sends a
  // `bot.title.*` key beside the title and the pages render it through
  // titleText(), so the XP ranking prints English titles in English mode and
  // Indonesian again after switching back.
  if (runRoomFlow && routes.includes('arena')) {
    const titleProblems = [];
    const titleNotes = [];
    const ID_TITLES = /(Penjaga Sumbu-X|Arsitek Tesseract|Kurir Prisma|Kartografer Dimensi|Penjahit Simpul Klein|Ilusionis Torus|Juru Tulis Commons|Penjaga Fajar|Angin Irisan|Filsuf Dekeract|Penenun Mosaik|Perampok Bazaar)/i;
    const readTitles = async (tag, lang) => {
      await settleBoot();
      await evaluate(cdp, `localStorage.setItem('rubhysant_lang', ${JSON.stringify(lang)})`);
      const loadedTitles = waitLoad();
      await cdp.send('Page.navigate', { url: base + '/?smoke=title-' + tag + '#/arena' });
      await loadedTitles;
      await settleBoot('?smoke=title-' + tag);
      for (let i = 0; i < 60; i++) {
        const clicked = await evaluate(cdp, `(() => { const b = [...document.querySelectorAll('[role=tab]')].find((x) => /^(XP Ranking|Peringkat XP)$/i.test(x.textContent.trim())); if (!b) return false; b.click(); return true; })()`);
        if (clicked) break;
        await sleep(120);
      }

      // Wait for the XP board itself: its third column is the role title, while
      // the daily/weekly board prints the puzzle name there.
      let txt = '';
      for (let i = 0; i < 90; i++) {
        const head = await evaluate(cdp, `document.querySelector('table thead')?.innerText || ''`);
        txt = await evaluate(cdp, `[...document.querySelectorAll('tbody tr')].map((tr) => (tr.children[2]?.innerText || '').trim()).join(' | ')`);
        if (/(Gelar|Title)/.test(head) && txt.replace(/[|\s-]/g, '').length > 10) break;
        await sleep(120);
      }
      return txt.trim();
    };
    try {
      const enTitles = await readTitles('en', 'en');
      if (!enTitles) {
        titleProblems.push('the XP ranking rendered no titles');
      } else {
        const left = enTitles.match(ID_TITLES);
        if (left) titleProblems.push('an English Archivist title still shows Indonesian text: ' + JSON.stringify(left[0]));
        if (!/Keeper of the X-Axis|Tesseract Architect|Dawn Keeper|Mosaic Weaver/.test(enTitles)) {
          titleProblems.push('the English Archivist titles are missing (got ' + JSON.stringify(enTitles.slice(0, 120)) + ')');
        }
        titleNotes.push('en ' + enTitles.length + ' chars');
      }
      const idTitles = await readTitles('id', 'id');
      if (!/Penjaga Fajar|Penjaga Sumbu-X|Penenun Mosaik/.test(idTitles)) {
        titleProblems.push('the Indonesian Archivist titles are missing (got ' + JSON.stringify(idTitles.slice(0, 120)) + ')');
      }
      titleNotes.push('id ' + idTitles.length + ' chars');
    } catch (err) {
      titleProblems.push('title language check failed: ' + (err?.message || String(err)).slice(0, 200));
    }
    results.push({ route: 'title-lang', heading: titleNotes.join(' · ') || 'Archivist titles follow the language toggle', ok: titleProblems.length === 0, problems: titleProblems });
    if (titleProblems.length) failures.push('title-lang: ' + titleProblems.join(', '));
  }

  if (pageErrors.length) failures.push('page errors: ' + pageErrors.join(' | '));
  for (const r of results) console.log((r.ok ? 'ok   ' : 'FAIL ') + r.route.padEnd(12) + r.heading + (r.problems.length ? ' — ' + r.problems.join(', ') : ''));
  if (pageErrors.length) for (const e of pageErrors) console.log('page error: ' + e);
  cleanup();
  if (failures.length) {
    console.error('smoke-ui: ' + failures.length + ' failure(s)');
    process.exit(1);
  }
  console.log('smoke-ui: ' + routes.length + ' routes ok');
}

main().catch((e) => {
  console.error('smoke-ui error: ' + (e?.stack || e));
  process.exit(1);
});
