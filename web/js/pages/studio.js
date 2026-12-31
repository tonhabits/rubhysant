// Studio — expedition forge, skin atelier, event architect, blueprints and replay theatre.

import { api } from '../api.js';
import { app, DEFAULT_PALETTE, ownedItems } from '../store.js';
import { t, L, getLang } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, clear, esc, confirmDialog } from '../ui.js';
import { sound } from '../audio.js';
import { NdimRenderer } from '../renderer.js';

// Tab labels are i18n keys, translated at render time so the bar follows the
// language toggle instead of freezing the language the module loaded in.
const TABS = [
  ['forge', 'studio.forge', 'compass'],
  ['skin', 'studio.skin', 'palette'],
  ['event', 'studio.event', 'bolt'],
  ['blueprints', 'studio.blueprints', 'layers'],
  ['replay', 'studio.replay', 'play'],
];

export async function renderStudio(view, param, query) {
  let tab = TABS.some((x) => x[0] === query.tab) ? query.tab : 'forge';
  let disposed = false;
  let blueprints = [];
  let expeditions = [];
  let replayRuns = [];

  const tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Studio' });
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...tabsEl.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length].click();
    tabsEl.querySelector('.tab.active')?.focus();
  });
  const formCol = h('div', { class: 'col' });
  const previewCanvas = h('canvas', { role: 'img', 'aria-label': t('studio.previewAlt') });
  const previewBox = h('div', { class: 'studio-preview' }, previewCanvas);
  const previewFoot = h('div', { class: 'row wrap', style: { marginTop: '10px' } });
  const previewCard = h('div', { class: 'card pad' }, h('div', { class: 'eyebrow', style: { marginBottom: '8px' } }, t('studio.preview')), previewBox, previewFoot);
  const sideCol = h('div', { class: 'col' }, previewCard);

  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'STUDIO'),
    h('h1', { style: { marginBottom: '6px' } }, t('studio.title')),
    h('p', { class: 'muted', style: { margin: '0 0 14px', fontSize: '13.5px' } }, t('studio.lead')),
    tabsEl,
  );

  const grid = h('div', { class: 'studio-grid', role: 'tabpanel', id: 'studio-panel' }, formCol, sideCol);
  clear(view);
  view.appendChild(hero);
  view.appendChild(grid);

  // ── Preview renderer ──────────────────────────────────────────────────
  let renderer = null;
  try {
    renderer = new NdimRenderer(previewCanvas, { autoRotate: true });
    if (renderer.ok) {
      const def = app.catalog?.puzzles?.find((p) => p.id === 'hyper-34') || app.catalog?.puzzles?.[0];
      if (def) renderer.setPuzzle(def, DEFAULT_PALETTE, app.activeSkinColors || null);
    }
  } catch { /* WebGL unavailable */ }

  function previewPuzzle(puzzleId, skinColors = null) {
    if (!renderer?.ok) return;
    const def = app.catalog?.puzzles?.find((p) => p.id === puzzleId);
    if (!def) return;
    renderer.setPuzzle(def, DEFAULT_PALETTE, skinColors);
    clear(previewFoot);
    previewFoot.append(
      h('span', { class: 'chip cyan' }, `${def.dim}D · ${def.size_label}`),
      h('span', { class: 'chip' }, L(def, 'name')),
      h('span', { class: 'chip' }, t('studio.stickerCount', { n: fmtNum(def.sticker_count) })),
    );
  }

  function renderTabs() {
    clear(tabsEl);
    grid.setAttribute('aria-labelledby', 'studio-tab-' + tab);
    for (const [id, label, ico] of TABS) {
      tabsEl.appendChild(h('button', { class: `tab ${tab === id ? 'active' : ''}`, role: 'tab', id: 'studio-tab-' + id, 'aria-controls': 'studio-panel', 'aria-selected': tab === id ? 'true' : 'false', tabindex: tab === id ? '0' : '-1', onClick: () => { tab = id; sound.click(); renderTabs(); renderTab(); } }, `${icon(ico)} ${t(label)}`));
    }
  }

  function puzzleSelect(selected = 'hyper-34', id) {
    return h('select', id ? { id } : {}, ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === selected }, `${p.dim}D · ${L(p, 'name')} (${p.size_label})`)));
  }

  // ── Publishing allowance ──────────────────────────────────────────────
  // The server allows `MAX_BOARDS_PER_DAY` community boards per account per UTC
  // day, shared by events and expeditions, and refuses the next one with `409
  // err.board.daily_max`. The Studio is where that refusal lands, and its forms
  // are long (title, description, puzzle, scramble length, par moves, par time,
  // seed, skin) - so a player learned the allowance only after filling one out.
  // `prize_state.boards_left` publishes it before the form, so the remaining
  // boards are shown and the publish button is off once the day is spent.
  let boardsLeft = null;
  let boardsCap = null;
  let quotaEls = [];

  async function loadBoardsLeft() {
    try {
      const [me, rules] = await Promise.all([api.get('/me'), api.get('/rules').catch(() => null)]);
      boardsLeft = typeof me?.prize_state?.boards_left === 'number' ? me.prize_state.boards_left : null;
      // `/api/rules` publishes MAX_BOARDS_PER_DAY; the fallback only covers a
      // failed rules call, never the shape of the answer.
      boardsCap = typeof rules?.max_boards_per_day === 'number' ? rules.max_boards_per_day : 4;
    } catch { boardsLeft = null; }
    for (const el of quotaEls) refreshQuota(el);
  }

  function refreshQuota(el) {
    const btn = el?._publishBtn;
    if (!el) return;
    clear(el);
    if (boardsLeft === null) { el.hidden = true; if (btn) btn.disabled = false; return; }
    const spent = boardsLeft <= 0;
    el.hidden = false;
    el.append(h('span', { class: `chip ${spent ? 'amber' : 'cyan'}`, 'data-boards-left': String(boardsLeft) },
      spent ? t('studio.boardQuotaSpent') : t('studio.boardQuota', { left: boardsLeft, max: boardsCap })));
    if (btn) btn.disabled = spent;
  }

  /// The remaining-allowance note that sits above a publish button. Signed-out
  /// visitors get nothing (the server is the judge of what they may publish).
  function quotaNote(btn) {
    const el = h('div', { class: 'row wrap', 'data-quota': 'boards', style: { marginTop: '8px' } });
    el._publishBtn = btn;
    quotaEls.push(el);
    refreshQuota(el);
    return el;
  }

  // ── Forge ─────────────────────────────────────────────────────────────
  function renderForge() {
    const titleIn = h('input', { type: 'text', id: 'forge-title', placeholder: t('studio.forge.titlePh'), maxlength: '60' });
    const descIn = h('textarea', { id: 'forge-desc', placeholder: t('studio.forge.descPh'), maxlength: '400' });
    const puzSel = puzzleSelect('hyper-34', 'forge-puzzle');
    const lenIn = h('input', { type: 'number', id: 'forge-len', min: '1', max: '200', value: '24' });
    const parMoves = h('input', { type: 'number', id: 'forge-par-moves', min: '1', max: '1000', value: '40' });
    const parTime = h('input', { type: 'number', id: 'forge-par-time', min: '1000', max: '3600000', step: '1000', value: '180000' });
    const seedIn = h('input', { type: 'text', id: 'forge-seed', placeholder: t('studio.forge.seedPh') });
    const skinSel = h('select', { id: 'forge-skin' }, h('option', { value: '' }, t('studio.forge.noSkin')), ...ownedItems('skin').map((s) => h('option', { value: s.id }, s.name)));
    puzSel.addEventListener('change', () => previewPuzzle(puzSel.value));
    previewPuzzle(puzSel.value);

    const publishBtn = h('button', { class: 'btn btn-primary', style: { marginTop: '6px' }, onClick: async () => {
      try {
        const res = await api.post('/expeditions', {
          title: titleIn.value.trim(), description: descIn.value.trim() || undefined, puzzle_id: puzSel.value,
          scramble_len: Number(lenIn.value) || 20, par_moves: Number(parMoves.value) || 30,
          par_time_ms: Number(parTime.value) || 120000, seed: seedIn.value.trim() ? Number(seedIn.value) : undefined,
          skin: skinSel.value || undefined,
        });
        app.toastRewards({ rewards: { xp: 0, credits: 0 }, achievements: res.achievements || [] });
        toast(t('studio.forge.published'), res.expedition.title, 'success');
        sound.reward();
        titleIn.value = ''; descIn.value = '';
        await Promise.all([loadExpeditions(), loadBoardsLeft()]);
      } catch (e) { toast(t('toast.error'), e.message, 'error'); }
    } }, `${icon('compass')}<span>${t('studio.forge.publish')}</span>`);

    formCol.replaceChildren(
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'FORGE'),
        h('h3', {}, t('studio.forge')),
        h('p', { class: 'muted small', style: { marginTop: '0' } }, t('studio.forge.lead')),
        h('div', { class: 'field' }, h('label', { for: 'forge-title' }, t('studio.forge.title')), titleIn),
        h('div', { class: 'field' }, h('label', { for: 'forge-desc' }, t('studio.desc')), descIn),
        h('div', { class: 'field' }, h('label', { for: 'forge-puzzle' }, t('studio.puzzle')), puzSel),
        h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', { for: 'forge-len' }, t('studio.scrambleLen')), lenIn),
          h('div', { class: 'field' }, h('label', { for: 'forge-par-moves' }, t('studio.parMoves')), parMoves),
          h('div', { class: 'field' }, h('label', { for: 'forge-par-time' }, t('studio.parTime')), parTime),
          h('div', { class: 'field' }, h('label', { for: 'forge-seed' }, t('studio.seedOpt')), seedIn),
        ),
        h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', { for: 'forge-skin' }, t('studio.forge.skin')), skinSel),
        quotaNote(publishBtn),
        publishBtn,
      ),
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('studio.forge.latest')),
        h('div', { id: 'studio-exp-list' }),
      ),
    );
    renderExpeditionList();
  }

  function renderExpeditionList() {
    const box = document.getElementById('studio-exp-list');
    if (!box) return;
    clear(box);
    if (!expeditions.length) { box.appendChild(h('div', { class: 'small muted' }, t('studio.forge.empty'))); return; }
    for (const ex of expeditions.slice(0, 8)) {
      box.appendChild(h('div', { class: 'blueprint-row' },
        h('div', { class: 'bp-main' }, h('b', {}, ex.title), h('small', {}, `${ex.author_name} · ${ex.puzzle_name || ex.puzzle_id} · ${ex.par_moves} ${t('common.moves')} · ${t('studio.forge.plays', { n: fmtNum(ex.plays) })}`)),
        h('button', { class: 'btn btn-sm btn-soft', title: t('studio.forge.play'), 'aria-label': t('studio.forge.playAria', { title: ex.title }), onClick: () => app.go(`#/play/${ex.puzzle_id}?mode=expedition&expedition=${ex.id}`) }, icon('play')),
      ));
    }
  }
  async function loadExpeditions() {
    try { const res = await api.get('/expeditions'); expeditions = res.expeditions || []; if (!disposed) renderExpeditionList(); } catch { /* ignore */ }
  }

  // ── Skin atelier ──────────────────────────────────────────────────────
  function renderSkin() {
    const defaults = ['#5ef2ff', '#8b7bff', '#ff4fd8', '#ffc857', '#6dffb0', '#ff8a3d'];
    const colorInputs = defaults.map((c, i) => h('input', { type: 'color', value: c, 'aria-label': t('studio.skin.colorAria', { n: i + 1 }), onInput: () => previewPuzzle(puzSel.value, colorInputs.map((x) => x.value)) }));
    const puzSel = puzzleSelect('hyper-34', 'skin-puzzle');
    puzSel.addEventListener('change', () => previewPuzzle(puzSel.value, colorInputs.map((i) => i.value)));
    previewPuzzle(puzSel.value, defaults);
    const nameIn = h('input', { type: 'text', id: 'skin-name', placeholder: t('studio.skin.namePh'), maxlength: '40' });
    const descIn = h('textarea', { id: 'skin-desc', placeholder: t('studio.skin.descPh'), maxlength: '300' });
    const priceIn = h('input', { type: 'number', id: 'skin-price', min: '0', max: '10000', value: '60' });
    const tagsIn = h('input', { type: 'text', id: 'skin-tags', placeholder: 'nebula, 4d' });

    formCol.replaceChildren(
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'ATELIER'),
        h('h3', {}, t('studio.skin')),
        h('p', { class: 'muted small', style: { marginTop: '0' } }, t('studio.skin.lead')),
        h('div', { class: 'field' }, h('label', {}, t('studio.skin.colors')), h('div', { class: 'swatch-row' }, ...colorInputs)),
        h('div', { class: 'field' }, h('label', { for: 'skin-puzzle' }, t('studio.skin.previewPuzzle')), puzSel),
        h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', { for: 'skin-name' }, t('studio.skin.name')), nameIn),
          h('div', { class: 'field' }, h('label', { for: 'skin-price' }, t('studio.skin.price')), priceIn),
        ),
        h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', { for: 'skin-desc' }, t('studio.desc')), descIn),
        h('div', { class: 'field' }, h('label', { for: 'skin-tags' }, t('studio.skin.tags')), tagsIn),
        h('button', { class: 'btn btn-primary', style: { marginTop: '6px' }, onClick: async () => {
          try {
            const res = await api.post('/market/publish', {
              kind: 'skin', name: nameIn.value.trim(), description: descIn.value.trim() || undefined,
              price: Number(priceIn.value) || 0, tags: tagsIn.value.split(',').map((x) => x.trim()).filter(Boolean),
              payload: { colors: colorInputs.map((i) => i.value) },
            });
            if (res.user) { app.me.user = res.user; app.user = res.user; }
            app.updateChrome();
            app.toastRewards({ rewards: { xp: 0, credits: 0 }, achievements: res.achievements || [] });
            toast(t('studio.skin.published'), res.item.name, 'success');
            sound.reward();
            await app.refreshMe().catch(() => {});
            nameIn.value = ''; descIn.value = '';
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } }, `${icon('palette')}<span>${t('studio.skin.publish')}</span>`),
      ),
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'TIPS'),
        h('div', { class: 'col', style: { gap: '8px' } },
          h('div', { class: 'small muted' }, t('studio.skin.tip1')),
          h('div', { class: 'small muted' }, t('studio.skin.tip2')),
          h('div', { class: 'small muted' }, t('studio.skin.tip3')),
          h('button', { class: 'btn btn-sm btn-ghost', onClick: () => app.go('#/bazaar') }, t('studio.skin.openBazaar')),
        ),
      ),
    );
  }

  // ── Event architect ───────────────────────────────────────────────────
  function renderEvent() {
    const titleIn = h('input', { type: 'text', id: 'event-title', placeholder: t('studio.event.titlePh'), maxlength: '60' });
    const descIn = h('textarea', { id: 'event-desc', placeholder: t('studio.event.descPh'), maxlength: '400' });
    const puzSel = puzzleSelect('cube-3', 'event-puzzle');
    const hoursIn = h('input', { type: 'number', id: 'event-hours', min: '1', max: '168', value: '72' });
    const chIn = h('input', { type: 'text', id: 'event-challenge', placeholder: t('studio.event.challengePh'), maxlength: '60' });
    puzSel.addEventListener('change', () => previewPuzzle(puzSel.value));
    previewPuzzle(puzSel.value);
    const eventPublishBtn = h('button', { class: 'btn btn-primary', style: { marginTop: '6px' }, onClick: async () => {
      try {
        const res = await api.post('/events', {
          title: titleIn.value.trim(), description: descIn.value.trim() || undefined, puzzle_id: puzSel.value,
          duration_hours: Number(hoursIn.value) || 72, challenge_title: chIn.value.trim() || undefined,
        });
        toast(t('studio.event.published'), L(res.event, 'title'), 'success');
        sound.reward();
        titleIn.value = ''; descIn.value = '';
        app.go('#/arena?tab=events');
      } catch (e) { toast(t('toast.error'), e.message, 'error'); }
    } }, `${icon('bolt')}<span>${t('studio.event.publish')}</span>`);
    formCol.replaceChildren(
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'ARSITEK'),
        h('h3', {}, t('studio.event')),
        h('p', { class: 'muted small', style: { marginTop: '0' } }, t('studio.event.lead')),
        h('div', { class: 'field' }, h('label', { for: 'event-title' }, t('studio.event.title')), titleIn),
        h('div', { class: 'field' }, h('label', { for: 'event-desc' }, t('studio.desc')), descIn),
        h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', { for: 'event-puzzle' }, t('studio.puzzle')), puzSel),
          h('div', { class: 'field' }, h('label', { for: 'event-hours' }, t('studio.event.hours')), hoursIn),
        ),
        h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', { for: 'event-challenge' }, t('studio.event.challenge')), chIn),
        quotaNote(eventPublishBtn),
        eventPublishBtn,
      ),
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('studio.notes')),
        h('div', { class: 'col', style: { gap: '8px' } },
          h('div', { class: 'small muted' }, t('studio.event.note1')),
          h('div', { class: 'small muted' }, t('studio.event.note2')),
          h('div', { class: 'small muted' }, t('studio.event.note3')),
          h('button', { class: 'btn btn-sm btn-ghost', onClick: () => app.go('#/arena?tab=events') }, t('studio.event.open')),
        ),
      ),
    );
  }

  // ── Blueprints ────────────────────────────────────────────────────────
  function renderBlueprints() {
    const nameIn = h('input', { type: 'text', id: 'bp-name', placeholder: t('studio.bp.namePh'), maxlength: '50' });
    const puzSel = puzzleSelect('hyper-34', 'bp-puzzle');
    const lenIn = h('input', { type: 'number', id: 'bp-len', min: '1', max: '200', value: '24' });
    const parMoves = h('input', { type: 'number', id: 'bp-par-moves', min: '1', max: '1000', value: '40' });
    const parTime = h('input', { type: 'number', id: 'bp-par-time', min: '1000', max: '3600000', step: '1000', value: '180000' });
    const notesIn = h('input', { type: 'text', id: 'bp-notes', placeholder: t('studio.bp.notesPh'), maxlength: '500' });
    puzSel.addEventListener('change', () => previewPuzzle(puzSel.value));
    previewPuzzle(puzSel.value);
    const listBox = h('div', {});
    formCol.replaceChildren(
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'BLUEPRINT'),
        h('h3', {}, t('studio.blueprints')),
        h('p', { class: 'muted small', style: { marginTop: '0' } }, t('studio.bp.lead')),
        h('div', { class: 'field' }, h('label', { for: 'bp-name' }, t('studio.bp.name')), nameIn),
        h('div', { class: 'field' }, h('label', { for: 'bp-puzzle' }, t('studio.puzzle')), puzSel),
        h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', { for: 'bp-len' }, t('studio.scrambleLen')), lenIn),
          h('div', { class: 'field' }, h('label', { for: 'bp-par-moves' }, t('studio.parMoves')), parMoves),
          h('div', { class: 'field' }, h('label', { for: 'bp-par-time' }, t('studio.parTime')), parTime),
          h('div', { class: 'field' }, h('label', { for: 'bp-notes' }, t('studio.bp.notes')), notesIn),
        ),
        h('button', { class: 'btn btn-primary', style: { marginTop: '10px' }, onClick: async () => {
          try {
            const res = await api.post('/studio/blueprints', {
              name: nameIn.value.trim(), puzzle_id: puzSel.value, scramble_len: Number(lenIn.value) || 20,
              par_moves: Number(parMoves.value) || 30, par_time_ms: Number(parTime.value) || 120000, notes: notesIn.value.trim(),
            });
            blueprints.unshift(res.blueprint);
            toast(t('studio.bp.saved'), res.blueprint.name, 'success');
            sound.click();
            nameIn.value = ''; notesIn.value = '';
            renderBlueprintList(listBox);
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } }, `${icon('plus')}<span>${t('studio.bp.save')}</span>`),
      ),
      h('div', { class: 'card pad' }, h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('studio.bp.savedList')), listBox),
    );
    renderBlueprintList(listBox);
  }
  function renderBlueprintList(box) {
    clear(box);
    if (!blueprints.length) { box.appendChild(h('div', { class: 'small muted' }, t('studio.bp.empty'))); return; }
    for (const bp of blueprints) {
      const p = app.catalog?.puzzles?.find((x) => x.id === bp.puzzle_id);
      box.appendChild(h('div', { class: 'blueprint-row' },
        h('div', { class: 'bp-main' },
          h('b', {}, bp.name),
          h('small', {}, `${p ? `${p.dim}D · ${L(p, 'name')}` : bp.puzzle_id} · ${t('studio.bp.meta', { len: bp.scramble_len, moves: bp.par_moves, time: fmtTime(bp.par_time_ms) })}${bp.notes ? ` · ${bp.notes}` : ''}`),
        ),
        h('button', { class: 'btn btn-sm btn-soft', title: t('studio.bp.play'), onClick: () => app.go(`#/play/${bp.puzzle_id}?mode=free`) }, icon('play')),
        h('button', { class: 'btn btn-sm btn-ghost', title: t('studio.bp.delete'), onClick: async () => {
          const ok = await confirmDialog(t('studio.bp.deleteTitle'), t('studio.bp.deleteBody', { name: esc(bp.name) }), t('studio.bp.delete'), true);
          if (!ok) return;
          try {
            await api.del(`/studio/blueprints/${bp.id}`);
            blueprints = blueprints.filter((x) => x.id !== bp.id);
            renderBlueprintList(box);
            toast(t('studio.bp.deleted'), bp.name, 'info');
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } }, icon('trash')),
      ));
    }
  }
  async function loadBlueprints() {
    try { const res = await api.get('/studio/blueprints'); blueprints = res.blueprints || []; } catch { blueprints = []; }
  }

  // ── Replay theatre ────────────────────────────────────────────────────
  async function renderReplay() {
    previewPuzzle('cube-3');
    formCol.replaceChildren(h('div', { class: 'card pad' }, h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('studio.replay.loading'))));
    try {
      const res = await api.get('/leaderboards?scope=alltime&limit=24');
      replayRuns = res.rows || [];
    } catch { replayRuns = []; }
    if (disposed) return;
    const list = h('div', {});
    if (!replayRuns.length) list.appendChild(h('div', { class: 'small muted' }, t('studio.replay.empty')));
    for (const r of replayRuns) {
      list.appendChild(h('div', { class: 'blueprint-row' },
        h('div', { class: 'bp-main' },
          h('b', {}, `${r.name} — ${r.puzzle_name}`),
          h('small', {}, `${fmtTime(r.time_ms)} · ${r.moves} ${t('common.moves')} · ${r.mode} · ${timeAgo(r.created_at)}`),
        ),
        h('button', { class: 'btn btn-sm btn-soft', onClick: () => app.go(`#/play/${r.puzzle_id}?replay=${r.run_id}`) }, `${icon('play')}<span>${t('studio.replay.play')}</span>`),
      ));
    }
    formCol.replaceChildren(
      h('div', { class: 'card pad' },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'TEATER'),
        h('h3', {}, t('studio.replay')),
        h('p', { class: 'muted small', style: { marginTop: '0' } }, t('studio.replay.lead')),
        list,
      ),
    );
  }

  async function renderTab() {
    // A new tab rebuilds its form, so the allowance notes of the old one are
    // gone with it.
    quotaEls = [];
    if (tab === 'forge') { renderForge(); await loadExpeditions(); }
    else if (tab === 'skin') renderSkin();
    else if (tab === 'event') renderEvent();
    else if (tab === 'blueprints') { await loadBlueprints(); if (!disposed) renderBlueprints(); }
    else if (tab === 'replay') await renderReplay();
  }

  // The allowance is read before the form is drawn, so the publish button is
  // already off when the day is spent instead of failing after the form is filled.
  await loadBoardsLeft();
  renderTabs();
  await renderTab();

  return () => { disposed = true; try { renderer?.destroy(); } catch { /* noop */ } };
}
