// Community feedback board + owner inbox.
// Anyone can send a feature request, bug report or idea straight to the
// owner's inbox from inside the app; the owner triages everything here.

import { api } from '../api.js';
import { app } from '../store.js';
import { h, icon, toast, openModal, timeAgo, clear, esc, copyText, fmtNum } from '../ui.js';
import { sound } from '../audio.js';
import { getLang, t } from '../i18n.js';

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
const prioLabel = (p) => (getLang() === 'en' ? prioMeta(p).en : prioMeta(p).label);

function deliveryLabel(d) {
  if (!d) return '—';
  if (d.status === 'delivered') return t('fb.delivery.sent');
  if (d.status === 'failed') return t('fb.delivery.failed');
  if (d.status === 'pending') return t('fb.delivery.pending');
  if (d.status === 'skipped') return t('fb.delivery.disabled');
  return '—';
}

function deliveryDetail(d) {
  if (!d) return '—';
  const parts = [deliveryLabel(d)];
  if (d.attempts) parts.push(t('fb.delivery.attempts', { n: d.attempts }));
  if (d.http_status) parts.push(`HTTP ${d.http_status}`);
  if (d.last_attempt_at) parts.push(timeAgo(d.last_attempt_at));
  return parts.join(' · ');
}

function deliveryHistory(delivery) {
  const attempts = Array.isArray(delivery?.history) ? delivery.history.slice().reverse() : [];
  if (!attempts.length) return null;
  return h('div', { class: 'fb-manage-history' },
    h('label', {}, t('fb.webhookHistory', { n: attempts.length })),
    h('ol', { class: 'fb-history-list' },
      ...attempts.map((a) => h('li', { class: 'fb-history-item' },
        h('span', { class: `fb-history-dot ${a.status === 'failed' ? 'is-failed' : a.status === 'delivered' ? 'is-delivered' : ''}` }),
        h('div', { class: 'fb-history-body' },
          h('div', { class: 'fb-history-head' },
            h('b', {}, a.status === 'delivered' ? t('fb.delivery.sent') : a.status === 'failed' ? t('fb.delivery.failed') : (a.status || '—')),
            a.attempts ? h('span', { class: 'small muted' }, t('fb.delivery.attempts', { n: a.attempts })) : null,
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
    toast(t('fb.webhookRetried'), t('fb.webhookRetriedBody'), 'success');
    sound.click();
    onDone?.();
    return true;
  } catch (e) {
    toast(t('fb.webhookRetryFailed'), e?.message || String(e), 'error');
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
  const full = `${body}\n\n— ${app.user?.display_name || t('fb.anonymous')}\n${t('fb.md.page')}: ${page || currentRoute()}\n${t('fb.kv.contact')}: ${contact || '-'}`;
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
          ev.priority && ev.priority !== 'normal' ? h('span', { class: 'chip ' + prioMeta(ev.priority).chip }, prioLabel(ev.priority)) : null,
          h('span', { class: 'small muted' }, timeAgo(ev.at || 0)),
        ),
        ev.note ? h('div', { class: 'fb-history-note' }, ev.note) : null,
        ev.by ? h('div', { class: 'small muted' }, t('fb.by', { n: ev.by })) : null,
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
  const titleIn = h('input', { type: 'text', placeholder: t('fb.titlePlaceholder'), 'aria-label': t('fb.titleAria'), maxlength: '120', value: opts.title || '' });
  const suggestEl = h('div', { class: 'fb-suggest' });
  let existing = [];
  let modal = null;
  const renderSuggestions = () => {
    clear(suggestEl);
    const matches = similarFeedback(titleIn.value, existing);
    if (!matches.length) return;
    suggestEl.appendChild(h('div', { class: 'fb-suggest-head' }, t('fb.similar')));
    for (const { item } of matches) {
      suggestEl.appendChild(h('button', { type: 'button', class: 'fb-suggest-item', onClick: () => { modal?.close(); app.go('#/feedback'); } },
        h('span', { class: 'fb-suggest-title' }, item.title),
        h('span', { class: 'small muted' }, statusLabel(item.status) + ' · ' + t('fb.upvotes', { n: item.votes || 0 })),
      ));
    }
  };
  titleIn.addEventListener('input', renderSuggestions);
  const bodyIn = h('textarea', { placeholder: t('fb.bodyPlaceholder'), 'aria-label': t('fb.bodyAria'), maxlength: '4000', rows: '6' });
  if (opts.body) bodyIn.value = opts.body;
  const contactIn = h('input', { type: 'text', placeholder: t('fb.contactPlaceholder'), 'aria-label': t('fb.contactAria'), maxlength: '120', value: app.user?.username || '' });
  const techChk = h('input', { type: 'checkbox', checked: true, style: { width: '16px', height: '16px' } });
  const ghBtn = h('button', { class: 'btn btn-sm btn-ghost', type: 'button' }, h('span', { html: icon('globe') }), t('fb.openGithub'));
  const renderKinds = () => {
    clear(kindRow);
    for (const [k, meta] of Object.entries(FEEDBACK_KINDS)) {
      kindRow.appendChild(h('button', {
        type: 'button', class: `fb-kind-btn ${kind === k ? 'active' : ''}`, 'aria-pressed': String(kind === k), style: { '--kc': meta.color },
        onClick: () => { kind = k; renderKinds(); sound.click(); },
      }, h('span', { class: 'fb-kind-ico', html: icon(meta.icon) }), kindLabel(k)));
    }
  };
  renderKinds();
  const form = h('div', { class: 'fb-form' },
    h('div', { class: 'field' }, h('label', {}, t('fb.field.kind')), kindRow),
    h('div', { class: 'field' }, h('label', {}, t('fb.field.title')), titleIn, suggestEl),
    h('div', { class: 'field' }, h('label', {}, t('fb.field.detail')), bodyIn),
    h('div', { class: 'field' }, h('label', {}, t('fb.field.contact')), contactIn),
    h('label', { class: 'row small muted', style: { gap: '8px', marginTop: '4px' } }, techChk, t('fb.tech', { where: page + (puzzleId ? ', puzzle: ' + puzzleId : '') })),
    h('div', { class: 'fb-form-note' },
      h('span', { html: icon('info') }),
      h('span', {}, t('fb.formNote')),
    ),
  );
  modal = openModal({
    title: t('fb.modal.title'),
    body: form,
    wide: true,
    actions: [
      { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
      {
        label: t('fb.submit'),
        kind: 'btn-primary',
        onClick: async (close) => {
          const title = titleIn.value.trim();
          const text = bodyIn.value.trim();
          if (title.length < 3) { toast(t('fb.titleTooShort'), t('fb.titleTooShortBody'), 'error'); titleIn.focus(); return; }
          if (text.length < 5) { toast(t('fb.bodyTooShort'), t('fb.bodyTooShortBody'), 'error'); bodyIn.focus(); return; }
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
              h('h3', {}, t('fb.sent')),
              h('p', {}, t(delivered.webhook ? 'fb.sentBodyWebhook' : 'fb.sentBody', { title })),
              h('p', { class: 'small muted' }, t('fb.sentNote')),
            );
            openModal({
              title: t('fb.sentTitle'),
              body: info,
              actions: [
                { label: t('fb.openGithub'), kind: 'btn-ghost', onClick: () => openExternal(gh) },
                { label: t('fb.viewBoard'), kind: '', onClick: (c) => { c(); app.go('#/feedback'); } },
                { label: t('fb.done'), kind: 'btn-primary', onClick: (c) => c() },
              ],
            });
          } catch (e) {
            toast(t('fb.sendFailed'), e?.message || String(e), 'error');
            sound.error();
          }
        },
      },
    ],
  });
  ghBtn.addEventListener('click', () => {
    const title = titleIn.value.trim() || t('fb.issueDefaultTitle');
    const text = bodyIn.value.trim() || t('fb.issueDefaultBody');
    openExternal(githubUrl(kind, title, text, contactIn.value.trim(), page));
  });
  modal.bodyEl.querySelector('.fb-form')?.appendChild(h('div', { class: 'row', style: { marginTop: '10px' } }, ghBtn));
  api.get('/feedback?sort=votes').then((res) => { existing = res.items || []; renderSuggestions(); }).catch(() => {});
  setTimeout(() => titleIn.focus(), 30);
}

// ── Owner manage modal ──────────────────────────────────────────────────

function openManageModal(item, onSaved) {
  const statusSel = h('select', { 'aria-label': t('fb.manage.statusAria') }, ...Object.entries(FEEDBACK_STATUS).map(([k, m]) => h('option', { value: k, selected: k === item.status }, getLang() === 'en' ? m.en : m.label)));
  const prioSel = h('select', { 'aria-label': t('fb.manage.prioAria') }, ...Object.entries(FEEDBACK_PRIORITY).map(([k, m]) => h('option', { value: k, selected: k === item.priority }, getLang() === 'en' ? m.en : m.label)));
  const noteIn = h('textarea', { rows: '4', maxlength: '1000', 'aria-label': t('fb.manage.noteAria'), placeholder: t('fb.manage.notePlaceholder') });
  noteIn.value = item.owner_note || '';
  const body = h('div', { class: 'fb-manage' },
    h('div', { class: 'fb-manage-head' },
      h('span', { class: 'chip', style: { '--pc': kindMeta(item.kind).color } }, kindLabel(item.kind)),
      h('span', { class: `chip ${statusMeta(item.status).chip}` }, statusLabel(item.status)),
      h('span', { class: 'small muted' }, `${item.user_name} · ${timeAgo(item.created_at)}`),
    ),
    h('h3', { style: { margin: '8px 0' } }, item.title),
    h('p', { class: 'fb-body', style: { marginBottom: '12px' } }, item.body),
    h('div', { class: 'kv' }, h('span', {}, t('fb.kv.contact')), h('span', {}, item.contact || '—')),
    h('div', { class: 'kv' }, h('span', {}, t('fb.kv.page')), h('span', { class: 'mono small' }, item.page || '—')),
    h('div', { class: 'kv' }, h('span', {}, t('fb.kv.source')), h('span', {}, item.source || 'app')),
    item.delivery ? h('div', { class: 'kv' }, h('span', {}, t('fb.kv.webhook')), h('span', {}, deliveryDetail(item.delivery))) : null,
    item.delivery ? deliveryHistory(item.delivery) : null,
    h('div', { class: 'form-grid', style: { marginTop: '12px' } },
      h('div', { class: 'field' }, h('label', {}, t('fb.field.status')), statusSel),
      h('div', { class: 'field' }, h('label', {}, t('fb.field.priority')), prioSel),
    ),
    h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, t('fb.field.ownerNote')), noteIn),
    Array.isArray(item.history) && item.history.length ? h('div', { class: 'fb-manage-history' }, h('label', {}, t('fb.manage.history')), historyList(item.history)) : null,
  );
  const actions = [
    { label: t('fb.openIssue'), kind: 'btn-ghost', onClick: () => openExternal(item.github_url || githubUrl(item.kind, item.title, item.body, item.contact, item.page)) },
  ];
  if (item.delivery?.configured && item.delivery.status !== 'pending') {
    actions.push({
      label: t('fb.retryWebhook'), kind: 'btn-ghost',
      onClick: async (close) => {
        if (await retryWebhook(item, onSaved)) close();
      },
    });
  }
  actions.push({ label: t('common.cancel'), kind: 'btn-ghost', onClick: (c) => c() });
  actions.push({
    label: t('fb.saveAndNotify'), kind: 'btn-primary',
    onClick: async (close) => {
      try {
        await api.patch(`/feedback/${item.id}`, { status: statusSel.value, priority: prioSel.value, owner_note: noteIn.value.trim(), seen_by_owner: true });
        toast(t('fb.updated'), t('fb.updatedBody'), 'success');
        sound.click();
        close();
        onSaved?.();
      } catch (e) { toast(t('fb.saveFailed'), e?.message || String(e), 'error'); }
    },
  });
  openModal({
    title: t('fb.manage.title'),
    body,
    wide: true,
    actions,
  });
}

function toMarkdown(items) {
  return items.map((f) => `### [${kindLabel(f.kind)}] ${f.title}\n- ${t('fb.md.status')}: ${statusLabel(f.status)} · ${t('fb.md.priority')}: ${prioLabel(f.priority)} · Votes: ${f.votes}\n- ${t('fb.md.from')}: ${f.user_name}${f.contact ? ' (' + f.contact + ')' : ''} · ${new Date(f.created_at * 1000).toISOString()}\n- ${t('fb.md.page')}: ${f.page || '-'}\n\n${f.body}\n${f.owner_note ? '\n> ' + t('fb.md.note') + ': ' + f.owner_note + '\n' : ''}`).join('\n');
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

  const tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('fb.tabsAria') });
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...tabsEl.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length].click();
    tabsEl.querySelector('.tab.active')?.focus();
  });
  const contentEl = h('div', { role: 'tabpanel', id: 'fb-panel', style: { marginTop: '14px' } });
  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'row wrap', style: { justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' } },
      h('div', { style: { flex: '1 1 320px' } },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('fb.eyebrow')),
        h('h1', { style: { marginBottom: '6px' } }, t('fb.title')),
        h('p', { class: 'muted', style: { margin: 0, fontSize: '13.5px', maxWidth: '720px' } }, t('fb.lead')),
      ),
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        h('button', { class: 'btn btn-primary', onClick: () => openFeedbackModal({ onDone: () => load() }) }, h('span', { html: icon('send') }), t('fb.send')),
        h('button', { class: 'btn btn-ghost', onClick: () => openExternal(`${REPO}/issues/new/choose`) }, h('span', { html: icon('globe') }), t('fb.githubIssues')),
      ),
    ),
    h('div', { class: 'fb-flow' },
      h('span', {}, t('fb.flow.write')), h('i', {}, '→'), h('span', {}, t('fb.flow.inbox')), h('i', {}, '→'), h('span', {}, t('fb.flow.triage')), h('i', {}, '→'), h('span', {}, t('fb.flow.done')),
    ),
  );

  function renderTabs() {
    clear(tabsEl);
    contentEl.setAttribute('aria-labelledby', 'fb-tab-' + tab);
    const defs = [['board', t('fb.tab.board'), 'chat'], ['mine', t('fb.tab.mine'), 'user']];
    if (app.me?.is_owner) defs.push(['inbox', t('fb.tab.inbox'), 'crown']);
    for (const [id, label, ico] of defs) {
      const unread = id === 'inbox' ? app.me?.feedback_inbox?.unread || 0 : 0;
      tabsEl.appendChild(h('button', {
        class: `tab ${tab === id ? 'active' : ''}`,
        role: 'tab',
        id: 'fb-tab-' + id,
        'aria-controls': 'fb-panel',
        'aria-selected': tab === id ? 'true' : 'false',
        tabindex: tab === id ? '0' : '-1',
        onClick: () => { tab = id; selected.clear(); sound.click(); renderTabs(); load(); },
      }, h('span', { html: icon(ico) }), label, unread > 0 ? h('span', { class: 'fb-badge' }, String(unread)) : null));
    }
  }

  async function load() {
    if (disposed) return;
    clear(contentEl);
    contentEl.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('fb.loading')));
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
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('fb.loadFailed')), e?.message || String(e)));
    }
  }

  function vote(item) {
    api.post(`/feedback/${item.id}/vote`).then((res) => {
      const f = res.feedback;
      item.votes = f.votes; item.voted = f.voted;
      sound.click();
      render();
    }).catch((e) => toast(t('fb.voteFailed'), e?.message || String(e), 'error'));
  }

  function card(item, ownerView) {
    const km = kindMeta(item.kind);
    const sm = statusMeta(item.status);
    const pm = prioMeta(item.priority);
    const voteBtn = h('button', {
      class: `fb-vote ${item.voted ? 'on' : ''}`, title: t('fb.voteTitle'),
      onClick: (e) => { e.stopPropagation(); vote(item); },
    }, h('span', { class: 'fb-vote-arrow' }, '▲'), h('b', {}, fmtNum(item.votes)), h('small', {}, t('fb.voteUp')));
    const actions = [];
    if (app.me?.is_owner) actions.push(h('button', { class: 'btn btn-sm btn-soft', onClick: () => openManageModal(item, () => load()) }, h('span', { html: icon('edit') }), t('fb.manage')));
    if (ownerView && item.delivery?.configured && item.delivery.status === 'failed') actions.push(h('button', { class: 'btn btn-sm btn-ghost', onClick: () => retryWebhook(item, () => load()) }, h('span', { html: icon('send') }), t('fb.retryWebhook')));
    actions.push(h('button', { class: 'btn btn-sm btn-ghost', onClick: () => openExternal(item.github_url || githubUrl(item.kind, item.title, item.body, item.contact, item.page)) }, h('span', { html: icon('globe') }), 'GitHub'));
    if (app.me?.is_owner) actions.push(h('button', { class: 'btn btn-sm btn-ghost', onClick: async () => { const ok = await copyText(toMarkdown([item])); toast(ok ? t('fb.copied') : t('fb.copyFailed'), ok ? t('fb.markdownCopied') : '', ok ? 'success' : 'error'); } }, h('span', { html: icon('copy') }), 'Markdown'));
    let selectBox = null;
    if (ownerView) {
      selectBox = h('input', {
        type: 'checkbox', class: 'fb-select', checked: selected.has(item.id),
        'aria-label': t('fb.selectItem', { title: item.title }),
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
          item.priority !== 'normal' ? h('span', { class: `chip ${pm.chip}` }, t('fb.priority', { p: prioLabel(item.priority) })) : null,
          item.source === 'repo' ? h('span', { class: 'chip' }, 'GitHub') : null,
          item.archived ? h('span', { class: 'chip' }, getLang() === 'en' ? 'Archived' : 'Arsip') : null,
          ownerView && item.delivery && item.delivery.status && item.delivery.status !== 'skipped'
            ? h('span', { class: `chip ${item.delivery.status === 'delivered' ? 'green' : item.delivery.status === 'failed' ? 'red' : 'amber'}`, title: deliveryDetail(item.delivery) }, 'Webhook ' + deliveryLabel(item.delivery))
            : null,
        ),
        h('h3', { class: 'fb-title' }, item.title),
        h('p', { class: 'fb-body' }, item.body),
        item.owner_note ? h('div', { class: 'fb-owner-note' }, h('b', {}, t('fb.ownerNote')), item.owner_note) : null,
        Array.isArray(item.history) && item.history.length > 1 ? h('details', { class: 'fb-history' },
          h('summary', {}, t('fb.historyCount', { n: item.history.length })),
          historyList(item.history),
        ) : null,
        h('div', { class: 'fb-meta' },
          h('span', {}, h('b', {}, item.user_name)),
          h('span', {}, timeAgo(item.created_at)),
          item.page ? h('span', { class: 'mono' }, `#${item.page}`) : null,
          ownerView && item.contact ? h('span', { class: 'fb-contact' }, t('fb.contact', { c: item.contact })) : null,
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
    const mk = (k, label) => h('button', { class: 'chip-btn ' + (kindFilter === k ? 'active' : ''), 'aria-pressed': String(kindFilter === k), onClick: () => { kindFilter = k; sound.click(); load(); } }, label);
    kindRow.append(mk('all', t('fb.filter.all')), ...Object.entries(FEEDBACK_KINDS).map(([k, m]) => mk(k, kindLabel(k))));
    const statusSel = h('select', { 'aria-label': t('fb.filter.statusAria'), onChange: () => { statusFilter = statusSel.value; load(); } },
      h('option', { value: 'all' }, t('fb.filter.allStatus')),
      ...Object.entries(FEEDBACK_STATUS).map(([k, m]) => h('option', { value: k, selected: k === statusFilter }, getLang() === 'en' ? m.en : m.label)));
    const searchIn = h('input', { type: 'search', class: 'fb-search', 'aria-label': t('fb.search'), placeholder: t('fb.search'), value: search, onInput: () => { search = searchIn.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => load(), 250); } });
    const controls = [statusSel, searchIn];
    if (includeSort) {
      const sortSel = h('select', { 'aria-label': t('fb.filter.sortAria'), onChange: () => { sort = sortSel.value; load(); } },
        h('option', { value: 'new', selected: sort === 'new' }, t('fb.sort.new')),
        h('option', { value: 'votes', selected: sort === 'votes' }, t('fb.sort.votes')));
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
        [counts.new || 0, t('fb.inbox.new'), 'cyan'], [counts.unread || 0, t('fb.inbox.unread'), 'amber'],
        [counts.open || 0, t('fb.inbox.open'), 'violet'], [counts.total || 0, t('fb.inbox.total'), ''], [counts.archived || 0, t('fb.inbox.archived'), ''],
      ];
      contentEl.appendChild(h('div', { class: 'fb-stats' }, ...stats.map(([v, l, c]) => h('div', { class: `fb-stat ${c}` }, h('b', {}, fmtNum(v)), h('small', {}, l)))));
      contentEl.appendChild(h('div', { class: 'row wrap', style: { justifyContent: 'space-between', marginBottom: '10px', gap: '8px' } },
        h('span', { class: 'small muted' }, t('fb.inbox.note')),
        h('div', { class: 'row wrap', style: { gap: '6px' } },
          h('button', { class: 'btn btn-sm btn-soft', disabled: !(counts.unread > 0), onClick: async () => { try { await api.post('/feedback/seen'); toast(t('fb.inboxUpdated'), t('fb.inboxUpdatedBody'), 'success'); await app.refreshMe?.().catch(() => {}); load(); } catch (e) { toast(t('fb.copyFailed'), e?.message || String(e), 'error'); } } }, h('span', { html: icon('check') }), t('fb.markAllRead')),
          h('button', { class: 'btn btn-sm btn-ghost', onClick: async () => { const ok = await copyText(toMarkdown(items)); toast(ok ? t('fb.copied') : t('fb.copyFailed'), ok ? t('fb.allMarkdownCopied', { n: items.length }) : '', ok ? 'success' : 'error'); } }, h('span', { html: icon('copy') }), t('fb.copyAll')),
          h('label', { class: 'row small muted', style: { gap: '6px' } },
            h('input', { type: 'checkbox', class: 'fb-select', checked: showArchived, 'aria-label': t('fb.showArchivedAria'), onChange: (e) => { showArchived = e.target.checked; load(); } }),
            t('fb.showArchived')),
        ),
      ));
      contentEl.appendChild(buildFilters(false));
      if (!items.length) {
        contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('fb.inboxEmpty')), t('fb.inboxEmptyBody')));
      } else {
        const visibleIds = new Set(items.map((item) => item.id));
        for (const id of [...selected]) if (!visibleIds.has(id)) selected.delete(id);
        const selectAllBox = h('input', {
          type: 'checkbox', class: 'fb-select', 'aria-label': t('fb.bulk.selectAllAria'),
          checked: selected.size === items.length,
          onChange: () => {
            if (selectAllBox.checked) for (const item of items) selected.add(item.id);
            else selected.clear();
            render();
          },
        });
        const bulkStatusSel = h('select', { 'aria-label': t('fb.bulk.statusAria') },
          h('option', { value: '' }, t('fb.bulk.statusKeep')),
          ...Object.entries(FEEDBACK_STATUS).map(([k, m]) => h('option', { value: k }, getLang() === 'en' ? m.en : m.label)));
        const bulkPrioritySel = h('select', { 'aria-label': t('fb.bulk.priorityAria') },
          h('option', { value: '' }, t('fb.bulk.priorityKeep')),
          ...Object.entries(FEEDBACK_PRIORITY).map(([k, m]) => h('option', { value: k }, getLang() === 'en' ? m.en : m.label)));
        const bulkNoteIn = h('input', {
          type: 'text', class: 'fb-bulk-note', maxlength: '1000',
          placeholder: t('fb.bulk.notePlaceholder'),
          'aria-label': t('fb.bulk.noteAria'),
        });
        const bulkArchiveSel = h('select', { 'aria-label': t('fb.bulk.archiveAria') },
          h('option', { value: '' }, t('fb.bulk.archiveKeep')),
          h('option', { value: 'archive' }, t('fb.bulk.archive')),
          h('option', { value: 'restore' }, t('fb.bulk.restore')));
        const bulkCountEl = h('span', { class: 'small muted fb-bulk-count' }, '');
        const bulkApplyBtn = h('button', { class: 'btn btn-sm btn-primary', disabled: selected.size === 0, onClick: applyBulk }, h('span', { html: icon('check') }), t('fb.bulk.apply'));
        const bulkClearBtn = h('button', { class: 'btn btn-sm btn-ghost', disabled: selected.size === 0, onClick: () => { selected.clear(); render(); } }, t('common.cancel'));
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
            toast(t('fb.bulk.noChange'), t('fb.bulk.noChangeBody'), 'error');
            return;
          }
          bulkApplyBtn.disabled = true;
          try {
            const res = await api.post('/feedback/bulk', payload);
            const n = res.updated ?? 0;
            toast(t('fb.inboxUpdated'), n ? t('fb.bulk.done', { n }) : t('fb.bulk.noItems'), 'success');
            sound.click();
            selected.clear();
            app.refreshMe?.().catch(() => {});
            await load();
          } catch (e) {
            toast(t('fb.bulk.failed'), e?.message || String(e), 'error');
            bulkApplyBtn.disabled = false;
          }
        }
        const bulkBar = h('div', { class: 'fb-bulk-bar', role: 'region', 'aria-label': t('fb.bulk.label') },
          h('label', { class: 'row fb-bulk-all', style: { gap: '6px' } }, selectAllBox, t('fb.bulk.selectAll', { n: items.length })),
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
          bulkCountEl.textContent = selected.size ? t('fb.bulk.selected', { n: selected.size }) : '';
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
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, tab === 'mine' ? t('fb.empty.mine') : t('fb.empty.board')), h('button', { class: 'btn btn-primary btn-sm', style: { marginTop: '10px' }, onClick: () => openFeedbackModal({ onDone: () => load() }) }, t('fb.empty.first'))));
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

