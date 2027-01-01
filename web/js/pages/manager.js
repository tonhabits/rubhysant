// Manager — release version picker, WebGL preview gallery and in-app docs.

import { api } from '../api.js';
import { app, DEFAULT_PALETTE } from '../store.js';
import { t, L } from '../i18n.js';
import { h, icon, toast, clear, esc, copyText, wireTablist } from '../ui.js';
import { sound } from '../audio.js';
import { NdimRenderer } from '../renderer.js';

// Each room keeps its nav label (nav.<route>) and gains a one-line description;
// both are translated at render time, so the Manager follows the language toggle.
const ROUTE_PREVIEWS = [
  ['observatory', 'mgr.route.observatory', 'orbit'],
  ['play', 'mgr.route.play', 'cube'],
  ['ladder', 'mgr.route.ladder', 'stairs'],
  ['arena', 'mgr.route.arena', 'trophy'],
  ['bazaar', 'mgr.route.bazaar', 'bag'],
  ['commons', 'mgr.route.commons', 'chat'],
  ['studio', 'mgr.route.studio', 'wand'],
  ['codex', 'mgr.route.codex', 'book'],
  ['profile', 'mgr.route.profile', 'user'],
  ['feedback', 'mgr.route.feedback', 'flag'],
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
    h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('mgr.eyebrow')),
    h('h1', { style: { marginBottom: '6px' } }, t('mgr.title')),
    h('p', { class: 'muted', style: { margin: '0 0 12px', fontSize: '13.5px' } },
      t('mgr.lead')),
    h('div', { class: 'row wrap', id: 'mgr-status' }, h('span', { class: 'chip' }, t('mgr.loadingVersions'))),
  );

  // ── Version picker ────────────────────────────────────────────────────
  const versionList = h('div', { class: 'col', style: { gap: '8px' } });
  const versionCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('mgr.pick.eyebrow')), h('h3', {}, t('mgr.pick.title'))),
      h('span', { class: 'chip cyan' }, t('mgr.verified')),
    ),
    h('p', { class: 'muted small', style: { marginTop: '0' } },
      t('mgr.pick.lead')),
    versionList,
  );

  // ── Manager locations & data ──────────────────────────────────────────
  const locationBox = h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'small muted' }, t('mgr.loc.loading')));

  // The data directory is the one thing a player may want to move, so it is
  // editable here instead of being an environment variable only the CLI knows.
  const dataDirInput = h('input', {
    type: 'text', id: 'mgr-data-dir', value: '',
    placeholder: t('mgr.dataDir.ph'), spellcheck: 'false', autocomplete: 'off',
    'aria-label': t('mgr.dataDir.label'),
  });
  const dataDirChip = h('span', { class: 'chip' }, t('mgr.dataDir.srcDefault'));
  const dataDirSave = h('button', { class: 'btn btn-sm btn-primary', id: 'mgr-data-dir-save' }, t('mgr.dataDir.save'));
  const dataDirNote = h('p', { class: 'muted small', style: { margin: '0' } }, t('mgr.dataDir.hint'));
  const dataDirBox = h('div', { class: 'col', style: { gap: '6px', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--line)' } },
    h('div', { class: 'row wrap', style: { justifyContent: 'space-between', gap: '6px', alignItems: 'center' } },
      h('span', { class: 'small muted' }, t('mgr.dataDir.label')),
      dataDirChip,
    ),
    h('div', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } }, dataDirInput, dataDirSave),
    dataDirNote,
  );

  const locationCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('mgr.loc.eyebrow')), h('h3', {}, t('mgr.loc.title'))),
      h('span', { class: 'chip green' }, t('mgr.loc.safe')),
    ),
    locationBox,
    dataDirBox,
  );

  // ── WebGL preview ─────────────────────────────────────────────────────
  const previewCanvas = h('canvas', { role: 'img', 'aria-label': t('mgr.prev.canvas') });
  const previewSelect = h('select', { 'aria-label': t('mgr.prev.select') });
  const previewLabel = h('span', { class: 'chip cyan' }, '4D · Tesseract');
  const previewCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('mgr.prev.eyebrow')), h('h3', {}, t('mgr.prev.title'))),
      previewLabel,
    ),
    h('div', { class: 'mgr-preview' },
      h('div', { class: 'mgr-canvas-wrap' }, previewCanvas),
      h('div', { class: 'col', style: { gap: '8px' } },
        h('div', { class: 'field' }, h('label', {}, t('mgr.prev.label')), previewSelect),
        h('p', { class: 'muted small', style: { margin: '0' } }, t('mgr.prev.lead')),
      ),
    ),
    h('div', { class: 'mgr-routes' }, ...ROUTE_PREVIEWS.map(([route, descKey, ico]) => {
      const label = t('nav.' + route);
      return h('div', { class: 'card pad mgr-route' },
        h('div', { class: 'row', style: { gap: '8px', marginBottom: '6px' } }, h('span', { class: 'mgr-ico', html: icon(ico) }), h('b', {}, label)),
        h('p', { class: 'muted small', style: { margin: '0 0 10px' } }, t(descKey)),
        h('button', { class: 'btn btn-sm btn-soft', onClick: () => { sound.click(); app.go('#/' + route); } }, t('mgr.prev.open', { label })),
      );
    })),
  );

  // ── Docs ──────────────────────────────────────────────────────────────
  // The chip row picks which document the panel below shows, so it is a real
  // tablist: every chip is a tab that owns the panel. The strip is built once
  // and only its state is synced, so opening a doc keeps the focus a keyboard
  // user just moved with the arrow keys.
  const docChips = wireTablist(h('div', { class: 'row wrap', role: 'tablist', 'aria-labelledby': 'mgr-docs-title', style: { gap: '6px', marginBottom: '10px' } }));
  const docBody = h('div', { class: 'mgr-doc-body', role: 'tabpanel', id: 'mgr-doc-panel' }, h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('mgr.docs.loading')));
  const docsCard = h('section', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 10px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('mgr.docs.eyebrow')), h('h3', { id: 'mgr-docs-title' }, t('mgr.docs.title'))),
      h('span', { class: 'chip' }, t('mgr.docs.chip')),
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
    box.appendChild(h('span', { class: 'chip green' }, t('mgr.chip.activeVersion', { version: v.version || app.version || '?' })));
    box.appendChild(h('span', { class: 'chip' }, t('mgr.chip.api', { version: v.api_version || '1', protocol: v.protocol || 'rubhysant-http-v1+ws-v1' })));
    box.appendChild(h('span', { class: 'chip' }, t('mgr.chip.schema', { version: v.schema_version ?? '?' })));
    box.appendChild(h('span', { class: 'chip cyan' }, t('mgr.chip.data', { dir: v.data_dir || 'default' })));
    if (v.min_client) box.appendChild(h('span', { class: 'chip' }, t('mgr.chip.minClient', { version: v.min_client })));
    if (managerInfo) {
      box.appendChild(h('span', { class: 'chip ' + (managerInfo.active ? 'green' : '') }, managerInfo.active ? t('mgr.chip.managerActive', { tag: managerInfo.active }) : t('mgr.chip.managerNone')));
      box.appendChild(h('span', { class: 'chip' }, t('mgr.chip.installed', { count: (managerInfo.installed || []).length || 0 })));
    }
    if (installingTag) box.appendChild(h('span', { class: 'chip cyan' }, t('mgr.chip.installing', { tag: installingTag })));
  };

  const renderLocation = () => {
    clear(locationBox);
    const m = managerInfo;
    if (!m) {
      locationBox.appendChild(h('div', { class: 'small muted' }, t('mgr.loc.unavailable')));
      return;
    }
    const row = (label, value, copy) => h('div', { class: 'row wrap', style: { justifyContent: 'space-between', gap: '8px', alignItems: 'center' } },
      h('span', { class: 'small muted' }, label),
      h('span', { class: 'row wrap', style: { gap: '6px', alignItems: 'center' } },
        h('span', { class: 'mono small', style: { overflowWrap: 'anywhere' } }, value || '—'),
        copy && value ? h('button', {
          class: 'btn btn-sm btn-ghost',
          title: t('mgr.loc.copyTitle'),
          'aria-label': t('mgr.loc.copyAria', { label }),
          onClick: async () => {
            const ok = await copyText(value);
            toast(ok ? t('mgr.loc.copied') : t('mgr.loc.copyFailedTitle'), value, ok ? 'success' : 'info');
          },
        }, icon('copy')) : null,
      ),
    );
    locationBox.appendChild(row(t('mgr.loc.activeVersion'), m.active || t('mgr.loc.none'), false));
    locationBox.appendChild(row(t('mgr.loc.home'), m.home, true));
    locationBox.appendChild(row(t('mgr.loc.versionsDir'), m.versions_dir, true));
    locationBox.appendChild(row(t('mgr.loc.dataDir'), m.data_dir, true));
    if (m.active_dir) locationBox.appendChild(row(t('mgr.loc.activeDir'), m.active_dir, true));
    locationBox.appendChild(h('p', { class: 'muted small', style: { margin: '4px 0 0' } },
      t('mgr.loc.note')));
    dataDirInput.value = m.data_dir || '';
    clear(dataDirChip);
    dataDirChip.className = 'chip' + (m.data_dir_custom ? ' cyan' : '');
    dataDirChip.appendChild(document.createTextNode(m.data_dir_custom ? t('mgr.dataDir.srcCustom') : t('mgr.dataDir.srcDefault')));
    clear(dataDirNote);
    dataDirNote.appendChild(document.createTextNode(t('mgr.dataDir.hint')));
    // Honesty: the running server still writes to the directory it opened, so
    // the old one stays in use until the next launch.
    if (m.running_data_dir && m.data_dir && m.running_data_dir !== m.data_dir) {
      dataDirNote.appendChild(h('br'));
      dataDirNote.appendChild(document.createTextNode(t('mgr.dataDir.running', { dir: m.running_data_dir })));
    }
    const launchCmd = m.active_dir ? m.active_dir + '/rubhysant serve --addr 127.0.0.1:8787 --data-dir "' + m.data_dir + '"' : '';
    if (launchCmd) {
      locationBox.appendChild(h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '4px', alignItems: 'center' } },
        h('span', { class: 'mono small muted', style: { overflowWrap: 'anywhere' } }, launchCmd),
        h('button', {
          class: 'btn btn-sm btn-soft',
          onClick: async () => {
            const ok = await copyText(launchCmd);
            toast(ok ? t('mgr.loc.launchCopied') : t('mgr.loc.launchCopyTitle'), launchCmd, ok ? 'success' : 'info');
          },
        }, icon('copy') + '<span>' + esc(t('mgr.loc.copyLaunch')) + '</span>'),
      ));
    }
  };

  const saveDataDir = async () => {
    const path = (dataDirInput.value || '').trim();
    try {
      const res = await api.post('/manager/data-dir', { path });
      const body = res.restart_required ? t('mgr.dataDir.savedBody', { dir: res.data_dir }) : t('mgr.dataDir.savedNow');
      toast(t('mgr.dataDir.savedTitle'), body, 'success');
      sound.click();
      managerInfo = await api.get('/manager');
      renderLocation();
      renderStatus();
      return res;
    } catch (e) {
      toast(t('toast.error'), e?.message || String(e), 'error');
      return null;
    }
  };
  dataDirSave.addEventListener('click', saveDataDir);
  dataDirInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') saveDataDir(); });

  const switchVersion = async (tag) => {
    try {
      const res = await api.post('/manager/use', { tag });
      toast(t('mgr.toast.switchedTitle'), t('mgr.toast.switchedBody', { tag }), 'success');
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
      toast(t('mgr.toast.installedTitle'), t('mgr.toast.installedBody', { tag }), 'success');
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
      versionList.appendChild(h('div', { class: 'empty' }, t('mgr.versions.empty')));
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
            isCurrent ? h('span', { class: 'chip green' }, t('mgr.ver.running')) : null,
            isActive ? h('span', { class: 'chip green' }, t('mgr.ver.managerActive')) : isInstalled ? h('span', { class: 'chip cyan' }, t('mgr.ver.installed')) : h('span', { class: 'chip' }, t('mgr.ver.available')),
            v.date ? h('span', { class: 'small muted' }, v.date) : null,
            v.source === 'github' ? h('span', { class: 'chip cyan' }, 'GitHub') : null,
          ),
          h('div', { class: 'row wrap', style: { gap: '6px' } },
            !isInstalled ? h('button', { class: 'btn btn-sm btn-primary', disabled: !!installingTag, onClick: () => installVersion(v.tag) }, icon('download') + '<span>' + esc(installingTag === v.tag ? t('mgr.ver.installing') : t('mgr.ver.install')) + '</span>') : null,
            isInstalled ? h('button', { class: 'btn btn-sm btn-soft', disabled: !!installingTag, onClick: () => installVersion(v.tag) }, icon('refresh') + '<span>' + esc(installingTag === v.tag ? t('mgr.ver.reinstalling') : t('mgr.ver.reinstall')) + '</span>') : null,
            isInstalled && !isActive ? h('button', { class: 'btn btn-sm btn-primary', disabled: !!installingTag, onClick: () => switchVersion(v.tag) }, icon('check') + '<span>' + esc(t('mgr.ver.activate')) + '</span>') : null,
            h('button', {
              class: 'btn btn-sm btn-soft',
              onClick: async () => {
                const cmd = 'rubhysant manager install ' + v.tag;
                const ok = await copyText(cmd);
                toast(ok ? t('mgr.ver.copyDone') : t('mgr.ver.copyTitle'), cmd, ok ? 'success' : 'info');
              },
            }, icon('copy') + '<span>' + esc(t('mgr.ver.copyInstall')) + '</span>'),
            h('button', {
              class: 'btn btn-sm',
              onClick: async () => {
                const cmd = 'rubhysant manager use ' + v.tag;
                const ok = await copyText(cmd);
                toast(ok ? t('mgr.ver.copyDone') : t('mgr.ver.copyTitle'), cmd, ok ? 'success' : 'info');
              },
            }, icon('refresh') + '<span>' + esc(t('mgr.ver.copyUse')) + '</span>'),
          ),
        ),
        h('div', { class: 'col', style: { gap: '4px', marginTop: '8px' } },
          h('div', { class: 'small muted' }, t('mgr.ver.linux'), h('span', { class: 'mono' }, lin?.file || '—'), lin?.sha256 ? h('span', { class: 'mono muted' }, ' · sha256 ' + shortHash(lin.sha256)) : null),
          h('div', { class: 'small muted' }, t('mgr.ver.windows'), h('span', { class: 'mono' }, win?.file || '—'), win?.sha256 ? h('span', { class: 'mono muted' }, ' · sha256 ' + shortHash(win.sha256)) : null),
        ),
        h('div', { class: 'row wrap', style: { gap: '8px', marginTop: '8px' } },
          lin?.url ? h('a', { class: 'btn btn-sm btn-ghost', href: lin.url, target: '_blank', rel: 'noopener' }, icon('download') + '<span>' + esc(t('mgr.ver.downloadLinux')) + '</span>') : null,
          win?.url ? h('a', { class: 'btn btn-sm btn-ghost', href: win.url, target: '_blank', rel: 'noopener' }, icon('download') + '<span>' + esc(t('mgr.ver.downloadWindows')) + '</span>') : null,
          v.notes ? h('button', { class: 'btn btn-sm btn-ghost', onClick: () => openDoc(v.notes) }, icon('book') + '<span>' + esc(t('mgr.ver.notes')) + '</span>') : null,
        ),
      );
      versionList.appendChild(row);
    }
  };

  const docTabId = (name) => 'mgr-doc-' + String(name).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();

  const renderDocChips = () => {
    if (docChips.childElementCount !== docsList.length) {
      clear(docChips);
      for (const d of docsList) {
        docChips.appendChild(h('button', {
          class: 'chip-btn',
          role: 'tab',
          id: docTabId(d.name),
          'aria-controls': 'mgr-doc-panel',
          onClick: () => openDoc(d.name),
        }, d.title));
      }
    }
    let openTab = null;
    for (const d of docsList) {
      const tab = document.getElementById(docTabId(d.name));
      if (!tab) continue;
      const active = d.name === activeDoc;
      tab.className = 'chip-btn' + (active ? ' active' : '');
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.setAttribute('tabindex', active ? '0' : '-1');
      tab.style.borderColor = active ? 'var(--cyan)' : '';
      tab.style.color = active ? 'var(--cyan)' : '';
      if (active) openTab = tab;
    }
    // The panel names the tab that opened it, and falls back to the card
    // heading when a release note was opened from a version row instead.
    docBody.setAttribute('aria-labelledby', openTab ? openTab.id : 'mgr-docs-title');
  };

  const openDoc = async (name) => {
    activeDoc = name;
    renderDocChips();
    clear(docBody);
    docBody.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('mgr.docs.loading')));
    try {
      const res = await api.get('/docs/' + encodeURI(name));
      if (disposed) return;
      clear(docBody);
      docBody.appendChild(h('div', { class: 'md' , html: renderMarkdown(res.content) }));
    } catch (e) {
      if (disposed) return;
      clear(docBody);
      docBody.appendChild(h('div', { class: 'empty' }, h('b', {}, t('mgr.docs.unavailable')), e?.message || String(e)));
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
    versionInfo = { version: app.version || '?' };
  }
  if (!disposed) renderStatus();
  const loadManager = api.get('/manager').then((res) => { managerInfo = res; renderLocation(); }).catch(() => { renderLocation(); });
  const loadDocs = api.get('/docs').then((res) => { docsList = res.docs || []; }).catch(() => { docsList = []; });
  const loadManifest = fetch('/releases.json').then((r) => r.ok ? r.json() : null).then((m) => { if (m) manifest = m; }).catch(() => {});
  await Promise.allSettled([loadDocs, loadManifest, loadManager]);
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
