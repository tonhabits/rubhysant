// Explorer Profile — identity, season rewards, achievements, inventory and settings.

import { api } from '../api.js';
import { app, puzzleById } from '../store.js';
import { t, L, getLang, toggleLang } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, sigil, clear, esc, confirmDialog } from '../ui.js';
import { sound } from '../audio.js';

const KIND_LABEL = { skin: 'Skin', skyline: 'Langit', soundscape: 'Suara', pack: 'Paket', template: 'Template' };

export async function renderProfile(view) {
  let me = app.me;
  try {
    me = await api.get('/me');
    app.me = me;
    app.user = me.user;
    app.updateChrome();
  } catch { /* use cached */ }
  const user = me.user;
  const season = me.season || {};
  const owned = me.owned_items || [];
  const achDefs = me.achievement_defs || [];
  const unlocked = new Set(user.achievements || []);
  const en = getLang() === 'en';

  // ── Head ──────────────────────────────────────────────────────────────
  const xpPct = Math.max(0, Math.min(100, ((user.xp_for_next - user.xp_to_next) / Math.max(1, user.xp_for_next)) * 100));
  const head = h('section', { class: 'card profile-head fade-up' },
    h('span', { class: 'sigil lg', html: sigil(user.username || user.id) }),
    h('div', { style: { flex: '1', minWidth: '0' } },
      h('div', { class: 'row wrap', style: { marginBottom: '4px' } },
        h('h1', { class: 'profile-name', style: { margin: 0 } }, user.display_name),
        user.is_guest ? h('span', { class: 'chip amber' }, 'Tamu') : null,
        h('span', { class: 'chip cyan' }, `Lv ${user.level}`),
      ),
      h('div', { class: 'profile-title' }, `${user.title} · ${user.rank}`),
      h('p', { class: 'profile-bio' }, user.bio || '—'),
      h('div', { class: 'row wrap', style: { marginTop: '10px' } },
        h('span', { class: 'chip amber', html: `${icon('gem')} ${fmtNum(user.credits)} ${t('common.credits')}` }),
        h('span', { class: 'chip', html: `${icon('bolt')} ${fmtNum(user.xp)} XP` }),
        h('span', { class: 'chip', html: `${icon('clock')} ${en ? 'joined' : 'bergabung'} ${timeAgo(user.created_at)}` }),
        h('span', { class: 'chip', html: `${icon('user')} @${user.username}` }),
      ),
      h('div', { style: { marginTop: '12px', maxWidth: '460px' } },
        h('div', { class: 'progress' }, h('i', { style: { width: `${xpPct}%` } })),
        h('div', { class: 'small muted', style: { marginTop: '5px' } }, `${fmtNum(user.xp)} / ${fmtNum(user.xp_for_next)} XP · ${fmtNum(user.xp_to_next)} XP ${en ? 'to next level' : 'lagi ke level berikutnya'}`),
      ),
    ),
    h('div', { class: 'col', style: { alignItems: 'flex-end' } },
      h('button', { class: 'btn btn-sm', onClick: openEdit }, `${icon('edit')}<span>${t('profile.edit')}</span>`),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: () => { sound.click(); app.go('#/bazaar'); } }, `${icon('bag')}<span>Bazaar</span>`),
      h('button', { class: 'btn btn-sm btn-danger', onClick: async () => { const ok = await confirmDialog('Keluar dari akun?', 'Kamu perlu masuk lagi untuk melanjutkan progres.', 'Keluar', true); if (ok) logout(); } }, `${icon('logout')}<span>${t('profile.logout')}</span>`),
    ),
  );

  // ── Stats ─────────────────────────────────────────────────────────────
  const bestEntries = Object.entries(user.stats?.best || {}).sort((a, b) => a[1] - b[1]);
  const statGrid = h('div', { class: 'stat-grid stagger', style: { marginBottom: '16px' } },
    h('div', { class: 'stat-card', style: { '--sc': 'var(--green)' } }, h('b', {}, fmtNum(user.stats?.solves || 0)), h('small', {}, 'Penaklukan')),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--cyan)' } }, h('b', {}, fmtNum(user.stats?.total_moves || 0)), h('small', {}, 'Total langkah')),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--violet)' } }, h('b', {}, fmtTime(user.stats?.total_time_ms || 0)), h('small', {}, 'Total waktu')),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--amber)' } }, h('b', {}, `${unlocked.size}/${achDefs.length}`), h('small', {}, 'Pencapaian')),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--magenta)' } }, h('b', {}, String(owned.length)), h('small', {}, 'Koleksi')),
    h('div', { class: 'stat-card', style: { '--sc': 'var(--cyan)' } }, h('b', {}, String(Object.keys(user.progress || {}).length)), h('small', {}, 'Ujian tuntas')),
  );

  // ── Season tiers ──────────────────────────────────────────────────────
  const tiers = season.tiers || [];
  const tierList = h('div', { class: 'col', style: { gap: '8px' } });
  for (const tier of tiers) {
    const canClaim = tier.unlocked && !tier.claimed;
    tierList.appendChild(h('div', { class: 'challenge-row', style: tier.unlocked ? { borderColor: 'rgba(94,242,255,0.3)' } : {} },
      h('span', { class: 'cr-ico', html: icon(tier.claimed ? 'check' : tier.unlocked ? 'gem' : 'lock') }),
      h('div', { class: 'cr-main' },
        h('b', {}, `Tier ${tier.tier} — ${tier.reward_label || tier.reward_kind}`),
        h('small', {}, `${fmtNum(tier.xp_required)} XP musim · +${tier.credits} ${t('common.credits')}${tier.reward_kind === 'skin' ? ' · skin eksklusif' : tier.reward_kind === 'title' ? ' · gelar eksklusif' : ''}`),
      ),
      tier.claimed
        ? h('span', { class: 'chip green' }, 'Diklaim')
        : canClaim
          ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => claimTier(tier.tier) }, 'Klaim')
          : h('span', { class: 'chip' }, tier.unlocked ? 'Terbuka' : 'Terkunci'),
    ));
  }
  const seasonCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('obs.season')), h('h3', {}, L(season, 'title'))),
      h('span', { class: 'chip amber' }, `${season.days_left ?? 0} ${en ? 'days left' : 'hari lagi'}`),
    ),
    h('p', { class: 'muted small', style: { marginTop: '0' } }, L(season, 'description') || 'Kumpulkan XP musim untuk membuka hadiah tier.'),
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
  if (!owned.length) invGrid.appendChild(h('div', { class: 'small muted' }, 'Belum ada item. Kunjungi Bazaar.'));
  for (const item of owned) {
    const eq = user.equipped || {};
    const isEq = eq.skin === item.id || eq.skyline === item.id || eq.soundscape === item.id;
    const canEquip = ['skin', 'skyline', 'soundscape'].includes(item.kind);
    invGrid.appendChild(h('div', { class: `inv-item ${isEq ? 'equipped' : ''}` },
      h('b', {}, item.name),
      h('small', {}, KIND_LABEL[item.kind] || item.kind),
      canEquip ? h('button', { class: 'btn btn-sm btn-ghost', style: { marginTop: '6px', padding: '4px 8px' }, onClick: () => equip(item) }, isEq ? t('common.equipped') : t('common.equip')) : null,
    ));
  }
  const invCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'INVENTORY'), h('h3', {}, t('profile.inventory'))),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: () => app.go('#/bazaar') }, 'Bazaar →'),
    ),
    invGrid,
  );

  // ── Best times ────────────────────────────────────────────────────────
  const bestCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'RECORDS'), h('h3', {}, 'Waktu Terbaik')),
    ),
    bestEntries.length
      ? h('div', {}, ...bestEntries.slice(0, 12).map(([pid, ms]) => {
          const p = puzzleById(pid);
          return h('div', { class: 'kv' },
            h('span', {}, p ? `${p.dim}D · ${L(p, 'name')}` : pid),
            h('span', { style: { color: 'var(--cyan)' } }, fmtTime(ms)),
          );
        }))
      : h('div', { class: 'small muted' }, 'Belum ada rekor. Mainkan puzzle pertamamu!'),
  );

  // ── Settings ──────────────────────────────────────────────────────────
  const soundBtn = h('button', { class: 'btn btn-sm', onClick: () => { sound.setEnabled(!sound.enabled); soundBtn.textContent = sound.enabled ? 'Suara: Nyala' : 'Suara: Mati'; if (sound.enabled) sound.click(); } }, sound.enabled ? 'Suara: Nyala' : 'Suara: Mati');
  const langBtn = h('button', { class: 'btn btn-sm', onClick: () => { toggleLang(); } }, getLang() === 'en' ? 'Bahasa: English' : 'Bahasa: Indonesia');
  const autoBtn = h('button', { class: 'btn btn-sm', onClick: () => { app.prefs.autoRotate = app.prefs.autoRotate === false; autoBtn.textContent = app.prefs.autoRotate === false ? 'Putar Otomatis: Mati' : 'Putar Otomatis: Nyala'; } }, app.prefs.autoRotate === false ? 'Putar Otomatis: Mati' : 'Putar Otomatis: Nyala');
  const settingsCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'SETTINGS'), h('h3', {}, t('profile.settings'))),
    ),
    h('div', { class: 'row wrap' }, soundBtn, langBtn, autoBtn),
    h('div', { class: 'divider' }),
    h('div', { class: 'kv' }, h('span', {}, 'Server'), h('span', {}, location.host)),
    h('div', { class: 'kv' }, h('span', {}, 'Versi'), h('span', {}, 'RUBHYSANT v0.1.0')),
    h('div', { class: 'kv' }, h('span', {}, 'Akun'), h('span', {}, user.is_guest ? 'Tamu sementara' : 'Terdaftar')),
  );

  clear(view);
  view.appendChild(head);
  view.appendChild(statGrid);
  view.appendChild(h('div', { class: 'profile-grid' },
    h('div', { class: 'col' }, seasonCard, achCard),
    h('div', { class: 'col' }, invCard, bestCard, settingsCard),
  ));

  // ── Actions ───────────────────────────────────────────────────────────
  async function claimTier(tierNo) {
    try {
      const res = await api.post('/season/claim', { tier: tierNo });
      app.me.user = res.user;
      app.user = res.user;
      app.me.season = res.season;
      app.updateChrome();
      toast('Hadiah diklaim', res.tier.reward_label || `Tier ${tierNo}`, 'reward');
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
    const nameIn = h('input', { type: 'text', value: user.display_name, 'aria-label': 'Nama tampilan', maxlength: '24' });
    const titleIn = h('input', { type: 'text', value: user.title, 'aria-label': 'Gelar', maxlength: '40' });
    const bioIn = h('textarea', { 'aria-label': 'Bio', maxlength: '240' });
    bioIn.value = user.bio || '';
    openModal({
      title: t('profile.edit'),
      body: h('div', {},
        h('div', { class: 'field' }, h('label', {}, 'Nama tampilan'), nameIn),
        h('div', { class: 'field' }, h('label', {}, 'Gelar'), titleIn),
        h('div', { class: 'field' }, h('label', {}, 'Bio'), bioIn),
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
