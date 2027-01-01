// Commons — transmissions, live comms, crews and community expeditions.

import { api } from '../api.js';
import { app } from '../store.js';
import { t, L, chatText, titleText } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, sigil, clear, esc, communityPrizeChip, wireTablist } from '../ui.js';
import { sound } from '../audio.js';

// Key names, translated at render time: a translated-at-import label would
// freeze the language on the next toggle.
const CHANNEL_LABEL = { pengumuman: 'commons.channel.pengumuman', strategi: 'commons.channel.strategi', karya: 'commons.channel.karya', tanya: 'commons.channel.tanya', lore: 'commons.channel.lore', temuan: 'commons.channel.temuan' };
const channelLabel = (c) => (CHANNEL_LABEL[c] ? t(CHANNEL_LABEL[c]) : c);

export async function renderCommons(view, param, query) {
  let channel = query.channel || 'all';
  let posts = [];
  let channels = Object.keys(CHANNEL_LABEL);
  let crews = [];
  let expeditions = [];
  let expanded = new Set();
  let disposed = false;

  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'row wrap', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
      h('div', { style: { maxWidth: '680px' } },
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('commons.eyebrow.hero')),
        h('h1', { style: { marginBottom: '6px' } }, t('commons.title')),
        h('p', { class: 'muted', style: { margin: 0, fontSize: '13.5px' } }, t('commons.lead')),
      ),
      h('button', { class: 'btn btn-primary btn-sm', onClick: openNewPost }, `${icon('edit')}<span>${t('commons.newPost')}</span>`),
    ),
  );

  const channelTabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('commons.channelAria'), style: { marginBottom: '12px' } });
  wireTablist(channelTabs);
  const postsEl = h('div', { role: 'tabpanel', id: 'commons-panel' });
  const chatMessages = h('div', { class: 'chat-messages', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': t('commons.chat') });
  const chatInput = h('input', { type: 'text', placeholder: t('commons.chat.placeholder'), 'aria-label': t('commons.chat.aria'), maxlength: '500', autocomplete: 'off' });
  const chatForm = h('form', { class: 'chat-form', onSubmit: (e) => { e.preventDefault(); sendChat(); } }, chatInput, h('button', { class: 'btn btn-primary btn-sm', type: 'submit', title: t('commons.chat.send'), 'aria-label': t('commons.chat.send') }, icon('send')));
  const chatCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 8px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('commons.eyebrow.live')), h('h3', {}, t('commons.chat'))),
      h('span', { class: 'live-dot' }),
    ),
    h('div', { class: 'chat-box' }, chatMessages, chatForm),
  );
  const crewsEl = h('div', {});
  const crewsCard = h('div', { class: 'card pad', style: { marginTop: '14px' } },
    h('div', { class: 'section-head', style: { margin: '0 0 4px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('commons.eyebrow.crews')), h('h3', {}, t('commons.crews'))),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: openNewCrew }, `${icon('plus')} ${t('commons.crews.new')}`),
    ),
    crewsEl,
  );
  const expEl = h('div', {});
  const expCard = h('div', { class: 'card pad', style: { marginTop: '14px' } },
    h('div', { class: 'section-head', style: { margin: '0 0 4px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, t('commons.eyebrow.expeditions')), h('h3', {}, t('commons.expeditions'))),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: () => app.go('#/studio') }, `${icon('wand')} Studio`),
    ),
    expEl,
  );

  const leftCol = h('div', {}, channelTabs, postsEl);
  const rightCol = h('div', {}, chatCard, crewsCard, expCard);
  const grid = h('div', { class: 'commons-grid' }, leftCol, rightCol);

  clear(view);
  view.appendChild(hero);
  view.appendChild(grid);

  // ── Posts ─────────────────────────────────────────────────────────────
  function renderChannelTabs() {
    clear(channelTabs);
    const all = ['all', ...channels];
    for (const c of all) {
      const active = channel === c;
      channelTabs.appendChild(h('button', {
        class: `tab ${active ? 'active' : ''}`,
        role: 'tab',
        id: 'commons-tab-' + c,
        'aria-controls': 'commons-panel',
        'aria-selected': active ? 'true' : 'false',
        tabindex: active ? '0' : '-1',
        onClick: () => { channel = c; sound.click(); loadPosts(); },
      }, c === 'all' ? t('common.all') : channelLabel(c)));
    }
    // The channel strip picks which board the posts below belong to, so the
    // panel has to name the tab that opened it.
    postsEl.setAttribute('aria-labelledby', 'commons-tab-' + channel);
  }

  async function loadPosts() {
    try {
      const qs = channel && channel !== 'all' ? `?channel=${encodeURIComponent(channel)}` : '';
      const res = await api.get(`/community/posts${qs}`);
      posts = res.posts || [];
      channels = res.channels || channels;
      if (disposed) return;
      renderChannelTabs();
      renderPosts();
    } catch (e) {
      clear(postsEl);
      postsEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('toast.error')), e.message || String(e)));
    }
  }

  function renderPosts() {
    clear(postsEl);
    if (!posts.length) {
      postsEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('commons.empty.title')), t('commons.empty.body')));
      return;
    }
    for (const p of posts) {
      const commentsOpen = expanded.has(p.id);
      const card = h('article', { class: 'card post-card' },
        h('div', { class: 'post-head' },
          h('span', { class: 'sigil', html: sigil(p.author_id) }),
          h('div', { class: 'post-author' }, h('b', {}, p.author_name), h('small', {}, titleText(p, 'author_title') || t('commons.explorer'))),
          h('span', { class: 'chip', style: { marginLeft: 'auto' } }, channelLabel(p.channel)),
          h('span', { class: 'post-time' }, timeAgo(p.created_at)),
        ),
        h('h3', { class: 'post-title' }, p.title),
        h('p', { class: 'post-body' }, p.body),
        (p.tags || []).length ? h('div', { class: 'row wrap', style: { marginBottom: '10px' } }, ...p.tags.map((tg) => h('span', { class: 'tag' }, `#${tg}`))) : null,
        h('div', { class: 'post-foot' },
          h('button', { class: `post-action ${p.liked ? 'liked' : ''}`, 'aria-label': t('commons.likeAria', { n: p.like_count || 0 }), 'aria-pressed': String(!!p.liked), onClick: () => toggleLike(p) }, h('span', { html: icon('heart') }), h('span', {}, String(p.like_count || 0))),
          h('button', { class: 'post-action', 'aria-expanded': String(expanded.has(p.id)), onClick: () => { if (expanded.has(p.id)) expanded.delete(p.id); else expanded.add(p.id); renderPosts(); } }, h('span', { html: icon('comment') }), h('span', {}, t('commons.comments.count', { n: p.comment_count || 0 }))),
        ),
        commentsOpen ? renderComments(p) : null,
      );
      postsEl.appendChild(card);
    }
  }

  function renderComments(p) {
    const list = h('div', { class: 'comment-list' });
    for (const c of p.comments || []) {
      list.appendChild(h('div', { class: 'comment' },
        h('span', { class: 'sigil sm', html: sigil(c.author_id) }),
        h('div', {}, h('b', {}, c.author_name), h('small', {}, timeAgo(c.created_at)), h('div', {}, h('span', {}, c.body))),
      ));
    }
    if (!(p.comments || []).length) list.appendChild(h('div', { class: 'small muted' }, t('commons.comments.none')));
    const input = h('input', { type: 'text', 'aria-label': t('commons.comments.placeholder'), placeholder: t('commons.comments.placeholder'), maxlength: '1000' });
    const form = h('form', { class: 'chat-form', style: { borderTop: '0', paddingTop: '4px' }, onSubmit: async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      try {
        const res = await api.post(`/community/posts/${p.id}/comments`, { body: text });
        const idx = posts.findIndex((x) => x.id === p.id);
        if (idx >= 0) posts[idx] = res.post;
        input.value = '';
        sound.click();
        renderPosts();
      } catch (err) { toast(t('toast.error'), err.message, 'error'); }
    } }, input, h('button', { class: 'btn btn-sm btn-soft', type: 'submit', title: t('commons.comments.send'), 'aria-label': t('commons.comments.send') }, icon('send')));
    list.appendChild(form);
    return list;
  }

  async function toggleLike(p) {
    try {
      const res = await api.post(`/community/posts/${p.id}/like`);
      const idx = posts.findIndex((x) => x.id === p.id);
      if (idx >= 0) posts[idx] = res.post;
      sound.click();
      renderPosts();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  function openNewPost() {
    const chSel = h('select', { 'aria-label': t('commons.newPost.channel') }, ...channels.map((c) => h('option', { value: c, selected: c === 'tanya' }, channelLabel(c))));
    const titleIn = h('input', { type: 'text', 'aria-label': t('commons.newPost.title'), placeholder: t('commons.newPost.titlePlaceholder'), maxlength: '80' });
    const bodyIn = h('textarea', { 'aria-label': t('commons.newPost.body'), placeholder: t('commons.newPost.bodyPlaceholder'), maxlength: '4000', style: { minHeight: '150px' } });
    const tagsIn = h('input', { type: 'text', 'aria-label': t('commons.newPost.tags'), placeholder: 'tag1, tag2' });
    openModal({
      title: t('commons.newPost'),
      body: h('div', {},
        h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', {}, t('commons.newPost.channel')), chSel),
          h('div', { class: 'field' }, h('label', {}, t('commons.newPost.tags')), tagsIn),
        ),
        h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, t('commons.newPost.title')), titleIn),
        h('div', { class: 'field' }, h('label', {}, t('commons.newPost.body')), bodyIn),
      ),
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        { label: t('common.publish'), kind: 'btn-primary', onClick: async (close) => {
          try {
            const res = await api.post('/community/posts', {
              channel: chSel.value, title: titleIn.value.trim(), body: bodyIn.value.trim(),
              tags: tagsIn.value.split(',').map((x) => x.trim()).filter(Boolean),
            });
            app.toastRewards({ rewards: { xp: 0, credits: 0 }, achievements: res.achievements || [] });
            toast(t('commons.toast.posted'), res.post.title, 'success');
            sound.reward();
            close();
            await loadPosts();
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } },
      ],
    });
  }

  // ── Chat ──────────────────────────────────────────────────────────────
  function chatMsgEl(m) {
    return h('div', { class: 'chat-msg' },
      h('b', { style: { color: m.simulated ? 'var(--violet)' : 'var(--cyan)' } }, m.name, m.simulated ? t('play.archivist') : ''),
      h('span', { class: 'cm-time' }, timeAgo(m.at)),
      h('p', {}, chatText(m)),
    );
  }
  function renderChat() {
    clear(chatMessages);
    for (const m of app.chat || []) chatMessages.appendChild(chatMsgEl(m));
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
  function sendChat() {
    const text = chatInput.value.trim();
    if (!text) return;
    if (!app.ws) { toast(t('commons.chat'), t('commons.chat.notReady'), 'error'); return; }
    app.ws.send({ type: 'chat', body: text });
    chatInput.value = '';
    sound.chat();
  }
  const offChat = app.on('chat', (payload) => {
    if (Array.isArray(payload)) { renderChat(); return; }
    chatMessages.appendChild(chatMsgEl(payload));
    chatMessages.scrollTop = chatMessages.scrollHeight;
  });
  renderChat();

  // ── Crews ─────────────────────────────────────────────────────────────
  async function loadCrews() {
    try {
      const res = await api.get('/crews');
      crews = res.crews || [];
      if (disposed) return;
      renderCrews();
    } catch { /* ignore */ }
  }
  function renderCrews() {
    clear(crewsEl);
    if (!crews.length) { crewsEl.appendChild(h('div', { class: 'small muted', style: { padding: '8px 0' } }, t('commons.crews.none'))); return; }
    crews.forEach((c, i) => {
      crewsEl.appendChild(h('div', { class: 'crew-row' },
        h('span', { class: 'crew-rank' }, `#${i + 1}`),
        h('div', { class: 'crew-main' },
          h('b', {}, c.name, c.joined ? h('span', { class: 'chip green', style: { marginLeft: '7px' } }, t('commons.crews.member')) : null),
          h('small', {}, `${c.motto} · ${c.member_count} ${t('commons.crews.members')} · ${fmtNum(c.xp)} XP`),
        ),
        c.joined ? null : h('button', { class: 'btn btn-sm btn-soft', onClick: () => joinCrew(c.id) }, t('commons.crews.join')),
      ));
    });
  }
  async function joinCrew(id) {
    try {
      await api.post(`/crews/${id}/join`);
      toast(t('commons.crews.title'), t('commons.crews.joined'), 'success');
      sound.click();
      await loadCrews();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }
  function openNewCrew() {
    const nameIn = h('input', { type: 'text', 'aria-label': t('commons.crews.name'), placeholder: t('commons.crews.namePlaceholder'), maxlength: '32' });
    const mottoIn = h('input', { type: 'text', 'aria-label': t('commons.crews.motto'), placeholder: t('commons.crews.mottoPlaceholder'), maxlength: '80' });
    openModal({
      title: t('commons.crews.new'), body: h('div', {},
        h('div', { class: 'field' }, h('label', {}, t('commons.crews.name')), nameIn),
        h('div', { class: 'field' }, h('label', {}, t('commons.crews.motto')), mottoIn),
      ),
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        { label: t('commons.crews.create'), kind: 'btn-primary', onClick: async (close) => {
          try {
            await api.post('/crews', { name: nameIn.value.trim(), motto: mottoIn.value.trim() || undefined });
            toast(t('commons.crews.founded'), nameIn.value.trim(), 'success');
            sound.reward();
            close();
            await loadCrews();
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } },
      ],
    });
  }

  // ── Expeditions ───────────────────────────────────────────────────────
  async function loadExpeditions() {
    try {
      // The expeditions card is where a player picks someone else's board, and
      // the community prize allowance (`community_prizes_left`, shared with the
      // Arena's event challenges) decides whether that lap pays or is practice.
      const [res] = await Promise.all([api.get('/expeditions'), app.refreshMe?.().catch(() => {}) ?? null]);
      expeditions = res.expeditions || [];
      if (disposed) return;
      renderExpeditions();
    } catch { /* ignore */ }
  }
  function renderExpeditions() {
    clear(expEl);
    const allowance = communityPrizeChip(app.me);
    if (allowance) expEl.appendChild(h('div', { class: 'row wrap', style: { marginBottom: '8px' } }, allowance));
    if (!expeditions.length) { expEl.appendChild(h('div', { class: 'small muted', style: { padding: '8px 0' } }, t('commons.expedition.none'))); return; }
    for (const ex of expeditions.slice(0, 8)) {
      expEl.appendChild(h('div', { class: 'blueprint-row' },
        h('div', { class: 'bp-main' },
          h('b', {}, ex.title),
          h('small', {}, `${ex.author_name} · ${ex.puzzle_name || ex.puzzle_id} · ${ex.par_moves} ${t('common.moves')} · ${t('commons.expedition.plays', { n: fmtNum(ex.plays) })}`),
        ),
        h('button', { class: 'btn btn-sm btn-soft', title: t('commons.expedition.play'), 'aria-label': t('commons.expedition.playAria', { title: ex.title }), onClick: () => app.go(`#/play/${ex.puzzle_id}?mode=expedition&expedition=${ex.id}`) }, icon('play')),
      ));
    }
  }

  renderChannelTabs();
  await Promise.all([loadPosts(), loadCrews(), loadExpeditions()]);

  return () => { disposed = true; offChat(); };
}
