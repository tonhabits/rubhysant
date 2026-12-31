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
  try { runLog = await api.get('/me/runs?limit=8'); } catch { /* keep the empty log */ }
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
  const historyRows = (runLog.runs || []).map((r) => {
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
    h('div', { class: 'col' }, invCard, historyCard, bestCard, settingsCard),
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
