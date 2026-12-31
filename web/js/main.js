// RUBHYSANT — web client bootstrap: auth gate, app shell, router, realtime.

import { api, connectWS } from './api.js';
import { app, DEFAULT_PALETTE, equippedPayload } from './store.js';
import { t, L, getLang, setLang, toggleLang, onLang, notifText, setAppVersion } from './i18n.js';
import { h, icon, toast, openModal, fmtNum, timeAgo, setSigil, startCosmos, clear, esc } from './ui.js';
import { sound } from './audio.js';
import { NdimRenderer } from './renderer.js';
import { initWasm } from './wasm.js';
import { openSettingsModal, openShortcutsModal } from './settings-ui.js';
import { renderObservatory } from './pages/observatory.js';
import { renderPlay } from './pages/play.js';
import { renderLadder } from './pages/ladder.js';
import { renderArena } from './pages/arena.js';
import { renderBazaar } from './pages/bazaar.js';
import { renderCommons } from './pages/commons.js';
import { renderStudio } from './pages/studio.js';
import { renderCodex } from './pages/codex.js';
import { renderProfile } from './pages/profile.js';
import { renderFeedback, openFeedbackModal } from './pages/feedback.js';
import { renderManager } from './pages/manager.js';

const PAGES = {
  observatory: renderObservatory, play: renderPlay, ladder: renderLadder, arena: renderArena,
  bazaar: renderBazaar, commons: renderCommons, studio: renderStudio, codex: renderCodex, profile: renderProfile,
  feedback: renderFeedback, manager: renderManager,
};
const ROUTE_META = {
  observatory: ['tb.observatory', 'h.observatory', 'orbit'],
  play: ['tb.play', 'h.play', 'cube'],
  ladder: ['tb.ladder', 'h.ladder', 'stairs'],
  arena: ['tb.arena', 'h.arena', 'trophy'],
  bazaar: ['tb.bazaar', 'h.bazaar', 'bag'],
  commons: ['tb.commons', 'h.commons', 'chat'],
  studio: ['tb.studio', 'h.studio', 'wand'],
  codex: ['tb.codex', 'h.codex', 'book'],
  profile: ['tb.profile', 'h.profile', 'user'],
  feedback: ['tb.feedback', 'h.feedback', 'flag'],
  manager: ['tb.manager', 'h.manager', 'download'],
};

let authTab = 'login';
let authDemo = null;

// ── Auth demo (live tesseract behind the gate) ──────────────────────────
function startAuthDemo() {
  if (authDemo) return;
  const canvas = document.getElementById('auth-canvas');
  if (!canvas) return;
  let r;
  try { r = new NdimRenderer(canvas, { autoRotate: true }); } catch { return; }
  if (!r.ok) return;
  r.setPuzzle({ kind: { family: 'hypercube', dims: [3, 3, 3, 3] }, render_mode: 'quads' }, DEFAULT_PALETTE);
  r.camDist = 4.3;
  r.yaw = 0.62;
  r.pitch = 0.3;
  const tokens = ['R(YZ)', "U(XW)'", 'F(XY)', 'A(XY)', "L(YW)'", 'D(XZ)', 'K(YZ)', "B(XW)'", 'R(YW)', "U(ZW)'", 'F(XY)', 'A(ZW)'];
  let i = 0;
  const timer = setInterval(() => {
    if (!r.engine) return;
    const tok = tokens[(i * 7 + Math.floor(Math.random() * 3)) % tokens.length];
    i++;
    try {
      const mvs = r.engine.parseToken(tok);
      const mv = mvs[0];
      const prev = r.state;
      const next = r.engine.applyMove(prev, mv);
      r.animateMove(mv, prev, next, 520);
    } catch { /* ignore */ }
  }, 1700);
  authDemo = { r, timer };
}
function stopAuthDemo() {
  if (!authDemo) return;
  clearInterval(authDemo.timer);
  try { authDemo.r.destroy(); } catch { /* noop */ }
  authDemo = null;
}

function setAuthTab(tab) {
  authTab = tab;
  // The sign-in gate is a real ARIA tablist: the selected tab says so, it is the
  // only one in the tab order, and the panel below names the tab it belongs to.
  document.querySelectorAll('.auth-tab').forEach((b) => {
    const on = b.dataset.authTab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  });
  document.getElementById('auth-panel')?.setAttribute('aria-labelledby', 'auth-tab-' + tab);
  document.querySelectorAll('[data-auth-field]').forEach((el) => el.classList.toggle('hidden', !el.dataset.authField.split(' ').includes(tab)));
  const btn = document.getElementById('auth-submit');
  if (btn) btn.querySelector('span').textContent = t('auth.submit.' + tab);
  document.getElementById('auth-error')?.classList.add('hidden');
  const note = document.getElementById('auth-note');
  if (note) {
    note.textContent = t('auth.note.' + tab);
  }
}

async function onAuthSubmit(e) {
  e.preventDefault();
  const errEl = document.getElementById('auth-error');
  errEl.classList.add('hidden');
  const btn = document.getElementById('auth-submit');
  btn.disabled = true;
  const username = document.getElementById('auth-username').value.trim();
  const password = document.getElementById('auth-password').value;
  const display = document.getElementById('auth-display').value.trim();
  const guestName = document.getElementById('auth-guest-name').value.trim();
  try {
    let res;
    if (authTab === 'login') res = await api.post('/auth/login', { username, password });
    else if (authTab === 'register') res = await api.post('/auth/register', { username, password, display_name: display || undefined });
    else res = await api.post('/auth/guest', { display_name: guestName || undefined });
    api.setToken(res.token);
    app.user = res.user;
    sound.click();
    await afterAuth();
  } catch (err) {
    errEl.textContent = err.message || t('auth.failed');
    errEl.classList.remove('hidden');
    sound.error();
  } finally {
    btn.disabled = false;
  }
}

async function afterAuth() {
  await loadCore();
  enterApp();
}

async function loadCore() {
  const [catalog, universe, me] = await Promise.all([api.get('/catalog'), api.get('/universe'), api.get('/me')]);
  app.catalog = catalog;
  app.universe = universe;
  app.me = me;
  app.user = me.user;
  app.activity = universe.activity || [];
  app.online = { count: universe.stats.online, real: universe.stats.online_real, archivists: universe.stats.online_archivists, explorers: [] };
  app.serverTime = universe.server_time || Math.floor(Date.now() / 1000);
  applyTheme();
  updateChrome();
}

function enterApp() {
  stopAuthDemo();
  document.getElementById('auth-gate').classList.add('hidden');
  document.getElementById('shell').classList.remove('hidden');
  connectRealtime();
  const target = location.hash && location.hash.startsWith('#/') ? location.hash : '#/observatory';
  if (location.hash === target) renderRoute();
  else location.hash = target;
  updateChrome();
}

function showAuth() {
  document.getElementById('shell').classList.add('hidden');
  document.getElementById('auth-gate').classList.remove('hidden');
  setAuthTab(authTab);
  startAuthDemo();
  api.get('/universe').then((u) => {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('as-puzzles', u.stats.puzzles);
    set('as-assets', u.stats.assets);
    set('as-solves', fmtNum(u.stats.solves));
  }).catch(() => {});
}

function logout() {
  api.setToken(null);
  app.user = null;
  app.me = null;
  try { app.ws?.close(); } catch { /* noop */ }
  location.hash = '';
  location.reload();
}

app.refreshMe = async () => {
  try {
    const me = await api.get('/me');
    app.me = me;
    app.user = me.user;
    applyTheme();
    updateChrome();
    return me;
  } catch (e) {
    if (e.status === 401) logout();
    throw e;
  }
};

function applyTheme() {
  const sky = equippedPayload('skyline');
  const root = document.documentElement.style;
  if (sky) {
    const g = sky.gradient || ['#04060f', '#0a1226', '#101b3a'];
    root.setProperty('--sky-1', g[0]);
    root.setProperty('--sky-2', g[1] || g[0]);
    root.setProperty('--sky-3', g[2] || g[1] || g[0]);
    if (sky.accent) {
      root.setProperty('--accent', sky.accent);
      root.setProperty('--accent-2', (sky.nebula && sky.nebula[1]) || '#8b7bff');
    }
  }
  const skin = equippedPayload('skin');
  app.activeSkinColors = skin?.colors?.length ? skin.colors : null;
  const snd = equippedPayload('soundscape');
  if (snd) sound.setConfig(snd);
}
app.applyTheme = applyTheme;

function updateOnlinePill() {
  const el = document.getElementById('top-online-text');
  if (el) el.textContent = app.online.count + ' ' + t('common.online');
}

function updateChrome() {
  const u = app.user;
  if (!u) return;
  setSigil(document.getElementById('rail-sigil'), u.username || u.id);
  const rn = document.getElementById('rail-name');
  const rt = document.getElementById('rail-title');
  if (rn) rn.textContent = u.display_name;
  if (rt) rt.textContent = u.title + ' · Lv ' + u.level;
  const season = app.me?.season;
  if (season) {
    const days = document.getElementById('rs-days');
    if (days) days.textContent = t('shell.daysShort', { n: season.days_left });
    const title = document.getElementById('rs-title');
    if (title) title.textContent = L(season, 'title').replace(/^Musim [IVX]+ — /, '').replace(/^Season [IVX]+ — /, '');
    const tiers = season.tiers || [];
    const unlocked = tiers.filter((x) => x.unlocked).length;
    const next = tiers.find((x) => !x.unlocked);
    const prevXp = unlocked > 0 ? tiers[unlocked - 1].xp_required : 0;
    const target = next ? next.xp_required : (tiers[tiers.length - 1]?.xp_required || 1);
    const pct = next ? Math.max(0, Math.min(100, ((season.xp - prevXp) / Math.max(1, target - prevXp)) * 100)) : 100;
    const bar = document.getElementById('rs-progress');
    if (bar) bar.style.width = pct + '%';
    const xp = document.getElementById('rs-xp');
    if (xp) xp.textContent = t('shell.seasonXp', { xp: fmtNum(season.xp) });
    const tier = document.getElementById('rs-tier');
    if (tier) tier.textContent = 'Tier ' + unlocked + '/' + tiers.length;
    const top = document.getElementById('top-season-text');
    if (top) top.textContent = t('shell.seasonTop', { number: season.number, days: season.days_left });
  }
  updateOnlinePill();
  const unread = (u.notifications || []).some((n) => !n.read);
  document.getElementById('notif-dot')?.classList.toggle('hidden', !unread);
  const inbox = app.me?.feedback_inbox;
  const badge = document.getElementById('inbox-badge');
  if (badge) {
    const n = inbox?.unread || 0;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('hidden', n <= 0);
  }
  const navBadge = document.getElementById('nav-feedback-badge');
  if (navBadge) {
    const n = inbox?.unread || 0;
    navBadge.textContent = n > 99 ? '99+' : String(n);
    navBadge.classList.toggle('hidden', n <= 0);
  }
  const ll = document.getElementById('lang-label');
  if (ll) ll.textContent = getLang().toUpperCase();
  const fs = document.getElementById('foot-server');
  if (fs) fs.textContent = 'server ' + new Date(app.serverTime * 1000).toLocaleTimeString(getLang() === 'en' ? 'en-US' : 'id-ID', { hour: '2-digit', minute: '2-digit' });
}
app.updateChrome = updateChrome;

function connectRealtime() {
  try { app.ws?.close(); } catch { /* noop */ }
  app.ws = connectWS((ev) => {
    switch (ev.type) {
      case 'hello':
        app.chat = ev.chat || [];
        app.rooms = ev.rooms || [];
        app.emit('chat', app.chat);
        app.emit('rooms', app.rooms);
        break;
      case 'presence':
        app.online = { count: ev.online, real: ev.online_real, archivists: ev.online_archivists, explorers: ev.explorers || [] };
        updateOnlinePill();
        app.emit('presence', app.online);
        break;
      case 'chat':
        app.chat.push(ev.message);
        if (app.chat.length > 120) app.chat.shift();
        app.emit('chat', ev.message);
        break;
      case 'rooms':
        app.rooms = ev.rooms || app.rooms;
        app.emit('rooms', app.rooms);
        break;
      case 'room': {
        const r = ev.room;
        if (!r) break;
        const idx = app.rooms.findIndex((x) => x.id === r.id);
        if (idx >= 0) app.rooms[idx] = r; else app.rooms.unshift(r);
        app.emit('room', r);
        const me = app.user?.id;
        const isMember = (r.members || []).some((m) => m.user_id === me);
        const onThisRoom = location.hash.startsWith('#/play/') && location.hash.includes('room=' + r.id);
        if (r.status === 'racing' && isMember && !onThisRoom && !location.hash.startsWith('#/play/')) {
          toast(t('toast.raceStarted'), t('toast.raceStartedBody', { name: r.name }), 'info', 2600);
          app.go('#/play/' + r.puzzle_id + '?mode=room&room=' + r.id);
        }
        break;
      }
      case 'room_chat':
        app.emit('room_chat', ev);
        break;
      case 'feedback':
        app.emit('feedback', ev.feedback);
        if (ev.owner && app.me?.is_owner) {
          toast(t('toast.newFeedback'), ev.feedback?.title || t('toast.newFeedbackBody'), 'info', 5200);
          app.refreshMe().catch(() => {});
        }
        break;
      case 'activity':
        app.activity.unshift(ev);
        if (app.activity.length > 14) app.activity.pop();
        app.emit('activity', ev);
        break;
      case 'tick':
        app.serverTime = ev.t;
        break;
      default:
        break;
    }
  });
}

app.toastRewards = (res) => {
  if (!res) return;
  const rw = res.rewards;
  if (rw && (rw.xp || rw.credits)) {
    toast(t('toast.reward'), '+' + rw.xp + ' XP · +' + rw.credits + ' ' + t('common.credits'), 'reward');
    sound.reward();
  }
  if (rw?.level_up) toast(t('toast.levelUp', { level: rw.level }), t('toast.levelUpBody', { rank: rw.rank }), 'success', 5200);
  for (const a of res.achievements || []) toast(t('toast.achievement', { name: L(a, 'name') }), L(a, 'desc') + ' (+' + a.xp + ' XP)', 'reward', 6200);
};

async function openNotifications() {
  const u = app.user;
  if (!u) return;
  const defs = app.me?.achievement_defs || [];
  const list = (u.notifications || []).map((n) => '<div class="notif-item ' + (n.read ? '' : 'unread') + '"><b>' + esc(notifText(n, 'title', defs)) + '</b><small>' + esc(notifText(n, 'body', defs)) + '</small><time>' + timeAgo(n.created_at) + '</time></div>').join('') || '<div class="empty">' + esc(t('notif.empty')) + '</div>';
  openModal({ title: t('notif.title'), body: '<div class="notif-list">' + list + '</div>' });
  if ((u.notifications || []).some((n) => !n.read)) {
    try {
      const res = await api.post('/notifications/read');
      app.me.user = res.user;
      app.user = res.user;
      updateChrome();
    } catch { /* ignore */ }
  }
}

// ── Command palette ─────────────────────────────────────────────────────
function openPalette() {
  const root = document.getElementById('palette-root');
  if (root.firstChild) { clear(root); return; }
  const items = [];
  const actionWord = t('palette.action');
  for (const [route, meta] of Object.entries(ROUTE_META)) {
    items.push({ label: t(meta[1]), sub: t('palette.page'), ico: meta[2], run: () => app.go('#/' + route) });
  }
  for (const p of app.catalog?.puzzles || []) {
    items.push({ label: t('palette.play', { name: L(p, 'name') }), sub: p.dim + 'D · ' + p.size_label, ico: p.family === 'mosaic' ? 'grid' : p.family === 'torus' ? 'torus' : 'cube', run: () => app.go('#/play/' + p.id) });
  }
  items.push({ label: t('palette.feedback'), sub: actionWord, ico: 'send', run: () => openFeedbackModal() });
  if (app.me?.is_owner) items.push({ label: t('palette.inbox'), sub: actionWord, ico: 'inbox', run: () => app.go('#/feedback?tab=inbox') });
  items.push({ label: t('palette.settings'), sub: actionWord, ico: 'settings', run: () => openSettingsModal() });
  items.push({ label: t('palette.shortcuts'), sub: actionWord, ico: 'keyboard', run: () => openShortcutsModal() });
  items.push({ label: t('palette.language'), sub: actionWord, ico: 'globe', run: () => toggleLang() });
  items.push({ label: sound.enabled ? t('palette.soundOff') : t('palette.soundOn'), sub: actionWord, ico: 'volume', run: () => { sound.setEnabled(!sound.enabled); toast(t('palette.soundTitle'), sound.enabled ? t('palette.soundOnToast') : t('palette.soundOffToast'), 'info'); } });
  items.push({ label: t('palette.github'), sub: actionWord, ico: 'globe', run: () => { try { window.open('https://github.com/tonhabits/rubhysant', '_blank', 'noopener,noreferrer'); } catch { /* ignore */ } } });
  items.push({ label: t('palette.logout'), sub: actionWord, ico: 'logout', run: () => logout() });

  const input = h('input', { type: 'text', placeholder: t('palette.placeholder'), 'aria-label': t('palette.inputAria'), autocomplete: 'off' });
  const listEl = h('div', { class: 'palette-list', role: 'listbox', 'aria-label': t('palette.resultsAria') });
  const box = h('div', { class: 'palette-box' }, h('div', { class: 'palette-input' }, h('span', { html: icon('search') }), input), listEl);
  const wrap = h('div', { class: 'palette', onMousedown: (e) => { if (e.target === wrap) close(); } }, box);
  let filtered = items;
  let sel = 0;
  const close = () => { clear(root); document.removeEventListener('keydown', onKey); };
  const renderList = () => {
    clear(listEl);
    filtered.slice(0, 40).forEach((it, i) => {
      const row = h('div', { class: 'palette-item ' + (i === sel ? 'sel' : ''), role: 'option', 'aria-selected': i === sel ? 'true' : 'false', onClick: () => { close(); it.run(); } },
        h('span', { class: 'pi-ico', html: icon(it.ico) }), h('span', {}, it.label), h('small', {}, it.sub));
      listEl.appendChild(row);
    });
    if (!filtered.length) listEl.appendChild(h('div', { class: 'empty', style: { margin: '8px' } }, t('palette.empty')));
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(filtered.length - 1, sel + 1); renderList(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); renderList(); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = filtered[sel]; if (it) { close(); it.run(); } }
  };
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    filtered = q ? items.filter((it) => it.label.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)) : items;
    sel = 0;
    renderList();
  });
  document.addEventListener('keydown', onKey);
  root.appendChild(wrap);
  renderList();
  setTimeout(() => input.focus(), 20);
}

// ── Router ──────────────────────────────────────────────────────────────
async function renderRoute() {
  if (!app.user) return;
  const raw = location.hash.replace(/^#\/?/, '') || 'observatory';
  const [pathPart, queryPart] = raw.split('?');
  const segs = pathPart.split('/').filter(Boolean);
  const route = PAGES[segs[0]] ? segs[0] : 'observatory';
  const param = segs[1] ? decodeURIComponent(segs[1]) : null;
  const query = Object.fromEntries(new URLSearchParams(queryPart || ''));
  try { app.pageCleanup?.(); } catch (e) { console.error(e); }
  app.pageCleanup = null;
  document.querySelectorAll('#rail-nav a, #rail-user').forEach((a) => {
    const active = a.dataset.route === route;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const meta = ROUTE_META[route];
  document.title = `${t(meta[1])} — ${t('shell.docTitle')}`;
  const eb = document.getElementById('tb-eyebrow');
  const hd = document.getElementById('tb-heading');
  if (eb) eb.textContent = t(meta[0]);
  if (hd) hd.textContent = t(meta[1]);
  const view = document.getElementById('view');
  clear(view);
  view.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('common.loading')));
  try {
    const cleanup = await PAGES[route](view, param, query);
    app.pageCleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (e) {
    console.error(e);
    clear(view);
    view.appendChild(h('div', { class: 'empty' }, h('b', {}, t('shell.pageError')), e?.message || String(e)));
  }
  try { window.scrollTo(0, 0); } catch { /* noop */ }
}

async function boot() {
  try { await initWasm(); } catch { /* JS fallback */ }
  startCosmos(document.getElementById('cosmos'));
  document.querySelectorAll('.auth-tab').forEach((b) => b.addEventListener('click', () => { sound.click(); setAuthTab(b.dataset.authTab); }));
  document.querySelector('.auth-tabs')?.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...document.querySelectorAll('.auth-tab')];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
    sound.click();
    setAuthTab(next.dataset.authTab);
    next.focus();
  });
  document.getElementById('auth-form')?.addEventListener('submit', onAuthSubmit);
  document.getElementById('lang-btn')?.addEventListener('click', () => { sound.click(); toggleLang(); });
  document.getElementById('notif-btn')?.addEventListener('click', openNotifications);
  document.getElementById('cmd-open')?.addEventListener('click', openPalette);
  document.getElementById('fb-open')?.addEventListener('click', () => { sound.click(); openFeedbackModal(); });
  document.getElementById('settings-btn')?.addEventListener('click', () => { sound.click(); openSettingsModal(); });
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('keydown', (e) => {
    const tgt = e.target;
    const typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (app.user) openPalette();
      return;
    }
    if (!app.user || typing) return;
    if (e.key === '?' && !document.getElementById('modal-root')?.firstChild) {
      e.preventDefault();
      openShortcutsModal();
    }
  });
  onLang(() => {
    if (app.user) { updateChrome(); renderRoute(); } else { setAuthTab(authTab); }
  });
  try {
    const info = await api.get('/version');
    app.version = info.version;
    setAppVersion(info.version);
  } catch { /* keep the static footer version */ }
  setLang(getLang());
  if (api.token) {
    try {
      const me = await api.get('/me');
      app.me = me;
      app.user = me.user;
      await loadCore();
      enterApp();
      return;
    } catch (e) {
      if (e.status === 401) api.setToken(null);
    }
  }
  showAuth();
}

window.__rubhysant = app;
boot();
