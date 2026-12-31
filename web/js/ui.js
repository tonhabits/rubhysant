// DOM helpers, icons, toasts, modals, formatting, procedural sigils, cosmos.

import { getLang, t } from './i18n.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  appendChildren(el, children);
  return el;
}
function appendChildren(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    if (c instanceof Node) { el.appendChild(c); continue; }
    const s = String(c);
    if (s.includes('<svg')) {
      const tpl = document.createElement('template');
      tpl.innerHTML = s;
      el.appendChild(tpl.content);
    } else {
      el.appendChild(document.createTextNode(s));
    }
  }
}
export function fromHtml(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const ICONS = {
  orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-28 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(32 12 12)"/>',
  cube: '<path d="M12 2.5 21 7.5v9L12 21.5 3 16.5v-9L12 2.5Z"/><path d="M12 12 21 7.5M12 12 3 7.5M12 12v9.5"/>',
  stairs: '<path d="M4 20h4v-5h4v-5h4V5h4"/><path d="M4 20v-3M8 15v-3M12 10V7M16 5V3"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8M9 18h6"/>',
  bag: '<path d="M6 8h12l1.5 12h-15L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  chat: '<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 21l1.6-5.3A8.5 8.5 0 1 1 21 12Z"/><path d="M8 11h8M8 14.5h5"/>',
  wand: '<path d="m14.5 4.5 5 5L8 21H3v-5L14.5 4.5Z"/><path d="m12 7 5 5M3 21l4-1"/><path d="M19 3v3M17.5 4.5h3"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 19a2.5 2.5 0 0 1 2.5-2.5H20M8 7.5h8M8 11h6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5Z"/>',
  pause: '<path d="M7 4v16M17 4v16"/>',
  shuffle: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 7h7M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  solve: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3.5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  moves: '<path d="M4 7h11l-3-3M20 17H9l3 3"/><path d="M15 7 18 4M9 17l-3 3"/>',
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z"/>',
  heart: '<path d="M12 20s-7-4.4-9.2-8.6C1.2 8 3 4.5 6.4 4.5c2 0 3.4 1 4.6 2.6 1.2-1.6 2.6-2.6 4.6-2.6 3.4 0 5.2 3.5 3.6 6.9C19 15.6 12 20 12 20Z"/>',
  comment: '<path d="M21 12a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 15-4Z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 21h16"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  volumeOff: '<path d="M11 5 6 9H3v6h3l5 4V5ZM22 9l-6 6M16 9l6 6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17l9 5 9-5"/>',
  sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15ZM5 15l.6 1.4L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.6L5 15Z"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',
  gem: '<path d="m6 3-4 6 10 12L22 9l-4-6H6Z"/><path d="M2 9h20M9 3l3 18M15 3l-3 18"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5 1-2 2.5-2H18a3 3 0 0 0 3-3c0-5-4-11-9-11Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="8" r="1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  signal: '<path d="M4 20V10M9 20V4M14 20v-7M19 20V8"/>',
  prism: '<path d="M12 3 3 19h18L12 3Z"/><path d="M12 3v16M7.5 11h9"/>',
  sunrise: '<path d="M3 18h18M6 14a6 6 0 0 1 12 0M12 3v4M4.5 8.5l2 2M19.5 8.5l-2 2M2 21h20"/>',
  gate: '<path d="M4 21V8l8-5 8 5v13M8 21V11h8v10M12 11v10"/>',
  tesseract: '<path d="M7 7h10v10H7V7ZM3 3h10v10H3V3ZM11 11h10v10H11V11Z"/><path d="m3 3 4 4M13 3l-2 4M3 13l4-2M13 13l-2 4M11 11l-4 4M21 11l-4 4M11 21l4-4M21 21l-4-4"/>',
  torus: '<ellipse cx="12" cy="12" rx="10" ry="6"/><ellipse cx="12" cy="12" rx="4" ry="2"/>',
  klein: '<path d="M6 5h9a4 4 0 0 1 0 8H8a4 4 0 0 0 0 8h10"/><path d="M6 5v16"/>',
  brick: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 11h18M9 5v6M15 11v8M9 15h6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z"/>',
  crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 12H5L3 7Z"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-6.5 0-3-2-5-3.5-6.5C14 7.5 13 5 13 2c-3 2-5 5-5 8-1-1-1.5-2-2-3-1 2-1 3.5-1 5.5C5 18 8 22 12 22Z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  grid2: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>',
  clock2: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 6.8M18 14.5a5.5 5.5 0 0 1 3.5 5.5"/>',
  door: '<path d="M13 4h6v16h-6M13 4 4 6v14l9-2V4ZM10 12v.5"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 13.5h.01M18 13.5h.01M9.5 13.5h5"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6l2-8Z"/>',
  megaphone: '<path d="m3 11 18-6v14L3 13v-2ZM7 13v5a2 2 0 0 0 4 0v-4"/>',
};
export function icon(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.sparkles}</svg>`;
}

export function toast(title, body = '', kind = 'info', ms = 4600) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const ico = { info: 'sparkles', success: 'check', error: 'x', reward: 'gem' }[kind] || 'sparkles';
  const el = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status', 'aria-live': kind === 'error' ? 'assertive' : 'polite' }, h('div', { class: 't-ico', html: icon(ico) }), h('div', {}, h('b', {}, title), body ? h('small', {}, body) : null));
  root.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 340); }, ms);
}

export function openModal({ title = '', body = '', wide = false, actions = null, onClose = null } = {}) {
  const root = document.getElementById('modal-root');
  const backdrop = h('div', { class: 'modal-backdrop' });
  const titleId = 'modal-title-' + Math.random().toString(36).slice(2, 8);
  const modal = h('div', { class: `modal ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' });
  const prevFocus = document.activeElement;
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); try { prevFocus?.focus?.({ preventScroll: true }); } catch { /* noop */ } onClose?.(); };
  const focusables = () => [...modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
  const onKey = (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const items = focusables();
    if (!items.length) { e.preventDefault(); modal.focus({ preventScroll: true }); return; }
    const first = items[0], last = items[items.length - 1], active = document.activeElement;
    if (!modal.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
    if (e.shiftKey && (active === first || active === modal)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };
  const head = h('div', { class: 'modal-head' }, h('h3', { id: titleId }, title), h('button', { class: 'modal-close', onClick: close, title: t('common.close'), 'aria-label': t('common.close'), html: icon('x') }));
  const bodyEl = h('div', { class: 'modal-body' });
  if (body instanceof Node) bodyEl.appendChild(body); else bodyEl.innerHTML = body;
  modal.appendChild(head); modal.appendChild(bodyEl);
  if (actions?.length) {
    const foot = h('div', { class: 'row', style: { justifyContent: 'flex-end', padding: '0 22px 20px', flexWrap: 'wrap' } });
    for (const a of actions) foot.appendChild(h('button', { class: `btn ${a.kind || ''}`, onClick: () => a.onClick?.(close) }, a.label));
    modal.appendChild(foot);
  }
  backdrop.appendChild(modal);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey);
  root.appendChild(backdrop);
  try { modal.focus({ preventScroll: true }); } catch { /* noop */ }
  return { close, el: modal, bodyEl };
}

export function confirmDialog(title, body, okLabel = t('ui.yes'), danger = false) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title, body: `<p style="margin:0;color:var(--text-2);font-size:14px;line-height:1.6">${body}</p>`,
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => { done = true; close(); resolve(false); } },
        { label: okLabel, kind: danger ? 'btn-danger' : 'btn-primary', onClick: (close) => { done = true; close(); resolve(true); } },
      ],
      onClose: () => { if (!done) resolve(false); },
    });
    void m;
  });
}

// Podium order for a room, mirroring the server's `room_ranking`: finishers
// first, solver-assisted finishes behind every clean finish, then the fastest
// time, then live progress. The server sends `ranking`; the local sort is a
// fallback for an older server response.
export function orderRoomMembers(members, ranking) {
  const list = [...(members || [])];
  if (Array.isArray(ranking) && ranking.length) {
    const pos = new Map(ranking.map((id, i) => [id, i]));
    return list.sort((a, b) => (pos.has(a.user_id) ? pos.get(a.user_id) : 9999) - (pos.has(b.user_id) ? pos.get(b.user_id) : 9999));
  }
  return list.sort((a, b) => (b.finished ? 1 : 0) - (a.finished ? 1 : 0)
    || (a.assisted ? 1 : 0) - (b.assisted ? 1 : 0)
    || (a.finished && b.finished ? a.time_ms - b.time_ms : (b.progress || 0) - (a.progress || 0)));
}

// The community board prize allowance (`MAX_COMMUNITY_PRIZES_PER_DAY` full
// prizes per UTC day, shared by event challenges and expeditions), as a chip.
// The server has published `prize_state.community_prizes_left` since v0.4.28,
// but the surfaces where a player *picks* a community board - the Arena events
// list and the Commons expeditions list - never read it, so a spent allowance
// was announced only after the lap was played. Returns null when signed out or
// when the answer carries no allowance (an older server), so nothing is shown
// rather than a wrong zero.
export function communityPrizeChip(me) {
  const left = me?.prize_state?.community_prizes_left;
  if (typeof left !== 'number') return null;
  const spent = left <= 0;
  return h('span', { class: `chip ${spent ? 'amber' : 'cyan'}`, 'data-community-left': String(left) },
    spent ? t('play.prize.community') : t('arena.ev.prizeLeft', { n: left }));
}

// The race prize allowance (`MAX_ROOM_PRIZES_PER_DAY` full race prizes per UTC
// day). `prize_state.room_races_left` has been published since v0.4.0 and the
// Play panel reads it in its fallback branch, but the Arena's rooms tab - the
// table where a player actually creates or joins a room - never named it, so a
// host whose day of race prizes was spent still set up a room, raced it out and
// learned from the result card that it paid a practice consolation. Same shape
// as `communityPrizeChip`: null when signed out or when an older server sends
// no allowance.
export function roomPrizeChip(me) {
  const left = me?.prize_state?.room_races_left;
  if (typeof left !== 'number') return null;
  const spent = left <= 0;
  return h('span', { class: `chip ${spent ? 'amber' : 'cyan'}`, 'data-room-left': String(left) },
    spent ? t('play.prize.room') : t('arena.room.prizeLeft', { n: left }));
}

// Arrow-key navigation between the buttons of a tablist. A `role="tablist"`
// strip whose tabs can only be reached by walking every button with Tab is not
// a tablist to a screen reader, so the strips that already mark their tabs
// (Arena, Studio, Masukan) share this one wiring instead of one copy each.
export function wireTablist(el) {
  if (!el) return el;
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...el.querySelectorAll('[role="tab"], button')];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length].click();
    // A strip whose tabs are not `.tab` buttons (the Play move groups) still
    // keeps the focus on the tab the arrow key moved to.
    (el.querySelector('[role="tab"][aria-selected="true"]') || el.querySelector('.tab.active'))?.focus();
  });
  return el;
}

export function fmtTime(ms) {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) return '—';
  const v = Number(ms);
  if (v < 60000) return `${(v / 1000).toFixed(2)}s`;
  const m = Math.floor(v / 60000), s = (v % 60000) / 1000;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
export function fmtNum(n) {
  const v = Number(n || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `${(v / 1e3).toFixed(1)}k`;
  return v.toLocaleString(getLang() === 'en' ? 'en-US' : 'id-ID');
}
export function timeAgo(ts) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  const en = getLang() === 'en';
  if (s < 10) return en ? 'just now' : 'baru saja';
  if (s < 60) return en ? `${s}s ago` : `${s} dtk lalu`;
  if (s < 3600) return en ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return en ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 3600)} jam lalu`;
  return en ? `${Math.floor(s / 86400)}d ago` : `${Math.floor(s / 86400)} hari lalu`;
}
export function fmtDate(ts) {
  try { return new Date(ts * 1000).toLocaleDateString(getLang() === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'short' }); } catch { return '—'; }
}
export function fmtDateTime(ts) {
  try { return new Date(ts * 1000).toLocaleString(getLang() === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return '—'; }
}
export function starsHtml(n, max = 3) {
  let s = '';
  for (let i = 0; i < max; i++) s += i < n ? '★' : '<span class="off">★</span>';
  return s;
}
export function diffHtml(n, color = 'var(--cyan)') {
  let s = '<span class="diff" style="--pc:' + color + '">';
  for (let i = 1; i <= 10; i++) s += `<i class="${i <= n ? 'on' : ''}"></i>`;
  return s + '</span>';
}
export function sigil(seed, cls = '') {
  const s = String(seed || 'rubhysant');
  let h1 = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h1 ^= s.charCodeAt(i); h1 = Math.imul(h1, 16777619) >>> 0; }
  const hue = h1 % 360, hue2 = (hue + 70 + ((h1 >> 8) % 80)) % 360;
  const id = 'sg' + h1.toString(36);
  const cells = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
    const bit = (h1 >> ((y * 3 + x + (h1 % 7)) % 29)) & 1;
    if (bit) { cells.push([x, y]); if (x < 2) cells.push([4 - x, y]); }
  }
  if (!cells.length) cells.push([2, 2], [1, 1], [3, 3]);
  const rects = cells.map(([x, y]) => `<rect x="${8 + x * 9.6}" y="${8 + y * 9.6}" width="8" height="8" rx="2" fill="url(#${id})"/>`).join('');
  return `<svg viewBox="0 0 64 64" class="${cls}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 95% 68%)"/><stop offset="1" stop-color="hsl(${hue2} 95% 62%)"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="hsl(${hue} 45% 10%)"/>${rects}</svg>`;
}
export function setSigil(el, seed) { if (el) el.innerHTML = sigil(seed); }
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
  }
}
export function hexToRgba(hex, a = 1) {
  let h = String(hex || '#5ef2ff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return `rgba(94,242,255,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
export function debounce(fn, ms = 250) {
  let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ── Cosmos starfield ────────────────────────────────────────────────────
export function startCosmos(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  let stars = [], shoot = [], raf = 0, last = 0;
  const resize = () => {
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: Math.min(220, Math.round((w * h) / 9000)) }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.25 + 0.25,
      a: Math.random() * 0.55 + 0.18, ph: Math.random() * TAU, sp: Math.random() * 0.9 + 0.25,
      hue: Math.random() < 0.22 ? 190 + Math.random() * 80 : (Math.random() < 0.5 ? 265 : 215),
    }));
  };
  const TAU = Math.PI * 2;
  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    if (t - last < 33) return;
    last = t;
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      const tw = 0.62 + 0.38 * Math.sin(t * 0.001 * s.sp + s.ph);
      ctx.beginPath();
      ctx.fillStyle = `hsla(${s.hue}, 90%, 82%, ${s.a * tw})`;
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.r > 1.15) {
        ctx.fillStyle = `hsla(${s.hue}, 90%, 85%, ${s.a * tw * 0.25})`;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 3.2, 0, TAU); ctx.fill();
      }
    }
    if (!reduce && !document.documentElement.classList.contains('reduced-motion') && Math.random() < 0.004 && shoot.length < 2) {
      shoot.push({ x: Math.random() * w * 0.8 + w * 0.1, y: Math.random() * h * 0.4, vx: 380 + Math.random() * 240, vy: 150 + Math.random() * 110, life: 1 });
    }
    for (let i = shoot.length - 1; i >= 0; i--) {
      const sh = shoot[i];
      sh.x += sh.vx * 0.033; sh.y += sh.vy * 0.033; sh.life -= 0.022;
      if (sh.life <= 0) { shoot.splice(i, 1); continue; }
      const g = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 0.16, sh.y - sh.vy * 0.16);
      g.addColorStop(0, `rgba(190, 240, 255, ${0.75 * sh.life})`);
      g.addColorStop(1, 'rgba(190, 240, 255, 0)');
      ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x - sh.vx * 0.16, sh.y - sh.vy * 0.16); ctx.stroke();
    }
  };
  resize();
  window.addEventListener('resize', resize);
  if (reduce) { frame(0); cancelAnimationFrame(raf); } else raf = requestAnimationFrame(frame);
}
