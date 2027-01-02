// Explorer Profile — identity, season rewards, achievements, inventory and settings.

import { api } from '../api.js';
import { app, puzzleById } from '../store.js';
import { t, L, getLang, toggleLang, rankText, titleText } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, sigil, clear, esc, confirmDialog } from '../ui.js';
import { sound } from '../audio.js';

const KIND_KEY = { skin: 'bazaar.kind.skin', skyline: 'bazaar.kind.skyline', soundscape: 'bazaar.kind.soundscape', pack: 'bazaar.kind.pack', template: 'bazaar.kind.template' };

export async function renderProfile(view) {
  let me = app.me;
  try {
    me = await api.get('/me');
    app.me = me;
    app.user = me.user;
    app.updateChrome();
  } catch { /* use cached */ }
  const user = me.user;
  // The attempt log is optional: a Profile that cannot read it still renders.
  let runLog = { runs: [], total: 0, counted: 0 };
  try { runLog = await api.get('/me/runs?limit=50'); } catch { /* keep the empty log */ }
  const season = me.season || {};
  const owned = me.owned_items || [];
  const achDefs = me.achievement_defs || [];
  const unlocked = new Set(user.achievements || []);

  // ── Head ──────────────────────────────────────────────────────────────
  const xpPct = Math.max(0, Math.min(100, ((user.xp_for_next - user.xp_to_next) / Math.max(1, user.xp_for_next)) * 100));
  const head = h('section', { class: 'card profile-head fade-up' },
    h('span', { class: 'sigil lg', html: sigil(user.username || user.id) }),
    h('div', { style: { flex: '1', minWidth: '0' } },
      h('div', { class: 'row wrap', style: { marginBottom: '4px' } },
        h('h1', { class: 'profile-name', style: { margin: 0 } }, user.display_name),
        user.is_guest ? h('span', { class: 'chip amber' }, t('profile.guest')) : null,
        h('span', { class: 'chip cyan' }, `Lv ${user.level}`),
      ),
      h('div', { class: 'profile-title' }, `${titleText(user)} · ${rankText(user)}`),
      h('p', { class: 'profile-bio' }, user.bio || '—'),
      h('div', { class: 'row wrap', style: { marginTop: '10px' } },
        h('span', { class: 'chip amber', html: `${icon('gem')} ${fmtNum(user.credits)} ${t('common.credits')}` }),
        h('span', { class: 'chip', html: `${icon('bolt')} ${fmtNum(user.xp)} XP` }),
        h('span', { class: 'chip', html: `${icon('clock')} ${t('profile.joined', { when: timeAgo(user.created_at) })}` }),
        h('span', { class: 'chip', html: `${icon('user')} @${user.username}` }),
      ),
      h('div', { style: { marginTop: '12px', maxWidth: '460px' } },
        h('div', { class: 'progress' }, h('i', { style: { width: `${xpPct}%` } })),
        h('div', { class: 'small muted', style: { marginTop: '5px' } }, `${fmtNum(user.xp)} / ${fmtNum(user.xp_for_next)} XP · ${t('profile.toNext', { xp: fmtNum(user.xp_to_next) })}`),
      ),
    ),
    h('div', { class: 'col', style: { alignItems: 'flex-end' } },
      h('button', { class: 'btn btn-sm', onClick: openEdit }, `${icon('edit')}<span>${t('profile.edit')}</span>`),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: () => { sound.click(); app.go('#/bazaar'); } }, `${icon('bag')}<span>Bazaar</span>`),
      h('button', { class: 'btn btn-sm btn-danger', onClick: async () => { const ok = await confirmDialog(t('profile.logoutTitle'), t('profile.logoutBody'), t('profile.logout'), true); if (ok) logout(); } }, `${icon('logout')}<span>${t('profile.logout')}</span>`),
    ),
  );

  // ── Stats ─────────────────────────────────────────────────────────────
  const bestEntries = Object.entries(user.stats?.best || {}).sort((a, b) => a[1] - b[1]);
  const statGrid = h('div', { class: 'stat-grid stagger', style: { marginBottom: '16px' } },
    h('div', { class: 'stat-card', style: { '--sc': 'var(--green)' } }, h('b', {}, fmtNum(user.stats?.solves || 0)), h('small', {}, t('profile.stat.solves'))),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--cyan)' } }, h('b', {}, fmtNum(user.stats?.total_moves || 0)), h('small', {}, t('profile.stat.moves'))),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--violet)' } }, h('b', {}, fmtTime(user.stats?.total_time_ms || 0)), h('small', {}, t('profile.stat.time'))),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--amber)' } }, h('b', {}, `${unlocked.size}/${achDefs.length}`), h('small', {}, t('profile.stat.achievements'))),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--magenta)' } }, h('b', {}, String(owned.length)), h('small', {}, t('profile.stat.collection'))),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--cyan)' } }, h('b', {}, String(Object.keys(user.progress || {}).length)), h('small', {}, t('profile.stat.trials'))),
  );

  // ── Season tiers ──────────────────────────────────────────────────────
  const tiers = season.tiers || [];
  const tierList = h('div', { class: 'col', style: { gap: '8px' } });
  for (const tier of tiers) {
    const canClaim = tier.unlocked && !tier.claimed;
    tierList.appendChild(h('div', { class: 'challenge-row', style: tier.unlocked ? { borderColor: 'rgba(94,242,255,0.3)' } : {} },
      h('span', { class: 'cr-ico', html: icon(tier.claimed ? 'check' : tier.unlocked ? 'gem' : 'lock') }),
      h('div', { class: 'cr-main' },
        h('b', {}, t('profile.tier', { n: tier.tier, reward: tier.reward_label || tier.reward_kind })),
        h('small', {}, t('profile.tier.need', { xp: fmtNum(tier.xp_required), credits: tier.credits, creditsLabel: t('common.credits') }) + (tier.reward_kind === 'skin' ? t('profile.tier.exclusiveSkin') : tier.reward_kind === 'title' ? t('profile.tier.exclusiveTitle') : '')),
      ),
      tier.claimed
        ? h('span', { class: 'chip green' }, t('profile.tier.claimed'))
        : canClaim
          ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => claimTier(tier.tier) }, t('profile.tier.claim'))
          : h('span', { class: 'chip' }, tier.unlocked ? t('profile.tier.unlocked') : t('profile.tier.locked')),
    ));
  }
  const seasonCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('obs.season')), h('h3', {}, L(season, 'title'))),
      h('span', { class: 'chip amber' }, t('profile.daysLeft', { n: season.days_left ?? 0 })),
    ),
    h('p', { class: 'muted small', style: { marginTop: '0' } }, L(season, 'description') || t('profile.seasonFallback')),
    h('div', { class: 'progress', style: { marginBottom: '12px' } }, h('i', { style: { width: `${Math.min(100, ((season.xp || 0) / Math.max(1, tiers[tiers.length - 1]?.xp_required || 1)) * 100)}%` } })),
    tierList,
  );

  // ── Achievements ──────────────────────────────────────────────────────
  const badgeGrid = h('div', { class: 'badge-grid' },
    ...achDefs.map((a) => {
      const has = unlocked.has(a.id);
      return h('div', { class: `badge ${has ? '' : 'locked'}`, title: L(a, 'desc') },
        h('span', { class: 'b-ico', html: icon(a.icon || 'star') }),
        h('div', {}, h('b', {}, L(a, 'name')), h('small', {}, `${L(a, 'desc')} · +${a.xp} XP`)),
      );
    }),
  );
  const achCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'ACHIEVEMENTS'), h('h3', {}, t('profile.badges'))),
      h('span', { class: 'chip amber' }, `${unlocked.size}/${achDefs.length}`),
    ),
    badgeGrid,
  );

  // ── Inventory ─────────────────────────────────────────────────────────
  const invGrid = h('div', { class: 'inv-grid' });
  if (!owned.length) invGrid.appendChild(h('div', { class: 'small muted' }, t('profile.inv.empty')));
  for (const item of owned) {
    const eq = user.equipped || {};
    const isEq = eq.skin === item.id || eq.skyline === item.id || eq.soundscape === item.id;
    const canEquip = ['skin', 'skyline', 'soundscape'].includes(item.kind);
    const kindLabel = KIND_KEY[item.kind] ? t(KIND_KEY[item.kind]) : item.kind;
    invGrid.appendChild(h('div', { class: `inv-item ${isEq ? 'equipped' : ''}` },
      h('b', {}, item.name),
      h('small', {}, kindLabel),
      canEquip ? h('button', { class: 'btn btn-sm btn-ghost', style: { marginTop: '6px', padding: '4px 8px' }, onClick: () => equip(item) }, isEq ? t('common.equipped') : t('common.equip')) : null,
    ));
  }
  const invCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'INVENTORY'), h('h3', {}, t('profile.inventory'))),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: () => app.go('#/bazaar') }, t('profile.inv.bazaar')),
    ),
    invGrid,
  );

  // ── Best times ────────────────────────────────────────────────────────
  // A record list ordered by seconds could never be read: a 3x3 record at 1.8 s
  // always sorted above a 7x7 record at nine minutes, so the order said nothing
  // about a player's progress and never moved when a record was beaten, and the
  // twelve-row cut hid the rest. The list now follows the catalogue (2D to 7D),
  // shows every record, and the header counts how many boards hold one at all -
  // the gap a record table cannot show by listing only the records you have.
  const catalogPuzzles = app.catalog?.puzzles || [];
  const catalogIndex = new Map(catalogPuzzles.map((p, i) => [p.id, i]));
  const recordOrder = (pid) => (catalogIndex.has(pid) ? catalogIndex.get(pid) : Number.MAX_SAFE_INTEGER);
  const recordEntries = bestEntries.slice().sort((a, b) => recordOrder(a[0]) - recordOrder(b[0]));
  const bestCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'RECORDS'), h('h3', {}, t('profile.records'))),
      (recordEntries.length ? h('span', { class: 'chip cyan' }, t('profile.records.count', { n: recordEntries.length, total: catalogPuzzles.length || recordEntries.length })) : null),
    ),
    recordEntries.length
      ? h('div', {}, ...recordEntries.map(([pid, ms]) => {
          const p = puzzleById(pid);
          const boardName = p ? L(p, 'name') : pid;
          return h('div', { class: 'kv' },
            h('span', {}, p ? `${p.dim}D · ${boardName}` : pid),
            h('span', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } },
              h('span', { style: { color: 'var(--cyan)' } }, fmtTime(ms)),
              // The one thing a record is good for: trying to beat it. The board
              // it was set on is now a click away, named for a screen reader.
              h('button', { class: 'btn btn-sm btn-soft', 'aria-label': `${t('profile.records.beat')}: ${boardName}`, onClick: () => { sound.click(); app.go(`#/play/${pid}`); } }, `${icon('play')}<span>${t('profile.records.beat')}</span>`),
            ),
          );
        }))
      : h('div', { class: 'small muted' }, t('profile.records.empty')),
  );

  // ── Attempt history ───────────────────────────────────────────────────
  // The result card is the only place a practice lap was ever explained; after
  // that the run disappeared, because `stats.best` keeps records only. The log
  // shows the last attempts with the server's own verdict on each one.
  const MODE_KEY = { free: 'profile.history.mode.free', daily: 'profile.history.mode.daily', trial: 'profile.history.mode.trial', event: 'profile.history.mode.event', expedition: 'profile.history.mode.expedition', room: 'profile.history.mode.room' };
  const historyRows = (runLog.runs || []).slice(0, 8).map((r) => {
    const p = puzzleById(r.puzzle_id);
    const chips = [];
    if (r.assisted) chips.push(h('span', { class: 'chip magenta' }, t('play.assisted')));
    else if (!r.paced) chips.push(h('span', { class: 'chip amber' }, t('play.notPaced')));
    if (!r.recorded) chips.push(h('span', { class: 'chip amber' }, t('play.notRecorded')));
    if (!chips.length) chips.push(h('span', { class: 'chip green' }, t('profile.history.counted')));
    return h('div', { class: 'kv' },
      h('span', {}, `${p ? `${p.dim}D · ${L(p, 'name')}` : r.puzzle_id} · ${MODE_KEY[r.mode] ? t(MODE_KEY[r.mode]) : r.mode}`),
      h('span', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } },
        ...chips,
        h('span', { style: { color: 'var(--cyan)' } }, fmtTime(r.time_ms)),
        h('span', { class: 'small muted' }, timeAgo(r.created_at)),
        h('button', { class: 'btn btn-sm btn-soft', 'aria-label': `${t('play.replay')}: ${p ? L(p, 'name') : r.puzzle_id}`, onClick: () => app.go(`#/play/${r.puzzle_id}?replay=${encodeURIComponent(r.id)}`) }, `${icon('play')}<span>${t('play.replay')}</span>`),
      ),
    );
  });
  const historyCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'HISTORY'), h('h3', {}, t('profile.history'))),
      (runLog.total ? h('span', { class: 'chip' }, t('profile.history.total', { n: fmtNum(runLog.total), counted: fmtNum(runLog.counted || 0) })) : null),
    ),
    historyRows.length ? h('div', {}, ...historyRows) : h('div', { class: 'small muted' }, t('profile.history.empty')),
  );

  // ── Practice stats across sessions ────────────────────────────────────
  // The history card shows single attempts; the practice card groups the last
  // 50 attempts by puzzle so a player can see whether they are actually getting
  // faster: best time, rolling average of the last five, live TPS (moves per
  // second of solve time), trend against the previous five, and a sparkline of
  // the recent attempts. Every run counts here — practice laps included — so
  // the numbers describe training, not only records.
  const practiceMap = new Map();
  for (const r of runLog.runs || []) {
    if (!practiceMap.has(r.puzzle_id)) practiceMap.set(r.puzzle_id, []);
    practiceMap.get(r.puzzle_id).push(r);
  }
  const practiceStats = [...practiceMap.entries()].map(([pid, runs]) => {
    const times = runs.map((r) => Number(r.time_ms) || 0).filter((ms) => ms > 0);
    const moves = runs.reduce((sum, r) => sum + (Number(r.moves) || 0), 0);
    const totalMs = times.reduce((sum, ms) => sum + ms, 0);
    const bestMs = times.length ? Math.min(...times) : 0;
    const last5 = times.slice(0, 5);
    const avg5 = last5.length ? last5.reduce((sum, ms) => sum + ms, 0) / last5.length : 0;
    const prev = times.slice(5, 10);
    const prevAvg = prev.length ? prev.reduce((sum, ms) => sum + ms, 0) / prev.length : 0;
    const trend = prev.length ? avg5 - prevAvg : null;
    const tps = totalMs > 0 ? moves / (totalMs / 1000) : 0;
    const lastAt = Math.max(...runs.map((r) => Number(r.created_at) || 0));
    return { pid, runs, count: runs.length, bestMs, avg5, trend, tps, recent: times.slice(0, 12).reverse(), lastAt };
  }).sort((a, b) => b.lastAt - a.lastAt || recordOrder(a.pid) - recordOrder(b.pid));

  const sparkSvg = (s) => {
    const W = 84, H = 22, n = s.recent.length, gap = 2;
    const lo = Math.min(...s.recent), hi = Math.max(...s.recent);
    const span = Math.max(1, hi - lo);
    const bw = Math.max(2, (W - gap * Math.max(0, n - 1)) / n);
    const bars = s.recent.map((ms, i) => {
      const hgt = n === 1 ? 12 : 4 + Math.round(((ms - lo) / span) * (H - 6));
      const x = i * (bw + gap);
      const op = (0.4 + 0.6 * ((i + 1) / n)).toFixed(2);
      return `<rect x="${x.toFixed(1)}" y="${(H - hgt).toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt}" rx="1.5" fill="currentColor" opacity="${op}"/>`;
    }).join('');
    const label = t('profile.practice.sparkAria', { n: String(n), best: fmtTime(s.bestMs), last: fmtTime(s.recent[n - 1]) });
    return `<svg class="practice-spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" style="color:var(--cyan);flex:0 0 auto">${bars}</svg>`;
  };

  const practiceRows = practiceStats.map((s) => {
    const p = puzzleById(s.pid);
    const boardName = p ? L(p, 'name') : s.pid;
    const trendChip = s.trend !== null && Math.abs(s.trend) >= 10
      ? h('span', { class: 'chip ' + (s.trend < 0 ? 'green' : 'amber') },
          t(s.trend < 0 ? 'profile.practice.faster' : 'profile.practice.slower', { delta: fmtTime(Math.abs(s.trend)) }))
      : null;
    return h('div', { class: 'kv', 'data-practice-row': s.pid, style: { alignItems: 'center', gap: '8px' } },
      h('span', {}, `${p ? `${p.dim}D · ${boardName}` : s.pid} · ${t('profile.practice.sessions', { n: fmtNum(s.count) })}`),
      h('span', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } },
        h('span', { class: 'chip' }, t('profile.practice.best', { time: fmtTime(s.bestMs) })),
        h('span', { class: 'chip cyan' }, t('profile.practice.avg5', { time: fmtTime(s.avg5) })),
        h('span', { class: 'chip violet', 'data-practice-tps': s.tps.toFixed(2) }, t('profile.practice.tps', { tps: s.tps.toFixed(2) })),
        trendChip,
        sparkSvg(s),
      ),
    );
  });
  const practiceCard = h('div', { class: 'card pad', 'data-practice-stats': '1' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'PRACTICE'), h('h3', {}, t('profile.practice'))),
      (practiceStats.length ? h('span', { class: 'chip cyan' }, t('profile.practice.count', { n: fmtNum(practiceStats.length) })) : null),
    ),
    practiceRows.length ? h('div', {}, ...practiceRows) : h('div', { class: 'small muted' }, t('profile.practice.empty')),
  );

  // ── Settings ──────────────────────────────────────────────────────────
  const soundLabel = () => t(sound.enabled ? 'profile.settings.soundOn' : 'profile.settings.soundOff');
  const autoLabel = () => t(app.prefs.autoRotate === false ? 'profile.settings.autoOff' : 'profile.settings.autoOn');
  const langLabel = () => t(getLang() === 'en' ? 'profile.settings.langEn' : 'profile.settings.langId');
  const soundBtn = h('button', { class: 'btn btn-sm', 'aria-pressed': String(!!sound.enabled), onClick: () => { sound.setEnabled(!sound.enabled); soundBtn.textContent = soundLabel(); soundBtn.setAttribute('aria-pressed', String(!!sound.enabled)); if (sound.enabled) sound.click(); } }, soundLabel());
  const langBtn = h('button', { class: 'btn btn-sm', onClick: () => { toggleLang(); } }, langLabel());
  const autoBtn = h('button', { class: 'btn btn-sm', 'aria-pressed': String(app.prefs.autoRotate !== false), onClick: () => { app.prefs.autoRotate = app.prefs.autoRotate === false; autoBtn.textContent = autoLabel(); autoBtn.setAttribute('aria-pressed', String(app.prefs.autoRotate !== false)); } }, autoLabel());
  const settingsCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'SETTINGS'), h('h3', {}, t('profile.settings'))),
    ),
    h('div', { class: 'row wrap' }, soundBtn, langBtn, autoBtn),
    h('div', { class: 'divider' }),
    h('div', { class: 'kv' }, h('span', {}, t('profile.settings.server')), h('span', {}, location.host)),
    h('div', { class: 'kv' }, h('span', {}, t('profile.settings.version')), h('span', {}, 'RUBHYSANT v' + (app.version || '?'))),
    h('div', { class: 'kv' }, h('span', {}, t('profile.settings.account')), h('span', {}, user.is_guest ? t('profile.settings.guestSession') : t('profile.settings.registered'))),
  );

  clear(view);
  view.appendChild(head);
  view.appendChild(statGrid);
  view.appendChild(h('div', { class: 'profile-grid' },
    h('div', { class: 'col' }, seasonCard, achCard),
    h('div', { class: 'col' }, invCard, practiceCard, historyCard, bestCard, settingsCard),
  ));

  // ── Actions ───────────────────────────────────────────────────────────
  async function claimTier(tierNo) {
    try {
      const res = await api.post('/season/claim', { tier: tierNo });
      app.me.user = res.user;
      app.user = res.user;
      app.me.season = res.season;
      app.updateChrome();
      toast(t('profile.toast.claimed'), res.tier.reward_label || t('profile.tierLabel', { n: tierNo }), 'reward');
      sound.reward();
      await app.refreshMe().catch(() => {});
      await renderProfile(view);
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  async function equip(item) {
    try {
      const res = await api.post(`/market/${item.id}/equip`);
      app.me.user = res.user;
      app.user = res.user;
      app.applyTheme();
      app.updateChrome();
      toast(t('common.equipped'), item.name, 'success');
      sound.click();
      await app.refreshMe().catch(() => {});
      await renderProfile(view);
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  function openEdit() {
    const nameIn = h('input', { type: 'text', value: user.display_name, 'aria-label': t('profile.edit.name'), maxlength: '24' });
    const titleIn = h('input', { type: 'text', value: user.title, 'aria-label': t('profile.edit.title'), maxlength: '40' });
    const bioIn = h('textarea', { 'aria-label': t('profile.edit.bio'), maxlength: '240' });
    bioIn.value = user.bio || '';
    openModal({
      title: t('profile.edit'),
      body: h('div', {},
        h('div', { class: 'field' }, h('label', {}, t('profile.edit.name')), nameIn),
        h('div', { class: 'field' }, h('label', {}, t('profile.edit.title')), titleIn),
        h('div', { class: 'field' }, h('label', {}, t('profile.edit.bio')), bioIn),
      ),
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        { label: t('common.save'), kind: 'btn-primary', onClick: async (close) => {
          try {
            const res = await api.patch('/me', { display_name: nameIn.value.trim(), title: titleIn.value.trim(), bio: bioIn.value.trim() });
            app.me.user = res.user;
            app.user = res.user;
            app.updateChrome();
            toast(t('toast.saved'), res.user.display_name, 'success');
            close();
            await app.refreshMe().catch(() => {});
            await renderProfile(view);
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } },
      ],
    });
  }

  function logout() {
    api.setToken(null);
    app.user = null;
    app.me = null;
    try { app.ws?.close(); } catch { /* noop */ }
    location.hash = '';
    location.reload();
  }

  return () => {};
}
