// Settings and keyboard-shortcut modals shared by the whole app.

import { h, icon, openModal, toast, confirmDialog, wireTablist } from './ui.js';
import { settings, updateSetting, resetSettings, onSettings } from './settings.js';
import { sound } from './audio.js';
import { t, hintGainText } from './i18n.js';

function sliderRow(label, path, min, max, step, fmt, hint = '') {
  const cur = () => {
    const parts = path.split('.');
    return Number(parts.reduce((o, k) => o[k], settings));
  };
  const inputId = 'set-' + path.replace(/\./g, '-');
  const initial = fmt(cur());
  const out = h('output', { class: 'set-val', for: inputId }, initial);
  const input = h('input', {
    type: 'range', id: inputId, 'aria-label': label, 'aria-valuetext': initial, min: String(min), max: String(max), step: String(step), value: String(cur()),
    onInput: () => {
      const v = parseFloat(input.value);
      const text = fmt(v);
      out.textContent = text;
      input.setAttribute('aria-valuetext', text);
      updateSetting(path, v);
    },
  });
  return h('div', { class: 'set-row' },
    h('div', { class: 'set-label' }, h('b', {}, label), hint ? h('small', {}, hint) : null),
    h('div', { class: 'set-control' }, input, out),
  );
}

function toggleRow(label, path, hint = '', onChange = null) {
  const cur = () => {
    const parts = path.split('.');
    return !!parts.reduce((o, k) => o[k], settings);
  };
  const input = h('input', {
    type: 'checkbox', checked: cur(), class: 'switch', role: 'switch', 'aria-checked': String(cur()),
    onChange: () => {
      updateSetting(path, input.checked);
      input.setAttribute('aria-checked', String(input.checked));
      onChange?.(input.checked);
    },
  });
  return h('label', { class: 'set-row set-toggle' },
    h('div', { class: 'set-label' }, h('b', {}, label), hint ? h('small', {}, hint) : null),
    h('div', { class: 'set-control' }, input),
  );
}

function selectRow(label, path, options, hint = '') {
  const parts = path.split('.');
  const cur = parts.reduce((o, k) => o[k], settings);
  const sel = h('select', { 'aria-label': label, onChange: () => updateSetting(path, sel.value) },
    ...options.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
  return h('div', { class: 'set-row' },
    h('div', { class: 'set-label' }, h('b', {}, label), hint ? h('small', {}, hint) : null),
    h('div', { class: 'set-control' }, sel),
  );
}

export function openSettingsModal(initialTab = 'physics') {
  let tab = initialTab;
  const tabsEl = h('div', { class: 'tabs set-tabs', role: 'tablist', 'aria-label': t('settings.title') });
  const bodyEl = h('div', { class: 'set-body' });
  const TABS = [
    ['physics', 'settings.tab.physics', 'bolt'],
    ['visuals', 'settings.tab.visuals', 'prism'],
    ['controls', 'settings.tab.controls', 'settings'],
    ['audio', 'settings.tab.audio', 'volume'],
  ];
  const render = () => {
    for (const b of tabsEl.querySelectorAll('button')) { const on = b.dataset.tab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
    bodyEl.setAttribute('role', 'tabpanel');
    bodyEl.id = 'set-panel-' + tab;
    bodyEl.setAttribute('aria-labelledby', 'set-tab-' + tab);
    bodyEl.replaceChildren();
    if (tab === 'physics') {
      bodyEl.append(
        sliderRow(t('settings.animMs'), 'physics.animMs', 0, 600, 10, (v) => v <= 0 ? t('settings.instant') : v + ' ms', t('settings.animMsHint')),
        selectRow(t('settings.easing'), 'physics.easing', [['linear', 'Linear'], ['cubic', t('settings.easing.cubic')], ['quint', t('settings.easing.quint')], ['back', t('settings.easing.back')]], t('settings.easingHint')),
        sliderRow(t('settings.inertia'), 'physics.inertia', 0, 0.98, 0.01, (v) => v <= 0.01 ? t('settings.off') : Math.round(v * 100) + '%', t('settings.inertiaHint')),
        sliderRow(t('settings.sensitivity'), 'physics.sensitivity', 0.4, 2, 0.05, (v) => v.toFixed(2) + '×', t('settings.sensitivityHint')),
        sliderRow(t('settings.autoRotateSpeed'), 'physics.autoRotateSpeed', 0, 3, 0.1, (v) => v.toFixed(1) + '×', t('settings.autoRotateSpeedHint')),
        toggleRow(t('settings.dragTurn'), 'physics.dragTurn', t('settings.dragTurnHint')),
      );
    } else if (tab === 'visuals') {
      bodyEl.append(
        selectRow(t('settings.quality'), 'visuals.quality', [['auto', t('settings.quality.auto')], ['high', t('settings.quality.high')], ['balanced', t('settings.quality.balanced')], ['performance', t('settings.quality.performance')]], t('settings.qualityHint')),
        sliderRow(t('settings.dprCap'), 'visuals.dprCap', 1, 3, 0.25, (v) => v.toFixed(2) + '×', t('settings.dprCapHint')),
        sliderRow(t('settings.fov'), 'visuals.fov', 30, 70, 1, (v) => v + '°', t('settings.fovHint')),
        sliderRow(t('settings.alpha4d'), 'visuals.alpha4d', 0.2, 1, 0.02, (v) => Math.round(v * 100) + '%', t('settings.alpha4dHint')),
        toggleRow(t('settings.wireframe'), 'visuals.wireframe', t('settings.wireframeHint')),
        toggleRow(t('settings.colorblind'), 'visuals.colorblind', t('settings.colorblindHint')),
        toggleRow(t('settings.reducedMotion'), 'visuals.reducedMotion', t('settings.reducedMotionHint')),
      );
    } else if (tab === 'controls') {
      bodyEl.append(
        toggleRow(t('settings.wheelZoom'), 'controls.wheelZoom', t('settings.wheelZoomHint')),
        toggleRow(t('settings.invertDrag'), 'controls.invertDrag', t('settings.invertDragHint')),
        h('div', { class: 'set-note' },
          h('b', {}, t('settings.favShortcuts')),
          h('p', {}, t('settings.favShortcutsBody')),
          h('button', { class: 'btn btn-sm btn-soft', onClick: () => { openShortcutsModal(); } }, t('settings.seeAllShortcuts')),
        ),
      );
    } else {
      bodyEl.append(
        toggleRow(t('settings.sound'), 'audio.enabled', t('settings.soundHint'), (v) => sound.setEnabled(v)),
        sliderRow(t('settings.volume'), 'audio.volume', 0, 1, 0.05, (v) => Math.round(v * 100) + '%', t('settings.volumeHint')),
        h('div', { class: 'set-note' },
          h('b', {}, t('settings.comfortTitle')),
          h('p', {}, t('settings.comfortBody')),
        ),
      );
    }
  };
  for (const [id, label, ico] of TABS) {
    tabsEl.appendChild(h('button', { class: 'tab', role: 'tab', id: 'set-tab-' + id, 'aria-controls': 'set-panel-' + id, 'aria-selected': 'false', tabindex: '-1', dataset: { tab: id }, onClick: () => { tab = id; sound.click(); render(); } }, h('span', { html: icon(ico) }), t(label)));
  }
  wireTablist(tabsEl);
  const wrap = h('div', { class: 'settings-modal' }, tabsEl, bodyEl,
    h('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: '14px', flexWrap: 'wrap', gap: '8px' } },
      h('button', { class: 'btn btn-sm btn-ghost', onClick: async () => { const ok = await confirmDialog(t('settings.resetTitle'), t('settings.resetBody'), t('settings.resetOk'), true); if (!ok) return; resetSettings(); toast(t('settings.toastTitle'), t('settings.toastReset'), 'info'); render(); } }, t('settings.reset')),
      h('span', { class: 'small muted' }, t('settings.liveNote')),
    ),
  );
  const off = onSettings(() => { if (tab === 'audio') render(); });
  render();
  openModal({ title: t('settings.title'), body: wrap, wide: true, onClose: () => off() });
}

const SHORTCUT_GROUPS = [
  ['shortcuts.g.face', [
    ['R / L / U / D / F / B', 'shortcuts.face.1'],
    ['shortcuts.keys.shiftLetter', 'shortcuts.face.2'],
    ['shortcuts.keys.altLetter', 'shortcuts.face.3'],
    ['shortcuts.keys.wLetter', 'shortcuts.face.4'],
    ['M / E / S', 'shortcuts.face.5'],
    ['A / K', 'shortcuts.face.6'],
  ]],
  ['shortcuts.g.nav', [
    ['shortcuts.keys.drag', 'shortcuts.nav.1'],
    ['shortcuts.keys.shiftDrag', 'shortcuts.nav.2'],
    ['shortcuts.keys.wheel', 'shortcuts.nav.3'],
    ['X / Y / Z', 'shortcuts.nav.4'],
    ['shortcuts.keys.arrows', 'shortcuts.nav.5'],
    ['[ / ]', 'shortcuts.nav.6'],
    ['+ / -', 'shortcuts.nav.7'],
    ['Home', 'shortcuts.nav.8'],
    ['shortcuts.keys.shiftHome', 'shortcuts.nav.9'],
    ['shortcuts.keys.consoleHistory', 'shortcuts.nav.10'],
  ]],
  ['shortcuts.g.quick', [
    ['Ctrl + Z', 'shortcuts.quick.1'],
    ['Ctrl + Shift + Z / Ctrl + Y', 'shortcuts.quick.2'],
    ['shortcuts.keys.space', 'shortcuts.quick.3'],
    ['N', 'shortcuts.quick.4'],
    ['0', 'shortcuts.quick.5'],
    ['Enter', 'shortcuts.quick.6'],
    ['shortcuts.keys.help', 'shortcuts.quick.7'],
    ['Ctrl + K', 'shortcuts.quick.8'],
    ['I', 'shortcuts.quick.9'],
    ['Esc', 'shortcuts.quick.10'],
  ]],
];

// The 4D+ guide. Players who open a tesseract for the first time have no way in:
// the solver does not cover these worlds, and the shortcuts list names keys
// without saying what a lens plane, an A-face or a projected board actually is.
// One page, next to the console, explains the four things a hypercube asks for.
const ND_GUIDE_GROUPS = [
  ['ndguide.g.faces', [
    ['R / L / U / D / F / B', 'ndguide.face.1'],
    ['A / K', 'ndguide.face.2'],
    ['R(YZ)', 'ndguide.face.3'],
  ]],
  ['ndguide.g.lens', [
    ['ndguide.keys.lens', 'ndguide.lens.1'],
    ['ndguide.keys.lensReset', 'ndguide.lens.2'],
  ]],
  ['ndguide.g.view', [
    ['ndguide.keys.arrows', 'ndguide.view.1'],
    ['X / Y / Z', 'ndguide.view.2'],
    ['Home', 'ndguide.view.3'],
  ]],
  ['ndguide.g.console', [
    ["(R U R' U')*6", 'ndguide.console.1'],
    ["(R U)'", 'ndguide.console.2'],
  ]],
];

export function openNdimGuideModal(puzzle, progress, opts = {}) {
  const body = h('div', { class: 'shortcut-grid', 'data-guide': 'nd' },
    h('p', { class: 'small muted', style: { margin: '0 0 12px' } }, t('ndguide.intro')));
  // The four groups say which key does what, but a learner also has to know what
  // they are aiming at. The board itself knows: it says how many stickers have
  // to end up in one colour per cell, and how to start when every cell looks
  // scrambled at once.
  const stickers = puzzle && Number.isFinite(puzzle.sticker_count) ? puzzle.sticker_count : null;
  if (stickers) {
    body.appendChild(h('p', { class: 'small', 'data-goal': 'nd', style: { margin: '0 0 12px', color: 'var(--cyan)' } },
      t('ndguide.goal', { stickers: String(stickers), dim: String(puzzle.dim) })));
  }
  // The guide says to finish one face at a time, so it also says how many faces
  // are already one colour: the count the telemetry strip shows live.
  if (progress && Number.isFinite(progress.faces) && Number.isFinite(progress.done)) {
    body.appendChild(h('p', { class: 'small', 'data-goal-progress': 'nd', style: { margin: '0 0 12px' } },
      t('ndguide.progress', { done: String(progress.done), faces: String(progress.faces), settled: String(progress.settled ?? 0) })));
  }
  // "One cell at a time" still leaves the learner asking which cell. The board
  // answers: the first face that is not finished, plus the single turn it has
  // checked on the board itself (`next.turn`) and what that turn adds. When no
  // single turn adds anything, the board answers one ply deeper with a checked
  // pair, then three plies deep with a checked plan, and the guide says so
  // rather than naming a move that would take the board backwards.
  if (progress && progress.next) {
    const nx = progress.next;
    body.appendChild(h('p', { class: 'small', 'data-goal-next': 'nd', style: { margin: '0 0 12px', color: 'var(--cyan)' } },
      nx.turn
        ? t('ndguide.next', { face: nx.label, turn: nx.turn, away: String(nx.away), gain: hintGainText(nx.gain) })
        : nx.pair
          ? t('ndguide.nextPair', { face: nx.label, first: nx.pair.first, second: nx.pair.second, away: String(nx.away), gain: hintGainText(nx.pair.gain) })
          : nx.plan
            ? t('ndguide.nextPlan', { face: nx.label, first: nx.plan.tokens[0], second: nx.plan.tokens[1], third: nx.plan.tokens[2], away: String(nx.away), gain: hintGainText(nx.plan.gain) })
            : t('ndguide.nextNone', { face: nx.label, away: String(nx.away) })));
  }
  for (const [title, rows] of ND_GUIDE_GROUPS) {
    body.appendChild(h('div', { class: 'shortcut-group' },
      h('h4', {}, t(title)),
      ...rows.map(([keys, desc]) => {
        const labels = t(keys);
        return h('div', { class: 'shortcut-row' },
          h('span', { class: 'keys' }, ...labels.split(' / ').map((k) => h('kbd', {}, k))),
          h('span', { class: 'desc' }, t(desc)),
        );
      }),
    ));
  }
  // The page names the face to work on next but could not do anything with it:
  // a learner had to close the guide and find the Belajar button on their own.
  // When the page can start its guided walk, the guide offers it right here.
  let handle = null;
  if (opts.onStart) {
    body.appendChild(h('button', {
      class: 'btn btn-sm btn-primary',
      'data-guide-start': 'nd',
      'aria-label': t('ndguide.start'),
      onClick: () => { handle?.close(); opts.onStart(); },
    }, t('ndguide.start')));
  }
  handle = openModal({ title: t('ndguide.title'), body, wide: true });
  return handle;
}

export function openShortcutsModal() {
  const body = h('div', { class: 'shortcut-grid' });
  for (const [title, rows] of SHORTCUT_GROUPS) {
    body.appendChild(h('div', { class: 'shortcut-group' },
      h('h4', {}, t(title)),
      ...rows.map(([keys, desc]) => {
        const labels = t(keys);
        return h('div', { class: 'shortcut-row' },
          h('span', { class: 'keys' }, ...labels.split(' / ').map((k) => h('kbd', {}, k))),
          h('span', { class: 'desc' }, t(desc)),
        );
      }),
    ));
  }
  openModal({ title: t('shortcuts.title'), body, wide: true });
}

