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
const routes = (arg('routes', 'observatory,play,ladder,arena,bazaar,commons,studio,codex,profile,feedback')).split(',').map((r) => r.trim()).filter(Boolean);
const ROUTE_MARKERS = {
  observatory: '.hero', play: 'canvas', ladder: '.ladder-hero', arena: '.tabs', bazaar: '.card',
  commons: '.card', studio: '.tabs', codex: '.codex-layout', profile: '.profile-grid', feedback: '.tabs',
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

  // Seed the token on the origin once, then load each route fresh.
  let loaded = waitLoad();
  await cdp.send('Page.navigate', { url: base + '/?smoke=boot' });
  await loaded;
  await evaluate(cdp, 'localStorage.setItem("rubhysant_token", ' + JSON.stringify(token) + ')');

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
      const marker = ROUTE_MARKERS[route];
      if (marker && !(await evaluate(cdp, '!!document.querySelector(' + JSON.stringify(marker) + ')'))) {
        problems.push('missing page marker ' + marker);
      }
      if (state.errors?.length) problems.push('auth error: ' + state.errors.join('; '));
    }
    results.push({ route, heading: state?.heading || '', ok: problems.length === 0, problems });
    if (problems.length) failures.push(route + ': ' + problems.join(', '));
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
