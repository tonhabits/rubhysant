// Codex — the universe encyclopedia: puzzle mathematics, notation, architecture and why Rust.

import { app } from '../store.js';
import { t, L, getLang } from '../i18n.js';
import { h, icon, fmtNum, clear } from '../ui.js';

const SECTIONS = [
  ['angka', 'codex.nav.angka', 'sparkles'],
  ['dimensi', 'codex.nav.dimensi', 'tesseract'],
  ['notasi', 'codex.nav.notasi', 'moves'],
  ['katalog', 'codex.nav.katalog', 'grid'],
  ['arsitektur', 'codex.nav.arsitektur', 'layers'],
  ['mengapa-rust', 'codex.nav.rust', 'bolt'],
  ['api', 'codex.nav.api', 'signal'],
  ['rahasia', 'codex.nav.rahasia', 'compass'],
];

export async function renderCodex(view, param, query) {
  const puzzles = app.catalog?.puzzles || [];
  const acts = app.catalog?.acts || [];
  const trials = app.catalog?.trials || [];
  const achievements = app.catalog?.achievements || [];
  const en = getLang() === 'en';

  const body = h('article', { class: 'card codex-body' });

  // ── Intro ─────────────────────────────────────────────────────────────
  body.appendChild(h('div', { class: 'eyebrow', style: { marginBottom: '8px' } }, 'CODEX RUBHYSANT'));
  body.appendChild(h('h1', {}, t('codex.title')));
  body.appendChild(h('p', {}, t('codex.lead')));
  body.appendChild(h('div', { class: 'codex-callout' },
    h('div', {}, h('b', {}, String(puzzles.length)), h('small', {}, t('codex.stat.puzzles'))),
    h('div', {}, h('b', {}, '10D'), h('small', {}, t('codex.stat.dims'))),
    h('div', {}, h('b', {}, '100%'), h('small', {}, t('codex.stat.engine'))),
  ));

  // ── 1. Numbers ────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'angka' }, t('codex.s1.h')));
  body.appendChild(h('p', {}, t('codex.s1.p1')));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Puzzle'), h('th', { scope: 'col' }, t('codex.th.stickers')), h('th', { scope: 'col' }, t('codex.th.positions')), h('th', { scope: 'col' }, t('codex.th.note')))),
    h('tbody', {},
      h('tr', {}, h('td', {}, '2×2×2'), h('td', {}, '24'), h('td', { class: 'mono' }, '3.674.160'), h('td', {}, t('codex.s1.n1'))),
      h('tr', {}, h('td', {}, '3×3×3'), h('td', {}, '54'), h('td', { class: 'mono' }, '4,3 × 10¹⁹'), h('td', {}, t('codex.s1.n2'))),
      h('tr', {}, h('td', {}, '4×4×4'), h('td', {}, '96'), h('td', { class: 'mono' }, '≈ 7,4 × 10⁴⁵'), h('td', {}, t('codex.s1.n3'))),
      h('tr', {}, h('td', {}, '5×5×5'), h('td', {}, '150'), h('td', { class: 'mono' }, '≈ 2,8 × 10⁷⁴'), h('td', {}, t('codex.s1.n4'))),
      h('tr', {}, h('td', {}, '6×6×6'), h('td', {}, '216'), h('td', { class: 'mono' }, '≈ 1,6 × 10¹¹⁶'), h('td', {}, t('codex.s1.n5'))),
      h('tr', {}, h('td', {}, 'Tesseract 3⁴'), h('td', {}, '216'), h('td', { class: 'mono' }, 'jauh melampaui 10¹⁰⁰'), h('td', {}, t('codex.s1.n6'))),
      h('tr', {}, h('td', {}, 'Penteract 3⁵'), h('td', {}, '810'), h('td', { class: 'mono' }, 'tak terbayangkan'), h('td', {}, t('codex.s1.n7'))),
      h('tr', {}, h('td', {}, 'Dekeract 2¹⁰'), h('td', {}, '10.240'), h('td', { class: 'mono' }, '10 dimensi'), h('td', {}, t('codex.s1.n8'))),
    ),
  ));
  body.appendChild(h('p', {}, t('codex.s1.p2')));
  body.appendChild(h('blockquote', {}, t('codex.s1.q')));

  // ── 2. Dimensions ─────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'dimensi' }, t('codex.s2.h')));
  body.appendChild(h('h3', {}, t('codex.s2.sticker')));
  body.appendChild(h('p', {}, t('codex.s2.sticker.p')));
  body.appendChild(h('h3', {}, t('codex.s2.hyper')));
  body.appendChild(h('p', {}, t('codex.s2.hyper.p')));
  body.appendChild(h('h3', {}, t('codex.s2.torus')));
  body.appendChild(h('p', {}, t('codex.s2.torus.p')));
  body.appendChild(h('h3', {}, t('codex.s2.proj')));
  body.appendChild(h('p', {}, t('codex.s2.proj.p')));
  body.appendChild(h('div', { class: 'codex-callout' },
    h('div', {}, h('b', {}, '2D'), h('small', {}, t('codex.s2.c2'))),
    h('div', {}, h('b', {}, '3D–6D'), h('small', {}, t('codex.s2.c3'))),
    h('div', {}, h('b', {}, '7D–10D'), h('small', {}, t('codex.s2.c4'))),
  ));

  // ── 3. Notation ───────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'notasi' }, t('codex.s3.h')));
  body.appendChild(h('p', {}, t('codex.s3.p1')));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('codex.th.shape')), h('th', { scope: 'col' }, t('codex.th.example')), h('th', { scope: 'col' }, t('codex.th.meaning')))),
    h('tbody', {},
      h('tr', {}, h('td', {}, t('codex.s3.r1a')), h('td', { class: 'mono' }, 'XY@Z=2-'), h('td', {}, t('codex.s3.r1b'))),
      h('tr', {}, h('td', {}, t('codex.s3.r2a')), h('td', { class: 'mono' }, 'B(0,1)+'), h('td', {}, t('codex.s3.r2b'))),
      h('tr', {}, h('td', {}, t('codex.s3.r3a')), h('td', { class: 'mono' }, "R  R'  R2  2R  Rw  M  E  S"), h('td', {}, t('codex.s3.r3b'))),
      h('tr', {}, h('td', {}, t('codex.s3.r4a')), h('td', { class: 'mono' }, "R(YZ)  U(XW)'  A(XY)"), h('td', {}, t('codex.s3.r4b'))),
      h('tr', {}, h('td', {}, t('codex.s3.r5a')), h('td', { class: 'mono' }, 'X+(YZ)  W-(VU)2'), h('td', {}, t('codex.s3.r5b'))),
    ),
  ));
  body.appendChild(h('p', {}, t('codex.s3.p2')));

  // ── 4. Catalog ────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'katalog' }, t('codex.s4.h')));
  body.appendChild(h('p', {}, t('codex.s4.p', { p: puzzles.length, a: acts.length, t: trials.length, c: achievements.length })));
  for (const act of acts) {
    const list = puzzles.filter((p) => p.act === act.number);
    body.appendChild(h('h3', { style: { color: act.accent } }, t('codex.s4.act', { n: act.number, title: L(act, 'title') })));
    body.appendChild(h('table', { class: 'codex-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Puzzle'), h('th', { scope: 'col' }, t('codex.th.dim')), h('th', { scope: 'col' }, t('codex.th.size')), h('th', { scope: 'col' }, t('codex.th.stickers')), h('th', { scope: 'col' }, t('codex.th.render')), h('th', { scope: 'col' }, t('codex.th.solver')))),
      h('tbody', {}, ...list.map((p) => h('tr', {},
        h('td', {}, L(p, 'name')),
        h('td', { class: 'mono' }, `${p.dim}D`),
        h('td', {}, p.size_label),
        h('td', { class: 'mono' }, fmtNum(p.sticker_count)),
        h('td', {}, p.render_mode),
        h('td', {}, p.solver ? '✓' : '—'),
      ))),
    ));
  }

  // ── 5. Architecture ───────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'arsitektur' }, t('codex.s5.h')));
  body.appendChild(h('p', {}, t('codex.s5.p')));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('codex.th.crate')), h('th', { scope: 'col' }, t('codex.th.role')))),
    h('tbody', {},
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-core'), h('td', {}, t('codex.s5.core'))),
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-server'), h('td', {}, t('codex.s5.server'))),
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-desktop'), h('td', {}, t('codex.s5.desktop'))),
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-cli'), h('td', {}, t('codex.s5.cli'))),
    ),
  ));
  body.appendChild(h('h3', {}, t('codex.s5.flow')));
  body.appendChild(h('ol', {},
    h('li', {}, t('codex.s5.flow1')),
    h('li', {}, t('codex.s5.flow2')),
    h('li', {}, t('codex.s5.flow3')),
    h('li', {}, t('codex.s5.flow4')),
    h('li', {}, t('codex.s5.flow5'))),
  );
  body.appendChild(h('p', {}, t('codex.s5.persist')));
  body.appendChild(h('h3', {}, t('codex.s5.safety')));
  body.appendChild(h('ul', {},
    h('li', {}, t('codex.s5.safety1')),
    h('li', {}, t('codex.s5.safety2')),
    h('li', {}, t('codex.s5.safety3')),
    h('li', {}, t('codex.s5.safety4')),
  ));

  // ── 6. Why Rust ───────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'mengapa-rust' }, t('codex.s6.h')));
  body.appendChild(h('p', {}, t('codex.s6.p1')));
  body.appendChild(h('ul', {},
    h('li', {}, h('strong', {}, t('codex.s6.l1s')), t('codex.s6.l1b')),
    h('li', {}, h('strong', {}, t('codex.s6.l2s')), t('codex.s6.l2b')),
    h('li', {}, h('strong', {}, t('codex.s6.l3s')), t('codex.s6.l3b')),
    h('li', {}, h('strong', {}, t('codex.s6.l4s')), t('codex.s6.l4b')),
    h('li', {}, h('strong', {}, t('codex.s6.l5s')), t('codex.s6.l5b')),
  ));
  body.appendChild(h('p', {}, t('codex.s6.p2')));

  // ── 7. API ────────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'api' }, t('codex.s7.h')));
  body.appendChild(h('p', {}, t('codex.s7.p')));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('codex.th.endpoint')), h('th', { scope: 'col' }, t('codex.th.function')))),
    h('tbody', {},
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/universe'), h('td', {}, t('codex.s7.f1'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/catalog'), h('td', {}, t('codex.s7.f2'))),
      h('tr', {}, h('td', { class: 'mono' }, 'POST /api/auth/{register,login,guest}'), h('td', {}, t('codex.s7.f3'))),
      h('tr', {}, h('td', { class: 'mono' }, 'POST /api/sessions'), h('td', {}, t('codex.s7.f4'))),
      h('tr', {}, h('td', { class: 'mono' }, 'POST /api/sessions/{id}/{solve,complete}'), h('td', {}, t('codex.s7.f5'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/leaderboards'), h('td', {}, t('codex.s7.f6'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/runs/{id}/replay'), h('td', {}, t('codex.s7.f7'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/daily · /api/events · /api/season'), h('td', {}, t('codex.s7.f8'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/market…'), h('td', {}, t('codex.s7.f9'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/community/posts…'), h('td', {}, t('codex.s7.f10'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/crews · /api/expeditions'), h('td', {}, t('codex.s7.f11'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/studio/blueprints'), h('td', {}, t('codex.s7.f12'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/rooms…'), h('td', {}, t('codex.s7.f13'))),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/feedback…'), h('td', {}, t('codex.s7.f14'))),
      h('tr', {}, h('td', { class: 'mono' }, 'WS /ws?token='), h('td', {}, t('codex.s7.f15'))),
    ),
  ));

  // ── 8. Secrets ────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'rahasia' }, t('codex.s8.h')));
  body.appendChild(h('ul', {},
    h('li', {}, h('strong', {}, t('codex.s8.l1s')), t('codex.s8.l1b')),
    h('li', {}, h('strong', {}, t('codex.s8.l2s')), t('codex.s8.l2b')),
    h('li', {}, h('strong', {}, t('codex.s8.l3s')), t('codex.s8.l3b')),
    h('li', {}, h('strong', {}, t('codex.s8.l4s')), t('codex.s8.l4b')),
    h('li', {}, h('strong', {}, t('codex.s8.l5s')), t('codex.s8.l5b')),
    h('li', {}, h('strong', {}, t('codex.s8.l6s')), t('codex.s8.l6b')),
  ));
  body.appendChild(h('blockquote', {}, t('codex.s8.q')));

  // ── Nav ───────────────────────────────────────────────────────────────
  const nav = h('nav', { class: 'codex-nav' });
  const scrollTo = (id) => {
    const el = document.getElementById(`codex-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  for (const [id, label, ico] of SECTIONS) {
    nav.appendChild(h('button', { class: 'btn btn-ghost', dataset: { sec: id }, style: { justifyContent: 'flex-start', textAlign: 'left' }, onClick: () => scrollTo(id) }, `${icon(ico)}<span>${t(label)}</span>`));
  }
  nav.appendChild(h('div', { class: 'divider' }));
  nav.appendChild(h('button', { class: 'btn btn-soft btn-sm', onClick: () => app.go('#/play') }, `${icon('play')}<span>${t('codex.toPlay')}</span>`));

  // Give each h2 an id matching the nav.
  const h2s = body.querySelectorAll('h2');
  h2s.forEach((el, i) => { if (SECTIONS[i]) el.id = `codex-${SECTIONS[i][0]}`; });

  clear(view);
  view.appendChild(h('div', { class: 'codex-layout fade-up' }, nav, body));

  const q = (query.q || '').toLowerCase();
  if (q) {
    const hit = SECTIONS.find(([id, label]) => id.includes(q) || t(label).toLowerCase().includes(q));
    if (hit) setTimeout(() => scrollTo(hit[0]), 60);
  }

  // Highlight the section currently in view in the side nav.
  const navBtns = [...nav.querySelectorAll('button[data-sec]')];
  const setActive = (id) => {
    for (const b of navBtns) {
      const on = b.dataset.sec === id;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  };
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(e.target.id.replace('codex-', ''));
    }, { rootMargin: '-90px 0px -60% 0px', threshold: 0 });
    for (const el of body.querySelectorAll('h2[id^="codex-"]')) io.observe(el);
  }
  return () => { io?.disconnect(); };
}
