// Observatory — the living universe dashboard.

import { api } from '../api.js';
import { app, DEFAULT_PALETTE } from '../store.js';
import { t, L, activityText, titleText, getLang } from '../i18n.js';
import { h, icon, toast, fmtTime, fmtNum, timeAgo, sigil, clear, diffHtml } from '../ui.js';
import { sound } from '../audio.js';
import { NdimRenderer } from '../renderer.js';

// `GET /api/rules` names the weekly rollover day in English (`"monday"`), which
// is a machine value, not something to print at a player. The card reads it as a
// weekday in the language on screen instead of shipping a second copy of the
// day names in i18n.
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
function weekdayName(name) {
  const raw = String(name ?? '');
  const i = WEEKDAYS.indexOf(raw.toLowerCase());
  if (i < 0) return raw;
  try {
    // 2024-01-07 was a UTC Sunday, so Sunday + i is the day asked for.
    return new Intl.DateTimeFormat(getLang() === 'en' ? 'en-US' : 'id-ID', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + i)));
  } catch { return raw; }
}

export async function renderObservatory(view) {
  const [universe, daily, rules] = await Promise.all([api.get('/universe'), api.get('/daily'), api.get('/rules').catch(() => null)]);
  app.universe = universe;
  app.activity = universe.activity || [];
  app.online = { count: universe.stats.online, real: universe.stats.online_real, archivists: universe.stats.online_archivists, explorers: universe.online_list || [] };
  app.serverTime = universe.server_time || app.serverTime;
  app.updateChrome();

  const featured = universe.featured;
  const stats = universe.stats;
  const season = universe.season || app.me?.season;

  // ── Hero ──────────────────────────────────────────────────────────────
  const heroCanvas = h('canvas', { role: 'img', 'aria-label': featured.name });
  const heroVisual = h('div', { class: 'hero-visual' },
    heroCanvas,
    h('div', { class: 'hero-visual-tag' }, h('span', { class: 'chip cyan' }, `${featured.dim}D · ${featured.size_label}`)),
    h('div', { class: 'hero-visual-foot' },
      h('span', { class: 'chip' }, t('obs.stickers', { n: fmtNum(featured.sticker_count) })),
      h('span', { class: 'chip violet' }, t(featured.render_mode === 'billboards' ? 'obs.mode.billboards' : featured.render_mode === 'surface' ? 'obs.mode.surface' : 'obs.mode.quad')),
    ),
  );
  const hero = h('section', { class: 'hero fade-up' },
    h('div', { class: 'hero-copy' },
      h('div', { class: 'hero-kicker' }, h('span', { class: 'live-dot' }), t('obs.kicker')),
      h('h1', {}, t('obs.title')),
      h('p', {}, t('obs.lead')),
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn btn-primary btn-lg', onClick: () => { sound.click(); app.go(`#/play/${featured.id}`); } }, `${icon('play')}<span>${t('obs.cta.play')}</span>`),
        h('button', { class: 'btn btn-lg', onClick: () => { sound.click(); app.go('#/ladder'); } }, `${icon('stairs')}<span>${t('obs.cta.ladder')}</span>`),
        h('button', { class: 'btn btn-ghost btn-lg', onClick: () => { sound.click(); app.go(`#/play/${featured.id}?mode=free`); } }, `${icon('tesseract')}<span>${L(featured, 'name')}</span>`),
      ),
    ),
    heroVisual,
  );

  // ── Stats ─────────────────────────────────────────────────────────────
  const statDefs = [
    [fmtNum(stats.puzzles), t('obs.stat.puzzles'), 'var(--cyan)'],
    [String(stats.dimensions), t('obs.stat.dims'), 'var(--violet)'],
    [fmtNum(stats.solves), t('obs.stat.solves'), 'var(--green)'],
    [fmtNum(stats.explorers), t('obs.stat.explorers'), 'var(--magenta)'],
    [fmtNum(stats.assets), t('obs.stat.assets'), 'var(--amber)'],
    [fmtNum(stats.online), t('obs.stat.online'), 'var(--cyan)'],
  ];
  const statGrid = h('div', { class: 'stat-grid stagger' },
    ...statDefs.map(([v, k, c]) => h('div', { class: 'stat-card', style: { '--sc': c } }, h('b', {}, v), h('small', {}, k))));

  // ── Daily card ────────────────────────────────────────────────────────
  const dPuzzle = daily.puzzle;
  const myBest = daily.my_best;
  const dailyCard = h('div', { class: 'card daily-card', style: { '--accent': dPuzzle.accent } },
    h('div', { class: 'daily-top' },
      h('div', { class: 'row' }, h('span', { class: 'eyebrow' }, t('obs.daily')), h('span', { class: 'chip amber' }, daily.date)),
      h('span', { class: 'chip', html: `${icon('clock')} ${fmtTime(daily.ends_at - app.serverTime)}` }),
    ),
    h('h2', { class: 'daily-title' }, L(dPuzzle, 'name')),
    h('p', { class: 'muted', style: { margin: '0', fontSize: '13px', lineHeight: '1.55' } }, L(dPuzzle, 'blurb')),
    h('div', { class: 'daily-meta' },
      h('span', { class: 'chip cyan' }, `${dPuzzle.dim}D · ${dPuzzle.size_label}`),
      h('span', { class: 'chip' }, `${daily.par_moves} ${t('common.moves')}`),
      h('span', { class: 'chip' }, fmtTime(daily.par_time_ms)),
      myBest ? h('span', { class: 'chip green' }, t('obs.myBest', { time: fmtTime(myBest.best_time_ms), moves: myBest.best_moves })) : h('span', { class: 'chip' }, t('obs.notPlayed')),
      // The streak is the number a daily ritual is played for, and it is hidden
      // at zero so a new player is never shamed by a nought on the card.
      ...(daily.streak && daily.streak.current > 0
        ? [h('span', { class: 'chip amber', 'data-streak': String(daily.streak.current), html: `${icon('flame')} ${t('obs.streak', { days: daily.streak.current })}` }),
           daily.streak.best > daily.streak.current ? h('span', { class: 'chip', 'data-streak-best': String(daily.streak.best) }, t('obs.streakBest', { days: daily.streak.best })) : null].filter(Boolean)
        : []),
    ),
    h('div', { class: 'history', style: { maxHeight: '58px', marginBottom: '14px' } },
      ...(daily.scramble || []).slice(0, 24).map((s) => h('span', {}, s.label || s.token))),
    h('div', { class: 'daily-actions' },
      h('button', { class: 'btn btn-primary', onClick: () => { sound.click(); app.go(`#/play/${dPuzzle.id}?mode=daily`); } }, `${icon('bolt')}<span>${t('obs.daily.cta')}</span>`),
      h('button', { class: 'btn', onClick: () => app.go('#/arena?tab=daily') }, `${icon('trophy')}<span>${t('obs.dailyBoard')}</span>`),
    ),
  );

  // ── Activity ──────────────────────────────────────────────────────────
  const activityList = h('div', { class: 'activity-list' });
  const renderActivity = () => {
    clear(activityList);
    const items = app.activity || [];
    if (!items.length) { activityList.appendChild(h('div', { class: 'empty' }, t('common.empty'))); return; }
    const puzzles = app.catalog?.puzzles || [];
    for (const a of items.slice(0, 10)) {
      activityList.appendChild(h('div', { class: 'activity-item' },
        h('span', { class: 'ai-dot' }),
        h('div', {}, activityText(a, puzzles), h('small', {}, timeAgo(a.at))),
      ));
    }
  };
  renderActivity();
  const activityCard = h('div', { class: 'card pad', style: { marginTop: '14px' } },
    h('div', { class: 'section-head', style: { margin: '0 0 8px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('obs.eyebrow.feed')), h('h3', {}, t('obs.activity'))),
      h('span', { class: 'live-dot' }),
    ),
    activityList,
  );

  // ── Online ────────────────────────────────────────────────────────────
  const onlineStrip = h('div', { class: 'online-strip' });
  const onlineCount = h('span', { class: 'chip green' }, `${app.online.count} ${t('common.online')}`);
  const renderOnline = () => {
    clear(onlineStrip);
    const list = app.online.explorers || [];
    for (const u of list) {
      onlineStrip.appendChild(h('span', { class: 'online-chip', title: titleText(u) },
        h('span', { class: 'sigil', html: sigil(u.id || u.name) }),
        h('span', {}, u.name),
        u.simulated ? h('span', { class: 'tag' }, t('arena.room.archivist')) : null,
      ));
    }
    if (!list.length) onlineStrip.appendChild(h('span', { class: 'muted small' }, t('obs.noOthers')));
    onlineCount.textContent = `${app.online.count} ${t('common.online')}`;
  };
  renderOnline();
  const onlineCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('obs.eyebrow.presence')), h('h3', {}, t('obs.online'))),
      onlineCount,
    ),
    onlineStrip,
  );

  // ── Aturan & keadilan ─────────────────────────────────────────────────
  // The fairness rules are invisible from inside the game: a player who reads
  // "Hadiah puzzle ini sudah diklaim hari ini" has nowhere to learn why. These
  // numbers come from GET /api/rules, which reads the constants the completion
  // code branches on, so the card cannot drift from what the server does.
  // Every mode that pays has a line here: the daily board, a trial, an event
  // challenge, an expedition and a race each keep their own rule, and a player
  // who finishes an expedition for 3 XP deserves to read why in the app
  // instead of guessing or reading docs/PLAYING.md on GitHub.
  // Two of the allowances `/api/rules` publishes had no line here at all: the
  // community board publishing quota (`max_boards_per_day`) and the community
  // prize allowance (`max_community_prizes_per_day`). Both were named at the
  // place they are spent - the Studio form, the Arena events head, the Commons
  // expeditions card - but this is the card that claims to list the rules, and
  // a player who wants to read the whole rule set in one place was missing the
  // two community ones.
  const rulesCard = rules
    ? h('div', { class: 'card pad rules-card', style: { marginTop: '14px' } },
        h('div', { class: 'section-head', style: { margin: '0 0 8px' } },
          h('div', {}, h('div', { class: 'eyebrow' }, t('obs.eyebrow.fair')), h('h3', {}, t('obs.rules'))),
          h('span', { class: 'chip green' }, t('obs.rules.live')),
        ),
        h('ul', { class: 'rules-list' },
          h('li', {}, t('obs.rules.pace', { ms: rules.min_ms_per_move })),
          h('li', {}, t('obs.rules.record')),
          h('li', {}, t('obs.rules.free', { n: String(rules.free_prizes_per_puzzle_per_day ?? 1) })),
          h('li', {}, t('obs.rules.daily')),
          h('li', {}, t('obs.rules.trial')),
          h('li', {}, t('obs.rules.event')),
          h('li', {}, t('obs.rules.expedition')),
          h('li', {}, t('obs.rules.consolation', { n: rules.max_consolations_per_day })),
          h('li', {}, t('obs.rules.room', { n: rules.max_room_prizes_per_day })),
          h('li', {}, t('obs.rules.community', { n: rules.max_community_prizes_per_day })),
          h('li', {}, t('obs.rules.boards', { n: rules.max_boards_per_day })),
          h('li', {}, t('obs.rules.weekly', { day: weekdayName(rules.weekly_event_reset_day), h: String(rules.weekly_event_reset_utc_hour ?? 0).padStart(2, '0') })),
          h('li', {}, t('obs.rules.reset', { h: String(rules.daily_reset_utc_hour).padStart(2, '0') })),
        ),
        h('div', { class: 'small muted', style: { marginTop: '8px' } }, t('obs.rules.note')),
      )
    : null;

  // ── Quick jump ────────────────────────────────────────────────────────
  const quickDefs = [
    ['stairs', 'nav.ladder', 'obs.quick.ladder', '#/ladder', 'var(--amber)'],
    ['trophy', 'nav.arena', 'obs.quick.arena', '#/arena', 'var(--magenta)'],
    ['bag', 'nav.bazaar', 'obs.quick.bazaar', '#/bazaar', 'var(--green)'],
    ['wand', 'nav.studio', 'obs.quick.studio', '#/studio', 'var(--violet)'],
  ];
  const quickGrid = h('div', { class: 'quick-grid stagger' },
    ...quickDefs.map(([ico, nameKey, subKey, href, c]) => h('a', { class: 'card hover quick-card', href, style: { '--sc': c } },
      h('span', { class: 'qc-ico', html: icon(ico), style: { color: c } }),
      h('b', {}, t(nameKey)), h('small', {}, t(subKey)),
      h('span', { class: 'qc-arrow', html: icon('arrowRight') }),
    )));

  // ── Season banner ─────────────────────────────────────────────────────
  const tiers = season?.tiers || [];
  const unlocked = tiers.filter((x) => x.unlocked).length;
  const nextTier = tiers.find((x) => !x.unlocked);
  const prevXp = unlocked > 0 ? tiers[unlocked - 1].xp_required : 0;
  const targetXp = nextTier ? nextTier.xp_required : (tiers[tiers.length - 1]?.xp_required || 1);
  const pct = nextTier ? Math.max(0, Math.min(100, ((season.xp - prevXp) / Math.max(1, targetXp - prevXp)) * 100)) : 100;
  const seasonBanner = h('section', { class: 'card season-banner' },
    h('div', {},
      h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, `${t('obs.season')} · ${t('obs.season.days', { n: season?.days_left ?? 0 })}`),
      h('h3', {}, L(season, 'title')),
      h('p', {}, L(season, 'description') || t('obs.season.descDefault')),
      h('div', { class: 'progress', style: { marginTop: '12px', maxWidth: '560px' } }, h('i', { style: { width: `${pct}%` } })),
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, t('obs.season.progress', { xp: fmtNum(season?.xp || 0), done: unlocked, total: tiers.length }) + (nextTier ? t('obs.season.next', { xp: nextTier.xp_required }) : t('obs.season.allOpen'))),
    ),
    h('div', { class: 'sb-right' },
      h('b', {}, `${unlocked}/${tiers.length}`),
      h('small', {}, t('obs.tierOpen')),
      h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn btn-soft', onClick: () => app.go('#/profile') }, t('obs.seeRewards'))),
    ),
  );

  clear(view);
  view.appendChild(h('div', { class: 'col', style: { gap: '0' } },
    hero,
    statGrid,
    h('div', { class: 'obs-grid' },
      h('div', {}, dailyCard, activityCard),
      h('div', { class: 'col' }, onlineCard,
        rulesCard,
        h('div', { class: 'card pad' },
          h('div', { class: 'eyebrow', style: { marginBottom: '8px' } }, t('obs.eyebrow.events')),
          ...(universe.events || []).length
            ? (universe.events || []).map((ev) => h('div', { class: 'row', style: { justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--line)' } },
                h('span', { class: 'row', style: { gap: '6px' } },
                  h('span', { class: 'small' }, L(ev, 'title')),
                  ev.kind === 'weekly' ? h('span', { class: 'tag' }, t('arena.ev.weekly')) : null),
                h('span', { class: 'chip amber' }, t('obs.event.challenges', { n: ev.challenges }))))
            : [h('div', { class: 'small muted' }, t('obs.event.none'))],
          universe.weekly_last ? h('div', { class: 'small muted', style: { marginTop: '8px', lineHeight: '1.5' } },
            universe.weekly_last.leader
              ? t('obs.event.lastWeek', { title: L(universe.weekly_last, 'title'), winner: universe.weekly_last.leader.name })
              : t('obs.event.lastWeekNoWinner', { title: L(universe.weekly_last, 'title') })) : null,
          h('button', { class: 'btn btn-sm btn-ghost', style: { marginTop: '8px' }, onClick: () => app.go('#/arena?tab=events') }, t('obs.openArena')),
        ),
      ),
    ),
    quickGrid,
    seasonBanner,
  ));

  // ── Live hero renderer ────────────────────────────────────────────────
  let renderer = null;
  let demoTimer = null;
  let offActivity = null;
  let offPresence = null;
  try {
    renderer = new NdimRenderer(heroCanvas, { autoRotate: true });
    if (renderer.ok) {
      renderer.setPuzzle(featured, featured.palette || DEFAULT_PALETTE, app.activeSkinColors || null);
      const eng = renderer.engine;
      const gens = [];
      try {
        // Pick a handful of valid outer-face moves for the idle animation.
        const tokens = [];
        if (eng.family === 'mosaic') {
          const n = eng.mosaicSize;
          for (let y = 0; y < (eng.topology === 'plane' ? n - 1 : n); y++) for (let x = 0; x < (eng.topology === 'plane' ? n - 1 : n); x++) tokens.push(`B(${x},${y})${(x + y) % 2 ? '+' : '-'}`);
        } else if (eng.dim === 3) {
          tokens.push('R', "U'", 'F', "L'", 'D', "B'", 'R2', 'U2');
        } else {
          const faces = ['R', 'L', 'U', 'D', 'F', 'B', 'A', 'K'];
          const planes = [];
          for (let b = 0; b < eng.dim; b++) for (let c = b + 1; c < eng.dim; c++) planes.push([b, c]);
          for (let i = 0; i < 8; i++) {
            const a = i % Math.min(4, eng.dim);
            const face = faces[a] || 'R';
            const pl = planes[(i * 3 + 1) % planes.length];
            const mod = i % 3 === 0 ? "'" : i % 3 === 1 ? '' : '2';
            tokens.push(`${face}(${String.fromCharCode(88 + pl[0])}${String.fromCharCode(88 + pl[1])})${mod}`);
          }
        }
        for (const tok of tokens) {
          try { const mvs = eng.parseToken(tok); if (mvs.length) gens.push({ token: tok, moves: mvs }); } catch { /* skip */ }
        }
      } catch { /* ignore */ }
      let gi = 0;
      if (gens.length) {
        demoTimer = setInterval(() => {
          if (!renderer || !renderer.ok) return;
          const g = gens[(gi * 5 + 1) % gens.length];
          gi++;
          try {
            const mv = g.moves[0];
            const prev = renderer.state;
            const next = eng.applyMove(prev, mv);
            renderer.animateMove(mv, prev, next, 560);
          } catch { /* ignore */ }
        }, 1900);
      }
    }
  } catch { /* WebGL unavailable — hero still renders without canvas */ }

  offActivity = app.on('activity', renderActivity);
  offPresence = app.on('presence', renderOnline);

  return () => {
    if (demoTimer) clearInterval(demoTimer);
    if (offActivity) offActivity();
    if (offPresence) offPresence();
    try { renderer?.destroy(); } catch { /* noop */ }
  };
}
