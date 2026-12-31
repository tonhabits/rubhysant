// Bazaar — skins, skylines, soundscapes, packs and templates by explorers.

import { api } from '../api.js';
import { app, DEFAULT_PALETTE } from '../store.js';
import { t, L, getLang } from '../i18n.js';
import { h, icon, toast, openModal, fmtNum, timeAgo, clear, esc, wireTablist } from '../ui.js';
import { sound } from '../audio.js';

// Kinds hold dictionary keys, not labels: a translated-at-import table would
// freeze the language on the next toggle.
const KINDS = ['skin', 'skyline', 'soundscape', 'pack', 'template'];
const KIND_ICON = { skin: 'palette', skyline: 'sparkles', soundscape: 'volume', pack: 'gem', template: 'layers' };

export async function renderBazaar(view, param, query) {
  let category = query.category || 'all';
  let search = '';
  let sort = 'popular';
  let mineOnly = false;
  let data = null;
  let disposed = false;

  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'row wrap', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
      h('div', { style: { maxWidth: '680px' } },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'BAZAAR'),
        h('h1', { style: { marginBottom: '6px' } }, t('bazaar.title')),
        h('p', { class: 'muted', style: { margin: 0, fontSize: '13.5px' } }, t('bazaar.lead')),
      ),
      h('div', { class: 'row wrap' },
        h('span', { class: 'chip amber', html: `${icon('gem')} ${fmtNum(app.user?.credits || 0)} ${t('common.credits')}` }),
        h('button', { class: 'btn btn-sm btn-primary', onClick: openPublish }, `${icon('plus')}<span>${t('bazaar.publish')}</span>`),
      ),
    ),
  );

  const filtersEl = h('div', { class: 'row wrap', style: { marginBottom: '12px' } });
  const gridEl = h('div', { class: 'market-grid', role: 'tabpanel', id: 'bazaar-panel' });
  const contentEl = h('div', {}, filtersEl, gridEl);

  // The category row filters the market grid below it, so it is a real tablist:
  // one labelled strip, tabs that report aria-selected (not a CSS class alone), a
  // roving tabindex and a panel that names the tab that opened it. The tabs are
  // built once and only their state is synced, so refreshing the filters after a
  // category change cannot steal the keyboard focus the player just moved.
  const CATS = ['all', 'skin', 'skyline', 'soundscape', 'pack', 'template'];
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('bazaar.catAria') });
  wireTablist(tabs);
  const catTabs = new Map();
  function syncCatTabs() {
    for (const c of CATS) {
      const b = catTabs.get(c);
      const on = category === c;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    }
    gridEl.setAttribute('aria-labelledby', 'bz-tab-' + category);
  }
  for (const c of CATS) {
    const btn = h('button', {
      class: 'tab',
      role: 'tab',
      id: 'bz-tab-' + c,
      'aria-controls': 'bazaar-panel',
      'aria-selected': 'false',
      tabindex: '-1',
      onClick: () => { category = c; sound.click(); syncCatTabs(); load(); },
    }, c === 'all' ? t('common.all') : t('bazaar.kind.' + c));
    catTabs.set(c, btn);
    tabs.appendChild(btn);
  }
  syncCatTabs();

  function renderFilters() {
    clear(filtersEl);
    syncCatTabs();
    const searchIn = h('input', { type: 'text', class: 'bz-search', 'aria-label': t('common.search'), placeholder: t('common.search'), style: { width: '190px' }, value: search, onInput: () => { search = searchIn.value; clearTimeout(searchTimer); searchTimer = setTimeout(load, 280); } });
    const sortSel = h('select', { class: 'bz-sort', 'aria-label': t('bazaar.sortAria'), style: { width: '150px' }, onChange: () => { sort = sortSel.value; load(); } },
      h('option', { value: 'popular', selected: sort === 'popular' }, t('bazaar.sort.popular')),
      h('option', { value: 'new', selected: sort === 'new' }, t('bazaar.sort.new')),
      h('option', { value: 'rating', selected: sort === 'rating' }, t('bazaar.sort.rating')),
      h('option', { value: 'price', selected: sort === 'price' }, t('bazaar.sort.price')),
    );
    const mineBtn = h('button', { class: `btn btn-sm ${mineOnly ? 'btn-soft' : ''}`, 'aria-pressed': String(mineOnly), onClick: () => { mineOnly = !mineOnly; renderFilters(); renderGrid(); } }, `${icon('bag')}<span>${t('bazaar.mine')}</span>`);
    filtersEl.append(tabs, searchIn, sortSel, mineBtn);
  }
  let searchTimer = null;

  async function load() {
    if (disposed) return;
    try {
      const qs = new URLSearchParams({ category, sort });
      if (search.trim()) qs.set('q', search.trim());
      data = await api.get(`/market?${qs.toString()}`);
      if (disposed) return;
      renderFilters();
      renderGrid();
    } catch (e) {
      clear(gridEl);
      gridEl.appendChild(h('div', { class: 'empty', style: { gridColumn: '1/-1' } }, h('b', {}, t('toast.error')), e.message || String(e)));
    }
  }

  function previewFor(item) {
    const p = item.payload || {};
    if (item.kind === 'skin' && Array.isArray(p.colors) && p.colors.length) {
      const sw = h('div', { class: 'mp-swatches' });
      for (let i = 0; i < 4; i++) sw.appendChild(h('i', { style: { background: p.colors[i % p.colors.length] } }));
      return h('div', { class: 'market-preview', style: { background: `radial-gradient(circle at 50% 40%, ${p.colors[0]}33, rgba(5,7,16,0.7) 70%)` } }, sw);
    }
    if (item.kind === 'skyline' && Array.isArray(p.gradient)) {
      const g = p.gradient;
      return h('div', { class: 'market-preview', style: { background: `linear-gradient(160deg, ${g[0] || '#04060f'}, ${g[1] || '#0a1226'} 50%, ${g[2] || '#101b3a'})` } },
        h('div', { class: 'mp-glyph', style: { color: p.accent || '#5ef2ff' } }, '✦'));
    }
    if (item.kind === 'soundscape') {
      return h('div', { class: 'market-preview', style: { background: 'radial-gradient(circle at 50% 40%, rgba(139,123,255,0.25), rgba(5,7,16,0.7) 70%)' } },
        h('div', { class: 'mp-glyph', style: { color: 'var(--violet)' } }, '♪'));
    }
    const ico = KIND_ICON[item.kind] || 'gem';
    return h('div', { class: 'market-preview', style: { background: 'radial-gradient(circle at 50% 40%, rgba(94,242,255,0.16), rgba(5,7,16,0.7) 70%)' } },
      h('div', { class: 'mp-glyph', style: { color: 'var(--cyan)', display: 'grid', placeItems: 'center' }, html: icon(ico) }));
  }

  function renderGrid() {
    clear(gridEl);
    let items = data?.items || [];
    if (mineOnly) items = items.filter((i) => i.owned);
    if (!items.length) {
      gridEl.appendChild(h('div', { class: 'empty', style: { gridColumn: '1/-1' } },
        h('b', {}, t(mineOnly ? 'bazaar.empty.mine.title' : 'bazaar.empty.none.title')),
        t(mineOnly ? 'bazaar.empty.mine.body' : 'bazaar.empty.none.body')));
      return;
    }
    for (const item of items) {
      const canEquip = ['skin', 'skyline', 'soundscape'].includes(item.kind);
      const rating = Number(item.rating || 0);
      const foot = h('div', { class: 'market-foot' });
      if (item.owned) {
        foot.appendChild(h('span', { class: 'price free' }, `${icon('check')} ${t('common.owned')}`));
        if (canEquip) {
          foot.appendChild(h('button', {
            class: `btn btn-sm ${item.equipped ? 'btn-soft' : ''}`,
            onClick: () => equip(item),
          }, item.equipped ? t('common.equipped') : t('common.equip')));
        }
      } else {
        foot.appendChild(h('span', { class: `price ${item.price === 0 ? 'free' : ''}` }, item.price === 0 ? t('common.free') : `${icon('gem')} ${fmtNum(item.price)}`));
        foot.appendChild(h('button', { class: 'btn btn-sm btn-primary', onClick: () => acquire(item) }, t('common.acquire')));
      }
      const card = h('div', { class: 'card hover market-card' },
        previewFor(item),
        h('div', { class: 'market-body' },
          h('div', { class: 'row', style: { justifyContent: 'space-between' } },
            h('h4', {}, item.name),
            h('span', { class: 'tag' }, KINDS.includes(item.kind) ? t('bazaar.kind.' + item.kind) : item.kind),
          ),
          h('p', {}, item.description),
          h('div', { class: 'market-meta' },
            h('span', {}, `${t('bazaar.by', { name: item.creator_name })}${item.official ? t('bazaar.official') : ''}`),
            h('span', { class: 'stars', title: `${rating} (${item.rating_count})` }, '★'.repeat(Math.round(rating)) + '☆'.repeat(Math.max(0, 5 - Math.round(rating)))),
          ),
          h('div', { class: 'market-meta' },
            h('span', {}, t('bazaar.downloads', { n: fmtNum(item.downloads) })),
            h('button', { class: 'btn btn-sm btn-ghost', style: { padding: '3px 7px' }, title: t('bazaar.rate'), onClick: () => rate(item) }, `★ ${rating || '—'}`),
          ),
          foot,
        ),
      );
      gridEl.appendChild(card);
    }
  }

  async function acquire(item) {
    try {
      const res = await api.post(`/market/${item.id}/acquire`);
      if (res.user) { app.me.user = res.user; app.user = res.user; }
      app.updateChrome();
      app.toastRewards({ rewards: { xp: 0, credits: 0 }, achievements: res.achievements || [] });
      toast(res.already_owned ? t('bazaar.alreadyOwned') : t('bazaar.acquired'), item.name, 'success');
      sound.reward();
      await app.refreshMe().catch(() => {});
      await load();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); sound.error(); }
  }

  async function equip(item) {
    try {
      const res = await api.post(`/market/${item.id}/equip`);
      if (res.user) { app.me.user = res.user; app.user = res.user; }
      app.applyTheme();
      app.updateChrome();
      toast(t('common.equipped'), item.name, 'success');
      sound.click();
      await app.refreshMe().catch(() => {});
      await load();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  function rate(item) {
    const stars = h('div', { class: 'row', style: { gap: '6px', fontSize: '26px', cursor: 'pointer' } });
    for (let i = 1; i <= 5; i++) {
      const b = h('button', { class: 'btn btn-ghost', 'aria-label': t('bazaar.rateStars', { n: i }), title: t('bazaar.rateStarsTitle', { n: i }), style: { fontSize: '24px', padding: '2px 6px', color: i <= (item.my_rating || 0) ? 'var(--amber)' : 'var(--muted)' }, onClick: async () => {
        try {
          await api.post(`/market/${item.id}/rate`, { stars: i });
          toast(t('bazaar.rated'), `${item.name}: ${'★'.repeat(i)}`, 'success');
          sound.click();
          close();
          await load();
        } catch (e) { toast(t('toast.error'), e.message, 'error'); }
      } }, '★');
      stars.appendChild(b);
    }
    const m = openModal({ title: t('bazaar.rateTitle', { name: item.name }), body: h('div', {}, h('p', { class: 'muted', style: { marginTop: '0' } }, t('bazaar.rateAsk')), stars) });
    const close = m.close;
  }

  function openPublish() {
    const kindSel = h('select', { 'aria-label': t('bazaar.f.kind') }, ...KINDS.map((k) => h('option', { value: k }, t('bazaar.kind.' + k))));
    const nameIn = h('input', { type: 'text', placeholder: t('bazaar.f.name'), 'aria-label': t('bazaar.f.name'), maxlength: '40' });
    const descIn = h('textarea', { placeholder: t('bazaar.f.descPh'), 'aria-label': t('bazaar.f.descShort'), maxlength: '300' });
    const priceIn = h('input', { type: 'number', min: '0', max: '10000', value: '40', 'aria-label': t('bazaar.f.price') });
    const tagsIn = h('input', { type: 'text', placeholder: 'tag1, tag2', 'aria-label': t('bazaar.f.tag') });
    const payloadBox = h('div', { style: { marginTop: '4px' } });

    const skinColors = ['#5ef2ff', '#8b7bff', '#ff4fd8', '#ffc857', '#6dffb0', '#ff8a3d'];
    const skyColors = ['#04060f', '#0a1226', '#101b3a'];
    const skyAccent = '#5ef2ff';
    const sndWave = h('select', { 'aria-label': t('bazaar.f.wave') }, h('option', { value: 'sine' }, 'sine'), h('option', { value: 'triangle' }, 'triangle'), h('option', { value: 'square' }, 'square'), h('option', { value: 'sawtooth' }, 'sawtooth'));
    const sndHz = h('input', { type: 'number', min: '110', max: '880', value: '392', 'aria-label': t('bazaar.f.hz') });
    const sndTempo = h('input', { type: 'number', min: '40', max: '200', value: '96', 'aria-label': t('bazaar.f.tempo') });
    const sndScale = h('input', { type: 'text', value: '0, 2, 4, 7, 9, 12, 14, 16', 'aria-label': t('bazaar.f.scale') });
    const tplPuzzle = h('select', { 'aria-label': t('bazaar.f.tplPuzzle') }, ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === 'cube-3' }, `${p.dim}D · ${L(p, 'name')}`)));
    const tplLen = h('input', { type: 'number', min: '1', max: '200', value: '20', 'aria-label': t('bazaar.f.scrambleLen') });
    const tplPar = h('input', { type: 'number', min: '1', max: '1000', value: '30', 'aria-label': t('bazaar.f.parMoves') });
    const tplNotes = h('input', { type: 'text', placeholder: t('bazaar.f.tplNotesPh'), 'aria-label': t('bazaar.f.tplNotes') });
    const packItems = h('input', { type: 'text', placeholder: t('bazaar.f.packPh'), 'aria-label': t('bazaar.f.packItems') });

    let skinInputs = [];
    function renderPayload() {
      clear(payloadBox);
      const kind = kindSel.value;
      if (kind === 'skin') {
        const row = h('div', { class: 'swatch-row' });
        skinInputs = skinColors.map((c, i) => {
          const inp = h('input', { type: 'color', value: c, 'aria-label': t('bazaar.f.colorAria', { n: i + 1 }) });
          row.appendChild(inp);
          return inp;
        });
        payloadBox.appendChild(h('div', { class: 'field' }, h('label', {}, t('bazaar.f.skinColors')), row));
      } else if (kind === 'skyline') {
        const row = h('div', { class: 'swatch-row' });
        const ins = skyColors.map((c, i) => { const inp = h('input', { type: 'color', value: c, 'aria-label': t('bazaar.f.colorAria', { n: i + 1 }) }); row.appendChild(inp); return inp; });
        const acc = h('input', { type: 'color', value: skyAccent, 'aria-label': t('bazaar.f.accentAria') });
        row.appendChild(acc);
        payloadBox.appendChild(h('div', { class: 'field' }, h('label', {}, t('bazaar.f.skyGradient')), row));
        payloadBox._sky = { ins, acc };
      } else if (kind === 'soundscape') {
        payloadBox.appendChild(h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.wave')), sndWave),
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.baseHz')), sndHz),
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.tempoLabel')), sndTempo),
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.scaleLabel')), sndScale),
        ));
      } else if (kind === 'template') {
        payloadBox.appendChild(h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.puzzle')), tplPuzzle),
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.scrambleLen')), tplLen),
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.parMoves')), tplPar),
          h('div', { class: 'field' }, h('label', {}, t('bazaar.f.notes')), tplNotes),
        ));
      } else {
        payloadBox.appendChild(h('div', { class: 'field' }, h('label', {}, t('bazaar.f.packList')), packItems));
      }
    }
    kindSel.addEventListener('change', renderPayload);
    renderPayload();

    const body = h('div', {},
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', {}, t('bazaar.f.kind')), kindSel),
        h('div', { class: 'field' }, h('label', {}, t('bazaar.f.nameShort')), nameIn),
      ),
      h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, t('bazaar.f.desc')), descIn),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', {}, t('bazaar.f.price')), priceIn),
        h('div', { class: 'field' }, h('label', {}, t('bazaar.f.tag')), tagsIn),
      ),
      payloadBox,
    );

    openModal({
      title: t('bazaar.publish'), body, wide: true,
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        {
          label: t('common.publish'), kind: 'btn-primary',
          onClick: async (close) => {
            const kind = kindSel.value;
            let payload = {};
            if (kind === 'skin') payload = { colors: skinInputs.map((i) => i.value) };
            else if (kind === 'skyline') payload = { gradient: payloadBox._sky.ins.map((i) => i.value), accent: payloadBox._sky.acc.value, nebula: [payloadBox._sky.acc.value, '#8b7bff'] };
            else if (kind === 'soundscape') payload = { wave: sndWave.value, base_hz: Number(sndHz.value) || 392, tempo: Number(sndTempo.value) || 96, decay: 0.9, scale: sndScale.value.split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x)) };
            else if (kind === 'template') payload = { puzzle_id: tplPuzzle.value, scramble_len: Number(tplLen.value) || 20, par_moves: Number(tplPar.value) || 30, par_time_ms: 120000, notes: tplNotes.value };
            else payload = { items: packItems.value.split(',').map((x) => x.trim()).filter(Boolean) };
            try {
              const res = await api.post('/market/publish', {
                kind, name: nameIn.value.trim(), description: descIn.value.trim() || undefined,
                price: Number(priceIn.value) || 0, tags: tagsIn.value.split(',').map((x) => x.trim()).filter(Boolean), payload,
              });
              if (res.user) { app.me.user = res.user; app.user = res.user; }
              app.updateChrome();
              app.toastRewards({ rewards: { xp: 0, credits: 0 }, achievements: res.achievements || [] });
              toast(t('bazaar.published'), res.item.name, 'success');
              sound.reward();
              close();
              await app.refreshMe().catch(() => {});
              await load();
            } catch (e) { toast(t('toast.error'), e.message, 'error'); }
          },
        },
      ],
    });
  }

  clear(view);
  view.appendChild(hero);
  view.appendChild(contentEl);
  await load();

  return () => { disposed = true; clearTimeout(searchTimer); };
}
