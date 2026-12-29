// Manager — release version picker, WebGL preview gallery and in-app docs.

import { api } from '../api.js';
import { app, DEFAULT_PALETTE } from '../store.js';
import { t, L } from '../i18n.js';
import { h, icon, toast, clear, esc, copyText } from '../ui.js';
import { sound } from '../audio.js';
import { NdimRenderer } from '../renderer.js';

const ROUTE_PREVIEWS = [
  ['observatory', 'Observatorium', 'orbit', 'Dasbor semesta: tantangan harian, aktivitas live, dan statistik.'],
  ['play', 'Ruang Main', 'cube', 'Play Lab WebGL2: 34 dunia 2D–10D, solver, replay, room.'],
  ['ladder', 'Tangga Dimensi', 'stairs', 'Lima akta ujian bertingkat dengan bintang dan hadiah.'],
  ['arena', 'Arena', 'trophy', 'Papan peringkat, event musiman, dan balapan room langsung.'],
  ['bazaar', 'Bazaar', 'bag', 'Karya komunitas: skin, langit, suara, paket, dan template.'],
  ['commons', 'Commons', 'chat', 'Transmisi, komentar, kru, ekspedisi, dan obrolan live.'],
  ['studio', 'Studio', 'wand', 'Forge ekspedisi, atelier skin, arsitek event, blueprint.'],
  ['codex', 'Codex', 'book', 'Ensiklopedia semesta: 34 dunia, dimensi, dan arsitektur.'],
  ['profile', 'Profil', 'user', 'Pencapaian, inventaris, statistik, dan pengaturan.'],
  ['feedback', 'Masukan', 'flag', 'Papan masukan komunitas dan inbox pemilik.'],
];

function renderMarkdown(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let inList = false;
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|#[^)\s]+|docs\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (line.startsWith('```')) {
      closeList();
      if (inCode) { out.push('</code></pre>'); inCode = false; } else { out.push('<pre class="md-pre"><code>'); inCode = true; }
      continue;
    }
    if (inCode) { out.push(esc(raw) + '\n'); continue; }
    if (!line.trim()) { closeList(); continue; }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      const lvl = Math.min(heading[1].length + 1, 5);
      out.push(`<h${lvl} class="md-h">${inline(heading[2])}</h${lvl}>`);
      continue;
    }
    const item = line.match(/^\s*[-*]\s+(.*)$/);
    if (item) {
      if (!inList) { out.push('<ul class="md-list">'); inList = true; }
      out.push(`<li>${inline(item[1])}</li>`);
      continue;
    }
    closeList();
    if (/^\|/.test(line)) {
      out.push(`<div class="md-row mono small">${inline(line)}</div>`);
    } else {
      out.push(`<p class="md-p">${inline(line)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  if (inCode) out.push('</code></pre>');
  return out.join('');
}

function shortHash(s) {
  const v = String(s || '');
  return v.length > 16 ? v.slice(0, 12) + '…' + v.slice(-4) : v;
}

export async function renderManager(view) {
  let disposed = false;
  let renderer = null;
  let previewTimer = null;
  let previewIndex = 0;
  let versionInfo = null;
  let managerInfo = null;
  let installingTag = null;
  let manifest = { versions: [] };
  let remoteReleases = [];
  let docsList = [];
  let activeDoc = 'README.md';

  clear(view);
  const root = h('div', { class: 'manager-grid col', style: { gap: '14px' } });
  view.appendChild(root);

  const hero = h('section', { class: 'card pad fade-up' },
    h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'MANAGER RILIS'),
    h('h1', { style: { marginBottom: '6px' } }, 'Manajer Versi & Semesta'),
    h('p', { class: 'muted', style: { margin: '0 0 12px', fontSize: '13.5px' } },
      'Satu aplikasi untuk memilih versi rilis, memverifikasi sha256, berpindah versi tanpa menyentuh data pengguna, melihat pratinjau semua ruang, dan membaca dokumentasi lengkap tanpa membuka GitHub.'),
    h('div', { class: 'row wrap', id: 'mgr-status' }, h('span', { class: 'chip' }, 'Memuat versi…')),
  );

  // ── Version picker ────────────────────────────────────────────────────
  const versionList = h('div', { class: 'col', style: { gap: '8px' } });
  const versionCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'PEMILIH VERSI'), h('h3', {}, 'Versi Rilis & Ganti Versi')),
      h('span', { class: 'chip cyan' }, 'sha256 terverifikasi'),
    ),
    h('p', { class: 'muted small', style: { marginTop: '0' } },
      'Data pengguna (profil, room, data-dir) disimpan terpisah di direktori data tetap dan tidak pernah disentuh saat instal ulang atau ganti versi. Perintah manager mengganti versi aktif secara atomik setelah checksum cocok.'),
    versionList,
  );

  // ── Manager locations & data ──────────────────────────────────────────
  const locationBox = h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'small muted' }, 'Memuat lokasi manager…'));
  const locationCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'LOKASI & DATA'), h('h3', {}, 'Manajer, Versi & Data Pengguna')),
      h('span', { class: 'chip green' }, 'data aman'),
    ),
    locationBox,
  );

  // ── WebGL preview ─────────────────────────────────────────────────────
  const previewCanvas = h('canvas', { role: 'img', 'aria-label': 'Pratinjau 3D puzzle RUBHYSANT' });
  const previewSelect = h('select', { 'aria-label': 'Pilih puzzle pratinjau' });
  const previewLabel = h('span', { class: 'chip cyan' }, '4D · Tesseract');
  const previewCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'PRATINJAU 3D / WEBGL'), h('h3', {}, 'Semua Ruang Utama')),
      previewLabel,
    ),
    h('div', { class: 'mgr-preview' },
      h('div', { class: 'mgr-canvas-wrap' }, previewCanvas),
      h('div', { class: 'col', style: { gap: '8px' } },
        h('div', { class: 'field' }, h('label', {}, 'Puzzle pratinjau'), previewSelect),
        h('p', { class: 'muted small', style: { margin: '0' } }, 'Render WebGL2 langsung di aplikasi. Ganti puzzle untuk melihat geometri 2D–10D; semua ruang utama dapat dibuka dari daftar di bawah.'),
      ),
    ),
    h('div', { class: 'mgr-routes' }, ...ROUTE_PREVIEWS.map(([route, label, ico, desc]) =>
      h('div', { class: 'card pad mgr-route' },
        h('div', { class: 'row', style: { gap: '8px', marginBottom: '6px' } }, h('span', { class: 'mgr-ico', html: icon(ico) }), h('b', {}, label)),
        h('p', { class: 'muted small', style: { margin: '0 0 10px' } }, desc),
        h('button', { class: 'btn btn-sm btn-soft', onClick: () => { sound.click(); app.go('#/' + route); } }, 'Buka ' + label + ' →'),
      ),
    )),
  );

  // ── Docs ──────────────────────────────────────────────────────────────
  const docChips = h('div', { class: 'row wrap', style: { gap: '6px', marginBottom: '10px' } });
  const docBody = h('div', { class: 'mgr-doc-body' }, h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Memuat dokumen…'));
  const docsCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'DOKUMENTASI IN-APP'), h('h3', {}, 'README, LOOP & Panduan')),
      h('span', { class: 'chip' }, 'tanpa GitHub'),
    ),
    docChips,
    docBody,
  );

  root.appendChild(hero);
  root.appendChild(versionCard);
  root.appendChild(locationCard);
  root.appendChild(previewCard);
  root.appendChild(docsCard);

  // ── Renderers ─────────────────────────────────────────────────────────
  const renderStatus = () => {
    const box = root.querySelector('#mgr-status');
    if (!box) return;
    clear(box);
    const v = versionInfo || {};
    box.appendChild(h('span', { class: 'chip green' }, 'Versi aktif v' + (v.version || app.version || '?')));
    box.appendChild(h('span', { class: 'chip' }, 'API v' + (v.api_version || '1') + ' · ' + (v.protocol || 'rubhysant-http-v1+ws-v1')));
    box.appendChild(h('span', { class: 'chip' }, 'Skema data v' + (v.schema_version ?? '?')));
    box.appendChild(h('span', { class: 'chip cyan' }, 'Data: ' + (v.data_dir || 'default')));
    if (v.min_client) box.appendChild(h('span', { class: 'chip' }, 'Klien min v' + v.min_client));
    if (managerInfo) {
      box.appendChild(h('span', { class: 'chip ' + (managerInfo.active ? 'green' : '') }, managerInfo.active ? 'Manager aktif: ' + managerInfo.active : 'Manager: belum ada versi terpasang'));
      box.appendChild(h('span', { class: 'chip' }, 'Terpasang: ' + ((managerInfo.installed || []).length || 0)));
    }
    if (installingTag) box.appendChild(h('span', { class: 'chip cyan' }, 'Memasang ' + installingTag + '…'));
  };

  const renderLocation = () => {
    clear(locationBox);
    const m = managerInfo;
    if (!m) {
      locationBox.appendChild(h('div', { class: 'small muted' }, 'Status manager belum tersedia.'));
      return;
    }
    const row = (label, value, copy) => h('div', { class: 'row wrap', style: { justifyContent: 'space-between', gap: '8px', alignItems: 'center' } },
      h('span', { class: 'small muted' }, label),
      h('span', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } },
        h('span', { class: 'mono small', style: { overflowWrap: 'anywhere' } }, value || '—'),
        copy && value ? h('button', {
          class: 'btn btn-sm btn-ghost',
          title: 'Salin',
          onClick: async () => {
            const ok = await copyText(value);
            toast(ok ? 'Disalin' : 'Lokasi manager', value, ok ? 'success' : 'info');
          },
        }, icon('copy')) : null,
      ),
    );
    locationBox.appendChild(row('Versi manager aktif', m.active || 'belum ada', false));
    locationBox.appendChild(row('Home manager', m.home, true));
    locationBox.appendChild(row('Folder versi terpasang', m.versions_dir, true));
    locationBox.appendChild(row('Data pengguna (tidak disentuh)', m.data_dir, true));
    if (m.active_dir) locationBox.appendChild(row('Folder versi aktif', m.active_dir, true));
    locationBox.appendChild(h('p', { class: 'muted small', style: { margin: '4px 0 0' } },
      'Instal, pasang ulang, atau ganti versi hanya menulis ke folder versi dan current.json. Profil, room, dan seluruh data pengguna tetap di direktori data di atas.'));
    const launchCmd = m.active_dir ? m.active_dir + '/rubhysant serve --addr 127.0.0.1:8787 --data-dir "' + m.data_dir + '"' : '';
    if (launchCmd) {
      locationBox.appendChild(h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '4px', alignItems: 'center' } },
        h('span', { class: 'mono small muted', style: { overflowWrap: 'anywhere' } }, launchCmd),
        h('button', {
          class: 'btn btn-sm btn-soft',
          onClick: async () => {
            const ok = await copyText(launchCmd);
            toast(ok ? 'Perintah disalin' : 'Perintah jalankan', launchCmd, ok ? 'success' : 'info');
          },
        }, icon('copy') + '<span>Salin perintah jalankan</span>'),
      ));
    }
  };

  const switchVersion = async (tag) => {
    try {
      const res = await api.post('/manager/use', { tag });
      toast('Versi aktif diganti', tag + ' akan dipakai pada peluncuran berikutnya. Data pengguna tidak disentuh.', 'success');
      sound.click();
      managerInfo = await api.get('/manager');
      renderStatus();
      renderLocation();
      renderVersions();
      return res;
    } catch (e) {
      toast(t('toast.error'), e?.message || String(e), 'error');
      return null;
    }
  };

  const installVersion = async (tag) => {
    if (installingTag) return null;
    installingTag = tag;
    renderStatus();
    renderVersions();
    try {
      const res = await api.post('/manager/install', { tag });
      toast('Versi terpasang', tag + ' lolos verifikasi sha256 dan aktif untuk peluncuran berikutnya. Data pengguna tidak disentuh.', 'success');
      sound.click();
      managerInfo = await api.get('/manager');
      renderLocation();
      return res;
    } catch (e) {
      toast(t('toast.error'), e?.message || String(e), 'error');
      return null;
    } finally {
      installingTag = null;
      renderStatus();
      renderVersions();
    }
  };

  const renderVersions = () => {
    clear(versionList);
    const currentTag = 'v' + ((versionInfo && versionInfo.version) || '0.0.0');
    const installed = managerInfo?.installed || [];
    const activeTag = managerInfo?.active || null;
    const byTag = new Map();
    for (const item of manifest.versions || []) byTag.set(item.tag, { ...item, source: 'manifest' });
    for (const rel of remoteReleases || []) {
      const tag = rel.tag_name || rel.tag;
      if (!tag) continue;
      const prev = byTag.get(tag) || {};
      const assets = { ...(prev.assets || {}) };
      for (const a of rel.assets || []) {
        if (/linux-x86_64\.tar\.gz$/.test(a.name)) assets['linux-x86_64'] = { ...(assets['linux-x86_64'] || {}), file: a.name, url: a.browser_download_url, size: a.size };
        if (/windows-x86_64\.zip$/.test(a.name)) assets['windows-x86_64'] = { ...(assets['windows-x86_64'] || {}), file: a.name, url: a.browser_download_url, size: a.size };
      }
      byTag.set(tag, { ...prev, tag, version: (tag || '').replace(/^v/, ''), date: (rel.published_at || '').slice(0, 10), assets, source: 'github' });
    }
    const versions = [...byTag.values()].sort((a, b) => String(b.tag).localeCompare(String(a.tag), undefined, { numeric: true }));
    if (!versions.length) {
      versionList.appendChild(h('div', { class: 'empty' }, 'Belum ada daftar versi. Periksa koneksi atau web/releases.json.'));
      return;
    }
    for (const v of versions) {
      const isCurrent = v.tag === currentTag;
      const isInstalled = installed.includes(v.tag);
      const isActive = activeTag === v.tag;
      const lin = v.assets?.['linux-x86_64'];
      const win = v.assets?.['windows-x86_64'];
      const row = h('div', { class: 'card pad mgr-version' + (isCurrent ? ' current' : '') },
        h('div', { class: 'row wrap', style: { justifyContent: 'space-between', gap: '8px' } },
          h('div', { class: 'row wrap', style: { gap: '8px' } },
            h('b', { class: 'mono' }, v.tag),
            isCurrent ? h('span', { class: 'chip green' }, '● BERJALAN') : null,
            isActive ? h('span', { class: 'chip green' }, '● AKTIF DI MANAGER') : isInstalled ? h('span', { class: 'chip cyan' }, 'terpasang') : h('span', { class: 'chip' }, 'tersedia'),
            v.date ? h('span', { class: 'small muted' }, v.date) : null,
            v.source === 'github' ? h('span', { class: 'chip cyan' }, 'GitHub') : null,
          ),
          h('div', { class: 'row wrap', style: { gap: '6px' } },
            !isInstalled ? h('button', { class: 'btn btn-sm btn-primary', disabled: !!installingTag, onClick: () => installVersion(v.tag) }, icon('download') + '<span>' + (installingTag === v.tag ? 'Memasang…' : 'Pasang') + '</span>') : null,
            isInstalled ? h('button', { class: 'btn btn-sm btn-soft', disabled: !!installingTag, onClick: () => installVersion(v.tag) }, icon('refresh') + '<span>' + (installingTag === v.tag ? 'Memasang ulang…' : 'Pasang ulang') + '</span>') : null,
            isInstalled && !isActive ? h('button', { class: 'btn btn-sm btn-primary', disabled: !!installingTag, onClick: () => switchVersion(v.tag) }, icon('check') + '<span>Jadikan aktif</span>') : null,
            h('button', {
              class: 'btn btn-sm btn-soft',
              onClick: async () => {
                const cmd = 'rubhysant manager install ' + v.tag;
                const ok = await copyText(cmd);
                toast(ok ? 'Perintah disalin' : 'Perintah manager', cmd, ok ? 'success' : 'info');
              },
            }, icon('copy') + '<span>Salin perintah pasang</span>'),
            h('button', {
              class: 'btn btn-sm',
              onClick: async () => {
                const cmd = 'rubhysant manager use ' + v.tag;
                const ok = await copyText(cmd);
                toast(ok ? 'Perintah disalin' : 'Perintah manager', cmd, ok ? 'success' : 'info');
              },
            }, icon('refresh') + '<span>Salin perintah ganti</span>'),
          ),
        ),
        h('div', { class: 'col', style: { gap: '4px', marginTop: '8px' } },
          h('div', { class: 'small muted' }, 'Linux (.tar.gz): ', h('span', { class: 'mono' }, lin?.file || '—'), lin?.sha256 ? h('span', { class: 'mono muted' }, ' · sha256 ' + shortHash(lin.sha256)) : null),
          h('div', { class: 'small muted' }, 'Windows (.zip): ', h('span', { class: 'mono' }, win?.file || '—'), win?.sha256 ? h('span', { class: 'mono muted' }, ' · sha256 ' + shortHash(win.sha256)) : null),
        ),
        h('div', { class: 'row wrap', style: { gap: '8px', marginTop: '8px' } },
          lin?.url ? h('a', { class: 'btn btn-sm btn-ghost', href: lin.url, target: '_blank', rel: 'noopener' }, icon('download') + '<span>Unduh Linux</span>') : null,
          win?.url ? h('a', { class: 'btn btn-sm btn-ghost', href: win.url, target: '_blank', rel: 'noopener' }, icon('download') + '<span>Unduh Windows</span>') : null,
          v.notes ? h('button', { class: 'btn btn-sm btn-ghost', onClick: () => openDoc(v.notes) }, icon('book') + '<span>Catatan rilis</span>') : null,
        ),
      );
      versionList.appendChild(row);
    }
  };

  const renderDocChips = () => {
    clear(docChips);
    for (const d of docsList) {
      docChips.appendChild(h('button', {
        class: 'chip-btn' + (d.name === activeDoc ? ' active' : ''),
        style: d.name === activeDoc ? { borderColor: 'var(--cyan)', color: 'var(--cyan)' } : null,
        onClick: () => openDoc(d.name),
      }, d.title));
    }
  };

  const openDoc = async (name) => {
    activeDoc = name;
    renderDocChips();
    clear(docBody);
    docBody.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Memuat dokumen…'));
    try {
      const res = await api.get('/docs/' + encodeURI(name));
      if (disposed) return;
      clear(docBody);
      docBody.appendChild(h('div', { class: 'md' , html: renderMarkdown(res.content) }));
    } catch (e) {
      if (disposed) return;
      clear(docBody);
      docBody.appendChild(h('div', { class: 'empty' }, h('b', {}, 'Dokumen tidak tersedia'), e?.message || String(e)));
    }
  };

  // ── Preview renderer ──────────────────────────────────────────────────
  const puzzles = (app.catalog?.puzzles || []).slice();
  for (const p of puzzles) previewSelect.appendChild(h('option', { value: p.id }, p.dim + 'D · ' + L(p, 'name')));
  const showPreview = (id) => {
    const p = puzzles.find((x) => x.id === id) || puzzles.find((x) => x.id === 'hyper-34') || puzzles[0];
    if (!p || !renderer) return;
    try {
      renderer.setPuzzle(p, p.palette || app.activeSkinColors || DEFAULT_PALETTE);
      previewLabel.textContent = p.dim + 'D · ' + L(p, 'name');
    } catch { /* renderer not ready */ }
  };
  previewSelect.addEventListener('change', () => showPreview(previewSelect.value));

  try {
    renderer = new NdimRenderer(previewCanvas, { autoRotate: true });
    if (renderer.ok) {
      previewSelect.value = puzzles.some((p) => p.id === 'hyper-34') ? 'hyper-34' : (puzzles[0]?.id || '');
      showPreview(previewSelect.value);
      previewTimer = setInterval(() => {
        if (disposed || !renderer?.engine || !renderer.state) return;
        const list = (app.catalog?.puzzles || []);
        const p = list[previewIndex++ % Math.max(list.length, 1)];
        if (p && p.id === previewSelect.value) showPreview(p.id);
      }, 5000);
    }
  } catch { /* WebGL unavailable; gallery still works */ }

  // ── Data load ─────────────────────────────────────────────────────────
  try {
    versionInfo = await api.get('/version');
    app.version = versionInfo.version;
  } catch (e) {
    versionInfo = { version: app.version || '0.2.0' };
  }
  if (!disposed) renderStatus();
  const loadManager = api.get('/manager').then((res) => { managerInfo = res; renderLocation(); }).catch(() => { renderLocation(); });
  const loadDocs = api.get('/docs').then((res) => { docsList = res.docs || []; }).catch(() => { docsList = []; });
  const loadManifest = fetch('/releases.json').then((r) => r.ok ? r.json() : null).then((m) => { if (m) manifest = m; }).catch(() => {});
  const loadRemote = fetch('https://api.github.com/repos/tonhabits/rubhysant/releases?per_page=20')
    .then((r) => r.ok ? r.json() : [])
    .then((list) => { if (Array.isArray(list)) remoteReleases = list; })
    .catch(() => {});
  await Promise.allSettled([loadDocs, loadManifest, loadRemote, loadManager]);
  if (disposed) return;
  renderVersions();
  renderDocChips();
  await openDoc(activeDoc);

  return () => {
    disposed = true;
    if (previewTimer) clearInterval(previewTimer);
    try { renderer?.destroy(); } catch { /* noop */ }
  };
}
