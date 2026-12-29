// Community feedback board + owner inbox.
// Anyone can send a feature request, bug report or idea straight to the
// owner's inbox from inside the app; the owner triages everything here.

import { api } from '../api.js';
import { app } from '../store.js';
import { h, icon, toast, openModal, timeAgo, clear, esc, copyText, fmtNum } from '../ui.js';
import { sound } from '../audio.js';
import { getLang } from '../i18n.js';

const REPO = 'https://github.com/tonhabits/rubhysant';

export const FEEDBACK_KINDS = {
  feature: { label: 'Fitur Baru', en: 'Feature', icon: 'sparkles', color: 'var(--cyan)' },
  bug: { label: 'Laporan Bug', en: 'Bug report', icon: 'flag', color: 'var(--red)' },
  idea: { label: 'Ide & Saran', en: 'Idea', icon: 'bolt', color: 'var(--amber)' },
  other: { label: 'Lainnya', en: 'Other', icon: 'chat', color: 'var(--violet)' },
};

export const FEEDBACK_STATUS = {
  new: { label: 'Baru', en: 'New', chip: 'cyan' },
  triaged: { label: 'Ditriase', en: 'Triaged', chip: 'violet' },
  planned: { label: 'Direncanakan', en: 'Planned', chip: 'amber' },
  in_progress: { label: 'Dikerjakan', en: 'In progress', chip: 'amber' },
  fixed: { label: 'Diperbaiki', en: 'Fixed', chip: 'green' },
  closed: { label: 'Ditutup', en: 'Closed', chip: '' },
  declined: { label: 'Ditolak', en: 'Declined', chip: 'red' },
};

export const FEEDBACK_PRIORITY = {
  low: { label: 'Rendah', en: 'Low', chip: '' },
  normal: { label: 'Normal', en: 'Normal', chip: 'cyan' },
  high: { label: 'Tinggi', en: 'High', chip: 'amber' },
  critical: { label: 'Kritis', en: 'Critical', chip: 'red' },
};

const kindMeta = (k) => FEEDBACK_KINDS[k] || FEEDBACK_KINDS.other;
const statusMeta = (s) => FEEDBACK_STATUS[s] || FEEDBACK_STATUS.new;
const prioMeta = (p) => FEEDBACK_PRIORITY[p] || FEEDBACK_PRIORITY.normal;
const kindLabel = (k) => (getLang() === 'en' ? kindMeta(k).en : kindMeta(k).label);
const statusLabel = (s) => (getLang() === 'en' ? statusMeta(s).en : statusMeta(s).label);

function deliveryLabel(d) {
  if (!d) return '—';
  if (d.status === 'delivered') return 'terkirim';
  if (d.status === 'failed') return 'gagal';
  if (d.status === 'pending') return 'mengirim…';
  if (d.status === 'skipped') return 'tidak aktif';
  return '—';
}

function deliveryDetail(d) {
  if (!d) return '—';
  const parts = [deliveryLabel(d)];
  if (d.attempts) parts.push(`${d.attempts}x percobaan`);
  if (d.http_status) parts.push(`HTTP ${d.http_status}`);
  if (d.last_attempt_at) parts.push(timeAgo(d.last_attempt_at));
  return parts.join(' · ');
}

function deliveryHistory(delivery) {
  const attempts = Array.isArray(delivery?.history) ? delivery.history.slice().reverse() : [];
  if (!attempts.length) return null;
  return h('div', { class: 'fb-manage-history' },
    h('label', {}, `Riwayat pengiriman webhook (${attempts.length})`),
    h('ol', { class: 'fb-history-list' },
      ...attempts.map((a) => h('li', { class: 'fb-history-item' },
        h('span', { class: `fb-history-dot ${a.status === 'failed' ? 'is-failed' : a.status === 'delivered' ? 'is-delivered' : ''}` }),
        h('div', { class: 'fb-history-body' },
          h('div', { class: 'fb-history-head' },
            h('b', {}, a.status === 'delivered' ? 'terkirim' : a.status === 'failed' ? 'gagal' : (a.status || '—')),
            a.attempts ? h('span', { class: 'small muted' }, `${a.attempts}x percobaan`) : null,
            a.http_status ? h('span', { class: 'small muted' }, `HTTP ${a.http_status}`) : null,
            a.at ? h('span', { class: 'small muted' }, timeAgo(a.at)) : null,
          ),
        ),
      )),
    ),
  );
}

async function retryWebhook(item, onDone) {
  try {
    await api.post(`/feedback/${item.id}/webhook-retry`);
    toast('Webhook dikirim ulang', 'Status pengiriman akan diperbarui setelah selesai.', 'success');
    sound.click();
    onDone?.();
    return true;
  } catch (e) {
    toast('Gagal mengirim ulang webhook', e?.message || String(e), 'error');
    return false;
  }
}

function currentRoute() {
  return location.hash.replace(/^#\/?/, '') || 'observatory';
}

function currentPuzzleId() {
  const m = location.hash.match(/^#\/play\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function githubUrl(kind, title, body, contact, page) {
  const template = kind === 'bug' ? 'bug_report.yml' : 'feature_request.yml';
  const full = `${body}\n\n— ${app.user?.display_name || 'Anonim'}\nHalaman: ${page || currentRoute()}\nKontak: ${contact || '-'}`;
  return `${REPO}/issues/new?template=${template}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(full)}`;
}

function openExternal(url) {
  try { window.open(url, '_blank', 'noopener,noreferrer'); } catch { /* ignore */ }
}

function feedbackTokens(text) {
  return String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
}

function similarFeedback(title, items) {
  const words = new Set(feedbackTokens(title));
  if (!words.size) return [];
  return items.map((item) => {
    const other = new Set(feedbackTokens((item.title || '') + ' ' + (item.body || '')));
    let overlap = 0;
    for (const w of words) if (other.has(w)) overlap++;
    return { item, overlap };
  }).filter((x) => x.overlap > 0).sort((a, b) => b.overlap - a.overlap || (b.item.votes || 0) - (a.item.votes || 0)).slice(0, 3);
}

function historyList(history) {
  const events = Array.isArray(history) ? history.slice().reverse() : [];
  if (!events.length) return null;
  return h('ol', { class: 'fb-history-list' },
    ...events.map((ev) => h('li', { class: 'fb-history-item' },
      h('span', { class: 'fb-history-dot' }),
      h('div', { class: 'fb-history-body' },
        h('div', { class: 'fb-history-head' },
          h('b', {}, statusLabel(ev.status || 'new')),
          ev.priority && ev.priority !== 'normal' ? h('span', { class: 'chip ' + prioMeta(ev.priority).chip }, prioMeta(ev.priority).label) : null,
          h('span', { class: 'small muted' }, timeAgo(ev.at || 0)),
        ),
        ev.note ? h('div', { class: 'fb-history-note' }, ev.note) : null,
        ev.by ? h('div', { class: 'small muted' }, 'oleh ' + ev.by) : null,
      ),
    )),
  );
}

// ── Send feedback modal ─────────────────────────────────────────────────

export function openFeedbackModal(opts = {}) {
  let kind = opts.kind || 'feature';
  const page = currentRoute();
  const puzzleId = currentPuzzleId();
  const kindRow = h('div', { class: 'fb-kind-row' });
  const titleIn = h('input', { type: 'text', placeholder: 'mis. Tambahkan mode latihan buta / perbaiki gerakan lebar 4D', 'aria-label': 'Judul masukan', maxlength: '120', value: opts.title || '' });
  const suggestEl = h('div', { class: 'fb-suggest' });
  let existing = [];
  let modal = null;
  const renderSuggestions = () => {
    clear(suggestEl);
    const matches = similarFeedback(titleIn.value, existing);
    if (!matches.length) return;
    suggestEl.appendChild(h('div', { class: 'fb-suggest-head' }, 'Mungkin sudah ada di papan:'));
    for (const { item } of matches) {
      suggestEl.appendChild(h('button', { type: 'button', class: 'fb-suggest-item', onClick: () => { modal?.close(); app.go('#/feedback'); } },
        h('span', { class: 'fb-suggest-title' }, item.title),
        h('span', { class: 'small muted' }, statusLabel(item.status) + ' · ' + (item.votes || 0) + ' dukungan'),
      ));
    }
  };
  titleIn.addEventListener('input', renderSuggestions);
  const bodyIn = h('textarea', { placeholder: 'Ceritakan fitur yang kamu inginkan, langkah mereproduksi bug, atau ide yang membuat semesta ini lebih hidup…', 'aria-label': 'Isi masukan', maxlength: '4000', rows: '6' });
  if (opts.body) bodyIn.value = opts.body;
  const contactIn = h('input', { type: 'text', placeholder: 'Username, email, atau Discord (opsional)', 'aria-label': 'Kontak (opsional)', maxlength: '120', value: app.user?.username || '' });
  const techChk = h('input', { type: 'checkbox', checked: true, style: { width: '16px', height: '16px' } });
  const ghBtn = h('button', { class: 'btn btn-sm btn-ghost', type: 'button' }, h('span', { html: icon('globe') }), 'Buka di GitHub');
  const renderKinds = () => {
    clear(kindRow);
    for (const [k, meta] of Object.entries(FEEDBACK_KINDS)) {
      kindRow.appendChild(h('button', {
        type: 'button', class: `fb-kind-btn ${kind === k ? 'active' : ''}`, style: { '--kc': meta.color },
        onClick: () => { kind = k; renderKinds(); sound.click(); },
      }, h('span', { class: 'fb-kind-ico', html: icon(meta.icon) }), kindLabel(k)));
    }
  };
  renderKinds();
  const form = h('div', { class: 'fb-form' },
    h('div', { class: 'field' }, h('label', {}, 'Jenis masukan'), kindRow),
    h('div', { class: 'field' }, h('label', {}, 'Judul singkat'), titleIn, suggestEl),
    h('div', { class: 'field' }, h('label', {}, 'Detail'), bodyIn),
    h('div', { class: 'field' }, h('label', {}, 'Kontak (opsional)'), contactIn),
    h('label', { class: 'row small muted', style: { gap: '8px', marginTop: '4px' } }, techChk, `Sertakan info teknis (halaman: ${page}${puzzleId ? ', puzzle: ' + puzzleId : ''}, peramban)`),
    h('div', { class: 'fb-form-note' },
      h('span', { html: icon('info') }),
      h('span', {}, 'Masukan tersimpan di inbox pemilik semesta dan tampil di papan komunitas. Kamu juga bisa membuka issue di GitHub agar bisa dilacak publik.'),
    ),
  );
  modal = openModal({
    title: 'Kirim Masukan ke Pemilik',
    body: form,
    wide: true,
    actions: [
      { label: 'Batal', kind: 'btn-ghost', onClick: (close) => close() },
      {
        label: 'Kirim ke Inbox',
        kind: 'btn-primary',
        onClick: async (close) => {
          const title = titleIn.value.trim();
          const text = bodyIn.value.trim();
          if (title.length < 3) { toast('Judul terlalu pendek', 'Minimal 3 karakter.', 'error'); titleIn.focus(); return; }
          if (text.length < 5) { toast('Detail terlalu pendek', 'Minimal 5 karakter.', 'error'); bodyIn.focus(); return; }
          const payload = {
            kind, title, body: text,
            contact: contactIn.value.trim(),
            page: techChk.checked ? page : '',
            puzzle_id: techChk.checked ? puzzleId : null,
            source: 'app',
          };
          try {
            const res = await api.post('/feedback', payload);
            sound.reward();
            close();
            app.refreshMe?.().catch(() => {});
            opts.onDone?.(res);
            const gh = res.github_url || githubUrl(kind, title, text, payload.contact, page);
            const delivered = res.delivered || {};
            const info = h('div', { class: 'fb-sent' },
              h('div', { class: 'fb-sent-ico', html: icon('check') }),
              h('h3', {}, 'Masukan terkirim!'),
              h('p', {}, `Terima kasih — "${title}" sudah masuk ke inbox pemilik semesta${delivered.webhook ? ' dan diteruskan ke webhook notifikasi' : ''}.`),
              h('p', { class: 'small muted' }, 'Kamu bisa memantau statusnya di papan komunitas. Untuk jejak publik, buka juga sebagai issue GitHub.'),
            );
            openModal({
              title: 'Terkirim ke Inbox',
              body: info,
              actions: [
                { label: 'Buka di GitHub', kind: 'btn-ghost', onClick: () => openExternal(gh) },
                { label: 'Lihat Papan', kind: '', onClick: (c) => { c(); app.go('#/feedback'); } },
                { label: 'Selesai', kind: 'btn-primary', onClick: (c) => c() },
              ],
            });
          } catch (e) {
            toast('Gagal mengirim', e?.message || String(e), 'error');
            sound.error();
          }
        },
      },
    ],
  });
  ghBtn.addEventListener('click', () => {
    const title = titleIn.value.trim() || 'Masukan RUBHYSANT';
    const text = bodyIn.value.trim() || '(tulis detail di sini)';
    openExternal(githubUrl(kind, title, text, contactIn.value.trim(), page));
  });
  modal.bodyEl.querySelector('.fb-form')?.appendChild(h('div', { class: 'row', style: { marginTop: '10px' } }, ghBtn));
  api.get('/feedback?sort=votes').then((res) => { existing = res.items || []; renderSuggestions(); }).catch(() => {});
  setTimeout(() => titleIn.focus(), 30);
}

// ── Owner manage modal ──────────────────────────────────────────────────

function openManageModal(item, onSaved) {
  const statusSel = h('select', { 'aria-label': 'Status masukan' }, ...Object.entries(FEEDBACK_STATUS).map(([k, m]) => h('option', { value: k, selected: k === item.status }, getLang() === 'en' ? m.en : m.label)));
  const prioSel = h('select', { 'aria-label': 'Prioritas masukan' }, ...Object.entries(FEEDBACK_PRIORITY).map(([k, m]) => h('option', { value: k, selected: k === item.priority }, getLang() === 'en' ? m.en : m.label)));
  const noteIn = h('textarea', { rows: '4', maxlength: '1000', 'aria-label': 'Catatan pemilik', placeholder: 'Catatan untuk pengirim (akan muncul di papan & notifikasi)…' });
  noteIn.value = item.owner_note || '';
  const body = h('div', { class: 'fb-manage' },
    h('div', { class: 'fb-manage-head' },
      h('span', { class: 'chip', style: { '--pc': kindMeta(item.kind).color } }, kindLabel(item.kind)),
      h('span', { class: `chip ${statusMeta(item.status).chip}` }, statusLabel(item.status)),
      h('span', { class: 'small muted' }, `${item.user_name} · ${timeAgo(item.created_at)}`),
    ),
    h('h3', { style: { margin: '8px 0' } }, item.title),
    h('p', { class: 'fb-body', style: { marginBottom: '12px' } }, item.body),
    h('div', { class: 'kv' }, h('span', {}, 'Kontak'), h('span', {}, item.contact || '—')),
    h('div', { class: 'kv' }, h('span', {}, 'Halaman'), h('span', { class: 'mono small' }, item.page || '—')),
    h('div', { class: 'kv' }, h('span', {}, 'Sumber'), h('span', {}, item.source || 'app')),
    item.delivery ? h('div', { class: 'kv' }, h('span', {}, 'Webhook'), h('span', {}, deliveryDetail(item.delivery))) : null,
    item.delivery ? deliveryHistory(item.delivery) : null,
    h('div', { class: 'form-grid', style: { marginTop: '12px' } },
      h('div', { class: 'field' }, h('label', {}, 'Status'), statusSel),
      h('div', { class: 'field' }, h('label', {}, 'Prioritas'), prioSel),
    ),
    h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, 'Catatan pemilik'), noteIn),
    Array.isArray(item.history) && item.history.length ? h('div', { class: 'fb-manage-history' }, h('label', {}, 'Riwayat perubahan'), historyList(item.history)) : null,
  );
  const actions = [
    { label: 'Buka Issue GitHub', kind: 'btn-ghost', onClick: () => openExternal(item.github_url || githubUrl(item.kind, item.title, item.body, item.contact, item.page)) },
  ];
  if (item.delivery?.configured && item.delivery.status !== 'pending') {
    actions.push({
      label: 'Kirim Ulang Webhook', kind: 'btn-ghost',
      onClick: async (close) => {
        if (await retryWebhook(item, onSaved)) close();
      },
    });
  }
  actions.push({ label: 'Batal', kind: 'btn-ghost', onClick: (c) => c() });
  actions.push({
    label: 'Simpan & Beri Tahu Pengirim', kind: 'btn-primary',
    onClick: async (close) => {
      try {
        await api.patch(`/feedback/${item.id}`, { status: statusSel.value, priority: prioSel.value, owner_note: noteIn.value.trim(), seen_by_owner: true });
        toast('Masukan diperbarui', 'Status & catatan tersimpan; pengirim mendapat notifikasi.', 'success');
        sound.click();
        close();
        onSaved?.();
      } catch (e) { toast('Gagal menyimpan', e?.message || String(e), 'error'); }
    },
  });
  openModal({
    title: 'Kelola Masukan',
    body,
    wide: true,
    actions,
  });
}

function toMarkdown(items) {
  return items.map((f) => `### [${kindLabel(f.kind)}] ${f.title}\n- Status: ${statusLabel(f.status)} · Prioritas: ${prioMeta(f.priority).label} · Votes: ${f.votes}\n- Dari: ${f.user_name}${f.contact ? ' (' + f.contact + ')' : ''} · ${new Date(f.created_at * 1000).toISOString()}\n- Halaman: ${f.page || '-'}\n\n${f.body}\n${f.owner_note ? '\n> Catatan pemilik: ' + f.owner_note + '\n' : ''}`).join('\n');
}

// ── Feedback page ───────────────────────────────────────────────────────

export async function renderFeedback(view, param, query) {
  let tab = query.tab || 'board';
  if (tab === 'inbox' && !app.me?.is_owner) tab = 'board';
  let kindFilter = query.kind || 'all';
  let statusFilter = query.status || 'all';
  let sort = query.sort || 'new';
  let search = query.q || '';
  let showArchived = false;
  let searchTimer = null;
  let data = null;
  let disposed = false;
  const selected = new Set();
  let selectionSync = () => {};

  const tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Masukan' });
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...tabsEl.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length].click();
    tabsEl.querySelector('.tab.active')?.focus();
  });
  const contentEl = h('div', { style: { marginTop: '14px' } });
  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'row wrap', style: { justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' } },
      h('div', { style: { flex: '1 1 320px' } },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'MASUKAN KOMUNITAS'),
        h('h1', { style: { marginBottom: '6px' } }, 'Papan Masukan & Inbox Pemilik'),
        h('p', { class: 'muted', style: { margin: 0, fontSize: '13.5px', maxWidth: '720px' } },
          'Punya ide fitur, menemukan bug, atau ingin mengusulkan sesuatu? Kirim langsung ke inbox pemilik semesta dari sini — atau buka issue di GitHub agar bisa dilacak publik.'),
      ),
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        h('button', { class: 'btn btn-primary', onClick: () => openFeedbackModal({ onDone: () => load() }) }, h('span', { html: icon('send') }), 'Kirim Masukan'),
        h('button', { class: 'btn btn-ghost', onClick: () => openExternal(`${REPO}/issues/new/choose`) }, h('span', { html: icon('globe') }), 'GitHub Issues'),
      ),
    ),
    h('div', { class: 'fb-flow' },
      h('span', {}, '1 · Tulis di aplikasi'), h('i', {}, '→'), h('span', {}, '2 · Masuk inbox pemilik'), h('i', {}, '→'), h('span', {}, '3 · Ditriase & dikerjakan'), h('i', {}, '→'), h('span', {}, '4 · Status diumumkan'),
    ),
  );

  function renderTabs() {
    clear(tabsEl);
    const defs = [['board', 'Papan Komunitas', 'chat'], ['mine', 'Masukan Saya', 'user']];
    if (app.me?.is_owner) defs.push(['inbox', 'Inbox Pemilik', 'crown']);
    for (const [id, label, ico] of defs) {
      const unread = id === 'inbox' ? app.me?.feedback_inbox?.unread || 0 : 0;
      tabsEl.appendChild(h('button', {
        class: `tab ${tab === id ? 'active' : ''}`,
        role: 'tab',
        'aria-selected': tab === id ? 'true' : 'false',
        onClick: () => { tab = id; selected.clear(); sound.click(); renderTabs(); load(); },
      }, h('span', { html: icon(ico) }), label, unread > 0 ? h('span', { class: 'fb-badge' }, String(unread)) : null));
    }
  }

  async function load() {
    if (disposed) return;
    clear(contentEl);
    contentEl.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Memuat masukan…'));
    try {
      const qs = new URLSearchParams();
      if (tab === 'inbox') qs.set('box', 'inbox');
      if (tab === 'inbox' && showArchived) qs.set('include_archived', '1');
      else if (tab === 'mine') qs.set('mine', '1');
      if (kindFilter !== 'all') qs.set('kind', kindFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());
      if (tab !== 'inbox') qs.set('sort', sort);
      data = await api.get(`/feedback?${qs.toString()}`);
      if (disposed) return;
      render();
    } catch (e) {
      clear(contentEl);
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, 'Gagal memuat masukan'), e?.message || String(e)));
    }
  }

  function vote(item) {
    api.post(`/feedback/${item.id}/vote`).then((res) => {
      const f = res.feedback;
      item.votes = f.votes; item.voted = f.voted;
      sound.click();
      render();
    }).catch((e) => toast('Gagal memilih', e?.message || String(e), 'error'));
  }

  function card(item, ownerView) {
    const km = kindMeta(item.kind);
    const sm = statusMeta(item.status);
    const pm = prioMeta(item.priority);
    const voteBtn = h('button', {
      class: `fb-vote ${item.voted ? 'on' : ''}`, title: 'Dukung masukan ini',
      onClick: (e) => { e.stopPropagation(); vote(item); },
    }, h('span', { class: 'fb-vote-arrow' }, '▲'), h('b', {}, fmtNum(item.votes)), h('small', {}, 'dukung'));
    const actions = [];
    if (app.me?.is_owner) actions.push(h('button', { class: 'btn btn-sm btn-soft', onClick: () => openManageModal(item, () => load()) }, h('span', { html: icon('edit') }), 'Kelola'));
    if (ownerView && item.delivery?.configured && item.delivery.status === 'failed') actions.push(h('button', { class: 'btn btn-sm btn-ghost', onClick: () => retryWebhook(item, () => load()) }, h('span', { html: icon('send') }), 'Kirim Ulang Webhook'));
    actions.push(h('button', { class: 'btn btn-sm btn-ghost', onClick: () => openExternal(item.github_url || githubUrl(item.kind, item.title, item.body, item.contact, item.page)) }, h('span', { html: icon('globe') }), 'GitHub'));
    if (app.me?.is_owner) actions.push(h('button', { class: 'btn btn-sm btn-ghost', onClick: async () => { const ok = await copyText(toMarkdown([item])); toast(ok ? 'Disalin' : 'Gagal', ok ? 'Markdown masukan disalin.' : '', ok ? 'success' : 'error'); } }, h('span', { html: icon('copy') }), 'Markdown'));
    let selectBox = null;
    if (ownerView) {
      selectBox = h('input', {
        type: 'checkbox', class: 'fb-select', checked: selected.has(item.id),
        'aria-label': `Pilih masukan: ${item.title}`,
        onChange: () => {
          if (selectBox.checked) selected.add(item.id); else selected.delete(item.id);
          selectionSync();
        },
      });
    }
    return h('article', { class: `card fb-card ${item.status === 'fixed' ? 'is-fixed' : ''}`, style: { '--kc': km.color } },
      h('div', { class: 'fb-card-main' },
        h('div', { class: 'fb-card-top' },
          selectBox,
          h('span', { class: 'fb-kind-chip' }, h('span', { html: icon(km.icon) }), kindLabel(item.kind)),
          h('span', { class: `chip ${sm.chip}` }, statusLabel(item.status)),
          item.priority !== 'normal' ? h('span', { class: `chip ${pm.chip}` }, `Prioritas ${pm.label}`) : null,
          item.source === 'repo' ? h('span', { class: 'chip' }, 'GitHub') : null,
          item.archived ? h('span', { class: 'chip' }, getLang() === 'en' ? 'Archived' : 'Arsip') : null,
          ownerView && item.delivery && item.delivery.status && item.delivery.status !== 'skipped'
            ? h('span', { class: `chip ${item.delivery.status === 'delivered' ? 'green' : item.delivery.status === 'failed' ? 'red' : 'amber'}`, title: deliveryDetail(item.delivery) }, 'Webhook ' + deliveryLabel(item.delivery))
            : null,
        ),
        h('h3', { class: 'fb-title' }, item.title),
        h('p', { class: 'fb-body' }, item.body),
        item.owner_note ? h('div', { class: 'fb-owner-note' }, h('b', {}, 'Tanggapan pemilik: '), item.owner_note) : null,
        Array.isArray(item.history) && item.history.length > 1 ? h('details', { class: 'fb-history' },
          h('summary', {}, 'Riwayat status (' + item.history.length + ')'),
          historyList(item.history),
        ) : null,
        h('div', { class: 'fb-meta' },
          h('span', {}, h('b', {}, item.user_name)),
          h('span', {}, timeAgo(item.created_at)),
          item.page ? h('span', { class: 'mono' }, `#${item.page}`) : null,
          ownerView && item.contact ? h('span', { class: 'fb-contact' }, `kontak: ${item.contact}`) : null,
          ownerView && item.user_id ? h('span', { class: 'mono small muted' }, item.user_id) : null,
        ),
      ),
      h('div', { class: 'fb-card-side' },
        voteBtn,
        h('div', { class: 'fb-card-actions' }, ...actions),
      ),
    );
  }

  function buildFilters(includeSort) {
    const kindRow = h('div', { class: 'fb-filter-row' });
    const mk = (k, label) => h('button', { class: 'chip-btn ' + (kindFilter === k ? 'active' : ''), onClick: () => { kindFilter = k; sound.click(); load(); } }, label);
    kindRow.append(mk('all', 'Semua'), ...Object.entries(FEEDBACK_KINDS).map(([k, m]) => mk(k, kindLabel(k))));
    const statusSel = h('select', { onChange: () => { statusFilter = statusSel.value; load(); } },
      h('option', { value: 'all' }, 'Semua status'),
      ...Object.entries(FEEDBACK_STATUS).map(([k, m]) => h('option', { value: k, selected: k === statusFilter }, getLang() === 'en' ? m.en : m.label)));
    const searchIn = h('input', { type: 'search', class: 'fb-search', placeholder: 'Cari masukan…', value: search, onInput: () => { search = searchIn.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => load(), 250); } });
    const controls = [statusSel, searchIn];
    if (includeSort) {
      const sortSel = h('select', { onChange: () => { sort = sortSel.value; load(); } },
        h('option', { value: 'new', selected: sort === 'new' }, 'Terbaru'),
        h('option', { value: 'votes', selected: sort === 'votes' }, 'Terpopuler'));
      controls.push(sortSel);
    }
    return h('div', { class: 'fb-filters' }, kindRow, h('div', { class: 'row wrap', style: { gap: '8px' } }, ...controls));
  }

  function render() {
    clear(contentEl);
    const items = data?.items || [];
    const counts = data?.counts || {};
    if (tab === 'inbox') {
      const stats = [
        [counts.new || 0, 'Baru', 'cyan'], [counts.unread || 0, 'Belum dibaca', 'amber'],
        [counts.open || 0, 'Terbuka', 'violet'], [counts.total || 0, 'Total', ''], [counts.archived || 0, getLang() === 'en' ? 'Archived' : 'Arsip', ''],
      ];
      contentEl.appendChild(h('div', { class: 'fb-stats' }, ...stats.map(([v, l, c]) => h('div', { class: `fb-stat ${c}` }, h('b', {}, fmtNum(v)), h('small', {}, l)))));
      contentEl.appendChild(h('div', { class: 'row wrap', style: { justifyContent: 'space-between', marginBottom: '10px', gap: '8px' } },
        h('span', { class: 'small muted' }, 'Semua masukan dari aplikasi & repo masuk ke sini. Pengirim otomatis mendapat notifikasi saat status berubah.'),
        h('div', { class: 'row wrap', style: { gap: '6px' } },
          h('button', { class: 'btn btn-sm btn-soft', disabled: !(counts.unread > 0), onClick: async () => { try { await api.post('/feedback/seen'); toast('Inbox diperbarui', 'Semua masukan ditandai sudah dibaca.', 'success'); await app.refreshMe?.().catch(() => {}); load(); } catch (e) { toast('Gagal', e?.message || String(e), 'error'); } } }, h('span', { html: icon('check') }), 'Tandai Semua Dibaca'),
          h('button', { class: 'btn btn-sm btn-ghost', onClick: async () => { const ok = await copyText(toMarkdown(items)); toast(ok ? 'Disalin' : 'Gagal', ok ? (items.length + ' masukan disalin sebagai Markdown.') : '', ok ? 'success' : 'error'); } }, h('span', { html: icon('copy') }), 'Salin Semua Markdown'),
          h('label', { class: 'row small muted', style: { gap: '6px' } },
            h('input', { type: 'checkbox', class: 'fb-select', checked: showArchived, 'aria-label': 'Tampilkan masukan yang diarsipkan', onChange: (e) => { showArchived = e.target.checked; load(); } }),
            getLang() === 'en' ? 'Show archived' : 'Tampilkan arsip'),
        ),
      ));
      contentEl.appendChild(buildFilters(false));
      if (!items.length) {
        contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, 'Inbox masih kosong'), 'Bagikan tautan aplikasi ini ke komunitas — masukan pertama akan muncul di sini.'));
      } else {
        const visibleIds = new Set(items.map((item) => item.id));
        for (const id of [...selected]) if (!visibleIds.has(id)) selected.delete(id);
        const selectAllBox = h('input', {
          type: 'checkbox', class: 'fb-select', 'aria-label': 'Pilih semua masukan yang tampil',
          checked: selected.size === items.length,
          onChange: () => {
            if (selectAllBox.checked) for (const item of items) selected.add(item.id);
            else selected.clear();
            render();
          },
        });
        const bulkStatusSel = h('select', { 'aria-label': 'Status untuk masukan terpilih' },
          h('option', { value: '' }, 'Status: tidak diubah'),
          ...Object.entries(FEEDBACK_STATUS).map(([k, m]) => h('option', { value: k }, getLang() === 'en' ? m.en : m.label)));
        const bulkPrioritySel = h('select', { 'aria-label': 'Prioritas untuk masukan terpilih' },
          h('option', { value: '' }, 'Prioritas: tidak diubah'),
          ...Object.entries(FEEDBACK_PRIORITY).map(([k, m]) => h('option', { value: k }, getLang() === 'en' ? m.en : m.label)));
        const bulkNoteIn = h('input', {
          type: 'text', class: 'fb-bulk-note', maxlength: '1000',
          placeholder: 'Catatan pemilik (opsional)…',
          'aria-label': 'Catatan pemilik untuk masukan terpilih',
        });
        const bulkArchiveSel = h('select', { 'aria-label': 'Arsip untuk masukan terpilih' },
          h('option', { value: '' }, getLang() === 'en' ? 'Archive: unchanged' : 'Arsip: tidak diubah'),
          h('option', { value: 'archive' }, getLang() === 'en' ? 'Archive' : 'Arsipkan'),
          h('option', { value: 'restore' }, getLang() === 'en' ? 'Restore' : 'Pulihkan'));
        const bulkCountEl = h('span', { class: 'small muted fb-bulk-count' }, '');
        const bulkApplyBtn = h('button', { class: 'btn btn-sm btn-primary', disabled: selected.size === 0, onClick: applyBulk }, h('span', { html: icon('check') }), 'Terapkan');
        const bulkClearBtn = h('button', { class: 'btn btn-sm btn-ghost', disabled: selected.size === 0, onClick: () => { selected.clear(); render(); } }, 'Batal');
        async function applyBulk() {
          if (!selected.size) return;
          const payload = { ids: [...selected] };
          if (bulkStatusSel.value) payload.status = bulkStatusSel.value;
          if (bulkPrioritySel.value) payload.priority = bulkPrioritySel.value;
          const bulkNote = bulkNoteIn.value.trim();
          if (bulkNote) payload.owner_note = bulkNote;
          if (bulkArchiveSel.value === 'archive') payload.archived = true;
          if (bulkArchiveSel.value === 'restore') payload.archived = false;
          if (!payload.status && !payload.priority && !payload.owner_note && typeof payload.archived !== 'boolean') {
            toast('Pilih perubahan', getLang() === 'en' ? 'Pick a status, priority, owner note or archive action for the selected items.' : 'Tentukan status, prioritas, catatan pemilik, atau arsip untuk masukan terpilih.', 'error');
            return;
          }
          bulkApplyBtn.disabled = true;
          try {
            const res = await api.post('/feedback/bulk', payload);
            const n = res.updated ?? 0;
            toast('Inbox diperbarui', n ? `${n} masukan diperbarui.` : 'Tidak ada perubahan pada masukan terpilih.', 'success');
            sound.click();
            selected.clear();
            app.refreshMe?.().catch(() => {});
            await load();
          } catch (e) {
            toast('Gagal memperbarui', e?.message || String(e), 'error');
            bulkApplyBtn.disabled = false;
          }
        }
        const bulkBar = h('div', { class: 'fb-bulk-bar', role: 'region', 'aria-label': 'Aksi massal inbox' },
          h('label', { class: 'row fb-bulk-all', style: { gap: '6px' } }, selectAllBox, `Pilih semua (${items.length})`),
          bulkStatusSel,
          bulkPrioritySel,
          bulkNoteIn,
          bulkArchiveSel,
          bulkApplyBtn,
          bulkClearBtn,
          bulkCountEl,
        );
        selectionSync = () => {
          selectAllBox.checked = selected.size === items.length;
          selectAllBox.indeterminate = selected.size > 0 && selected.size < items.length;
          bulkCountEl.textContent = selected.size ? `${selected.size} dipilih` : '';
          bulkApplyBtn.disabled = selected.size === 0;
          bulkClearBtn.disabled = selected.size === 0;
        };
        contentEl.appendChild(bulkBar);
        selectionSync();
        const list = h('div', { class: 'fb-list' });
        for (const item of items) list.appendChild(card(item, true));
        contentEl.appendChild(list);
      }
      return;
    }
    contentEl.appendChild(buildFilters(true));
    if (!items.length) {
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, tab === 'mine' ? 'Kamu belum mengirim masukan' : 'Belum ada masukan'), h('button', { class: 'btn btn-primary btn-sm', style: { marginTop: '10px' }, onClick: () => openFeedbackModal({ onDone: () => load() }) }, 'Kirim Masukan Pertama')));
      return;
    }
    const list = h('div', { class: 'fb-list' });
    for (const item of items) list.appendChild(card(item, false));
    contentEl.appendChild(list);
  }

  const off = app.on('feedback', () => { if (!disposed) load(); });
  renderTabs();
  clear(view);
  view.appendChild(hero);
  view.appendChild(tabsEl);
  view.appendChild(contentEl);
  await load();
  return () => { disposed = true; clearTimeout(searchTimer); off(); };
}

