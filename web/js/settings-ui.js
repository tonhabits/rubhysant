// Settings and keyboard-shortcut modals shared by the whole app.

import { h, icon, openModal, toast, confirmDialog } from './ui.js';
import { settings, updateSetting, resetSettings, onSettings } from './settings.js';
import { sound } from './audio.js';

function sliderRow(label, path, min, max, step, fmt, hint = '') {
  const cur = () => {
    const parts = path.split('.');
    return Number(parts.reduce((o, k) => o[k], settings));
  };
  const out = h('output', { class: 'set-val' }, fmt(cur()));
  const input = h('input', {
    type: 'range', 'aria-label': label, min: String(min), max: String(max), step: String(step), value: String(cur()),
    onInput: () => {
      const v = parseFloat(input.value);
      out.textContent = fmt(v);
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
    type: 'checkbox', checked: cur(), class: 'switch',
    onChange: () => {
      updateSetting(path, input.checked);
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
  const tabsEl = h('div', { class: 'tabs set-tabs', role: 'tablist' });
  const bodyEl = h('div', { class: 'set-body' });
  const TABS = [
    ['physics', 'Fisika & Gerak', 'bolt'],
    ['visuals', 'Visual & Dimensi', 'prism'],
    ['controls', 'Kontrol', 'settings'],
    ['audio', 'Suara & Aksesibilitas', 'volume'],
  ];
  const render = () => {
    for (const b of tabsEl.querySelectorAll('button')) { const on = b.dataset.tab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    bodyEl.replaceChildren();
    if (tab === 'physics') {
      bodyEl.append(
        sliderRow('Durasi animasi gerakan', 'physics.animMs', 0, 600, 10, (v) => v <= 0 ? 'instan' : v + ' ms', 'Seberapa cepat stiker berputar ke posisi barunya.'),
        selectRow('Kurva gerak', 'physics.easing', [['linear', 'Linear'], ['cubic', 'Cubic (halus)'], ['quint', 'Quint (cepat lalu lembut)'], ['back', 'Back (memantul halus)']], 'Rasa percepatan saat gerakan selesai.'),
        sliderRow('Inersia putar', 'physics.inertia', 0, 0.98, 0.01, (v) => v <= 0.01 ? 'mati' : Math.round(v * 100) + '%', 'Kamera terus berputar sesaat setelah seret dilepas.'),
        sliderRow('Sensitivitas seret', 'physics.sensitivity', 0.4, 2, 0.05, (v) => v.toFixed(2) + '×', 'Kecepatan kamera mengikuti gerakan jari/mouse.'),
        sliderRow('Kecepatan putar otomatis', 'physics.autoRotateSpeed', 0, 3, 0.1, (v) => v.toFixed(1) + '×', 'Kecepatan rotasi kamera saat mode otomatis aktif.'),
        toggleRow('Putar wajah dengan seret', 'physics.dragTurn', 'Seret stiker pada kubus 3D untuk memutar lapisan wajahnya langsung.'),
      );
    } else if (tab === 'visuals') {
      bodyEl.append(
        selectRow('Kualitas render', 'visuals.quality', [['auto', 'Otomatis (adaptif)'], ['high', 'Tinggi'], ['balanced', 'Seimbang'], ['performance', 'Performa']], 'Otomatis menurunkan resolusi bila FPS turun.'),
        sliderRow('Batas kepadatan piksel', 'visuals.dprCap', 1, 3, 0.25, (v) => v.toFixed(2) + '×', 'Semakin tinggi semakin tajam, semakin berat untuk GPU.'),
        sliderRow('Sudut pandang kamera (FOV)', 'visuals.fov', 30, 70, 1, (v) => v + '°', 'Lebar pandangan perspektif.'),
        sliderRow('Transparansi sel 4D+', 'visuals.alpha4d', 0.2, 1, 0.02, (v) => Math.round(v * 100) + '%', 'Tingkat tembus pandang stiker dimensi tinggi.'),
        toggleRow('Rangka wireframe 4D+', 'visuals.wireframe', 'Tampilkan kerangka kubus dimensi tinggi.'),
        toggleRow('Palet ramah buta warna', 'visuals.colorblind', 'Gunakan palet Okabe–Ito berkontras tinggi.'),
        toggleRow('Kurangi gerakan', 'visuals.reducedMotion', 'Matikan animasi latar dan percepat transisi.'),
      );
    } else if (tab === 'controls') {
      bodyEl.append(
        toggleRow('Zoom dengan roda mouse', 'controls.wheelZoom', 'Gulir untuk mendekat/menjauh dari puzzle.'),
        toggleRow('Balik arah seret', 'controls.invertDrag', 'Membalik arah orbit kamera saat menyeret.'),
        h('div', { class: 'set-note' },
          h('b', {}, 'Pintasan favorit'),
          h('p', {}, 'R / L / U / D / F / B untuk memutar wajah, Shift untuk arah balik, Alt untuk 180°, W lalu huruf untuk gerakan lebar, M / E / S untuk irisan, X / Y / Z untuk memutar pandangan, Ctrl+Z batal, Ctrl+Shift+Z ulangi, Spasi putar otomatis, ? daftar lengkap.'),
          h('button', { class: 'btn btn-sm btn-soft', onClick: () => { openShortcutsModal(); } }, 'Lihat Semua Pintasan'),
        ),
      );
    } else {
      bodyEl.append(
        toggleRow('Suara prosedural', 'audio.enabled', 'Nada gerakan, hadiah, dan penyelesaian.', (v) => sound.setEnabled(v)),
        sliderRow('Volume', 'audio.volume', 0, 1, 0.05, (v) => Math.round(v * 100) + '%', 'Kenyaringan efek suara.'),
        h('div', { class: 'set-note' },
          h('b', {}, 'Kenyamanan visual & gerak'),
          h('p', {}, 'Semua pengaturan tersimpan di perangkat ini dan langsung diterapkan ke setiap sesi permainan. Gunakan "Kurangi gerakan" bila menginginkan pengalaman tanpa animasi latar.'),
        ),
      );
    }
  };
  for (const [id, label, ico] of TABS) {
    tabsEl.appendChild(h('button', { class: 'tab', role: 'tab', 'aria-selected': 'false', dataset: { tab: id }, onClick: () => { tab = id; sound.click(); render(); } }, h('span', { html: icon(ico) }), label));
  }
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...tabsEl.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
    next.focus();
    next.click();
  });
  const wrap = h('div', { class: 'settings-modal' }, tabsEl, bodyEl,
    h('div', { class: 'row', style: { justifyContent: 'space-between', marginTop: '14px', flexWrap: 'wrap', gap: '8px' } },
      h('button', { class: 'btn btn-sm btn-ghost', onClick: async () => { const ok = await confirmDialog('Reset pengaturan?', 'Semua pengaturan pengalaman akan dikembalikan ke bawaan.', 'Reset', true); if (!ok) return; resetSettings(); toast('Pengaturan', 'Dikembalikan ke bawaan.', 'info'); render(); } }, 'Reset ke Bawaan'),
      h('span', { class: 'small muted' }, 'Perubahan langsung diterapkan & tersimpan.'),
    ),
  );
  const off = onSettings(() => { if (tab === 'audio') render(); });
  render();
  openModal({ title: 'Pengaturan Pengalaman', body: wrap, wide: true, onClose: () => off() });
}

const SHORTCUT_GROUPS = [
  ['Gerakan wajah (3D & ND)', [
    ['R / L / U / D / F / B', 'Putar wajah searah jarum jam'],
    ['Shift + huruf', 'Putar berlawanan arah (prime)'],
    ['Alt + huruf', 'Putar 180° (dobel)'],
    ['W lalu huruf', 'Gerakan lebar (Rw, Uw, …) untuk kubus ≥ 4 lapis'],
    ['M / E / S', 'Irisan tengah (kubus ganjil ≥ 5×5)'],
    ['A / K', 'Wajah dimensi keempat (4D+)'],
  ]],
  ['Navigasi & kamera', [
    ['Seret', 'Orbit kamera (atau putar wajah bila mengenai stiker 3D)'],
    ['Shift + seret / klik kanan', 'Putar lensa dimensi (4D+)'],
    ['Roda mouse', 'Zoom kamera'],
    ['X / Y / Z', 'Putar pandangan kubus 3D (Shift = balik)'],
    ['Panah', 'Geser kamera halus'],
    ['[ / ]', 'Putar lensa dimensi pertama'],
    ['+ / -', 'Zoom kamera lebih dekat / lebih jauh'],
  ]],
  ['Aksi cepat', [
    ['Ctrl + Z', 'Batalkan langkah terakhir'],
    ['Ctrl + Shift + Z / Ctrl + Y', 'Ulangi langkah'],
    ['Spasi', 'Putar otomatis on/off'],
    ['N', 'Kocok ulang (mode bebas)'],
    ['0', 'Reset sesi'],
    ['Enter', 'Fokus ke konsol gerakan'],
    ['? atau H', 'Buka daftar pintasan ini'],
    ['Ctrl + K', 'Command palette'],
  ]],
];

export function openShortcutsModal() {
  const body = h('div', { class: 'shortcut-grid' });
  for (const [title, rows] of SHORTCUT_GROUPS) {
    body.appendChild(h('div', { class: 'shortcut-group' },
      h('h4', {}, title),
      ...rows.map(([keys, desc]) => h('div', { class: 'shortcut-row' },
        h('span', { class: 'keys' }, ...keys.split(' / ').map((k) => h('kbd', {}, k))),
        h('span', { class: 'desc' }, desc),
      )),
    ));
  }
  openModal({ title: 'Pintasan Keyboard', body, wide: true });
}

