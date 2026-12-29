// Commons — transmissions, live comms, crews and community expeditions.

import { api } from '../api.js';
import { app } from '../store.js';
import { t, L, getLang } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, sigil, clear, esc } from '../ui.js';
import { sound } from '../audio.js';

const CHANNEL_LABEL = { pengumuman: 'Pengumuman', strategi: 'Strategi', karya: 'Karya', tanya: 'Tanya', lore: 'Lore', temuan: 'Temuan' };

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
        h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'COMMONS'),
        h('h1', { style: { marginBottom: '6px' } }, t('commons.title')),
        h('p', { class: 'muted', style: { margin: 0, fontSize: '13.5px' } }, t('commons.lead')),
      ),
      h('button', { class: 'btn btn-primary btn-sm', onClick: openNewPost }, `${icon('edit')}<span>${t('commons.newPost')}</span>`),
    ),
  );

  const channelTabs = h('div', { class: 'tabs', style: { marginBottom: '12px' } });
  const postsEl = h('div', {});
  const chatMessages = h('div', { class: 'chat-messages' });
  const chatInput = h('input', { type: 'text', placeholder: 'Tulis pesan ke semesta…', 'aria-label': 'Tulis pesan ke chat publik', maxlength: '500', autocomplete: 'off' });
  const chatForm = h('form', { class: 'chat-form', onSubmit: (e) => { e.preventDefault(); sendChat(); } }, chatInput, h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, icon('send')));
  const chatCard = h('div', { class: 'card pad' },
    h('div', { class: 'section-head', style: { margin: '0 0 8px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'LIVE'), h('h3', {}, t('commons.chat'))),
      h('span', { class: 'live-dot' }),
    ),
    h('div', { class: 'chat-box' }, chatMessages, chatForm),
  );
  const crewsEl = h('div', {});
  const crewsCard = h('div', { class: 'card pad', style: { marginTop: '14px' } },
    h('div', { class: 'section-head', style: { margin: '0 0 4px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'CREWS'), h('h3', {}, t('commons.crews'))),
      h('button', { class: 'btn btn-sm btn-ghost', onClick: openNewCrew }, `${icon('plus')} Buat Kru`),
    ),
    crewsEl,
  );
  const expEl = h('div', {});
  const expCard = h('div', { class: 'card pad', style: { marginTop: '14px' } },
    h('div', { class: 'section-head', style: { margin: '0 0 4px' } },
      h('div', {}, h('div', { class: 'eyebrow' }, 'EXPEDITIONS'), h('h3', {}, t('commons.expeditions'))),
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
      channelTabs.appendChild(h('button', {
        class: `tab ${channel === c ? 'active' : ''}`,
        onClick: () => { channel = c; sound.click(); loadPosts(); },
      }, c === 'all' ? t('common.all') : (CHANNEL_LABEL[c] || c)));
    }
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
      postsEl.appendChild(h('div', { class: 'empty' }, h('b', {}, 'Belum ada transmisi'), 'Mulai percakapan pertama di kanal ini.'));
      return;
    }
    for (const p of posts) {
      const commentsOpen = expanded.has(p.id);
      const card = h('article', { class: 'card post-card' },
        h('div', { class: 'post-head' },
          h('span', { class: 'sigil', html: sigil(p.author_id) }),
          h('div', { class: 'post-author' }, h('b', {}, p.author_name), h('small', {}, p.author_title || 'Penjelajah')),
          h('span', { class: 'chip', style: { marginLeft: 'auto' } }, CHANNEL_LABEL[p.channel] || p.channel),
          h('span', { class: 'post-time' }, timeAgo(p.created_at)),
        ),
        h('h3', { class: 'post-title' }, p.title),
        h('p', { class: 'post-body' }, p.body),
        (p.tags || []).length ? h('div', { class: 'row wrap', style: { marginBottom: '10px' } }, ...p.tags.map((tg) => h('span', { class: 'tag' }, `#${tg}`))) : null,
        h('div', { class: 'post-foot' },
          h('button', { class: `post-action ${p.liked ? 'liked' : ''}`, onClick: () => toggleLike(p) }, h('span', { html: icon('heart') }), h('span', {}, String(p.like_count || 0))),
          h('button', { class: 'post-action', onClick: () => { if (expanded.has(p.id)) expanded.delete(p.id); else expanded.add(p.id); renderPosts(); } }, h('span', { html: icon('comment') }), h('span', {}, `${p.comment_count || 0} komentar`)),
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
    if (!(p.comments || []).length) list.appendChild(h('div', { class: 'small muted' }, 'Belum ada komentar.'));
    const input = h('input', { type: 'text', placeholder: 'Tulis komentar…', maxlength: '1000' });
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
    } }, input, h('button', { class: 'btn btn-sm btn-soft', type: 'submit', title: 'Kirim pesan', 'aria-label': 'Kirim pesan' }, icon('send')));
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
    const chSel = h('select', {}, ...channels.map((c) => h('option', { value: c, selected: c === 'tanya' }, CHANNEL_LABEL[c] || c)));
    const titleIn = h('input', { type: 'text', placeholder: 'Judul transmisi', maxlength: '80' });
    const bodyIn = h('textarea', { placeholder: 'Tulis pikiran, strategi, atau temuanmu…', maxlength: '4000', style: { minHeight: '150px' } });
    const tagsIn = h('input', { type: 'text', placeholder: 'tag1, tag2' });
    openModal({
      title: t('commons.newPost'),
      body: h('div', {},
        h('div', { class: 'form-grid' },
          h('div', { class: 'field' }, h('label', {}, 'Kanal'), chSel),
          h('div', { class: 'field' }, h('label', {}, 'Tag'), tagsIn),
        ),
        h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, 'Judul'), titleIn),
        h('div', { class: 'field' }, h('label', {}, 'Isi'), bodyIn),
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
            toast('Transmisi diterbitkan', res.post.title, 'success');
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
      h('b', { style: { color: m.simulated ? 'var(--violet)' : 'var(--cyan)' } }, m.name, m.simulated ? ' · arsiparis' : ''),
      h('span', { class: 'cm-time' }, timeAgo(m.at)),
      h('p', {}, m.body),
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
    if (!app.ws) { toast('Comms', 'Koneksi realtime belum siap.', 'error'); return; }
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
    if (!crews.length) { crewsEl.appendChild(h('div', { class: 'small muted', style: { padding: '8px 0' } }, 'Belum ada kru.')); return; }
    crews.forEach((c, i) => {
      crewsEl.appendChild(h('div', { class: 'crew-row' },
        h('span', { class: 'crew-rank' }, `#${i + 1}`),
        h('div', { class: 'crew-main' },
          h('b', {}, c.name, c.joined ? h('span', { class: 'chip green', style: { marginLeft: '7px' } }, 'anggota') : null),
          h('small', {}, `${c.motto} · ${c.member_count} anggota · ${fmtNum(c.xp)} XP`),
        ),
        c.joined ? null : h('button', { class: 'btn btn-sm btn-soft', onClick: () => joinCrew(c.id) }, 'Gabung'),
      ));
    });
  }
  async function joinCrew(id) {
    try {
      await api.post(`/crews/${id}/join`);
      toast('Kru', 'Kamu bergabung dengan kru.', 'success');
      sound.click();
      await loadCrews();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }
  function openNewCrew() {
    const nameIn = h('input', { type: 'text', placeholder: 'Nama kru', maxlength: '32' });
    const mottoIn = h('input', { type: 'text', placeholder: 'Motto kru', maxlength: '80' });
    openModal({
      title: 'Buat Kru', body: h('div', {},
        h('div', { class: 'field' }, h('label', {}, 'Nama kru'), nameIn),
        h('div', { class: 'field' }, h('label', {}, 'Motto'), mottoIn),
      ),
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        { label: 'Dirikan Kru', kind: 'btn-primary', onClick: async (close) => {
          try {
            await api.post('/crews', { name: nameIn.value.trim(), motto: mottoIn.value.trim() || undefined });
            toast('Kru didirikan', nameIn.value.trim(), 'success');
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
      const res = await api.get('/expeditions');
      expeditions = res.expeditions || [];
      if (disposed) return;
      renderExpeditions();
    } catch { /* ignore */ }
  }
  function renderExpeditions() {
    clear(expEl);
    if (!expeditions.length) { expEl.appendChild(h('div', { class: 'small muted', style: { padding: '8px 0' } }, 'Belum ada ekspedisi.')); return; }
    for (const ex of expeditions.slice(0, 8)) {
      expEl.appendChild(h('div', { class: 'blueprint-row' },
        h('div', { class: 'bp-main' },
          h('b', {}, ex.title),
          h('small', {}, `${ex.author_name} · ${ex.puzzle_name || ex.puzzle_id} · ${ex.par_moves} ${t('common.moves')} · ${fmtNum(ex.plays)} dimainkan`),
        ),
        h('button', { class: 'btn btn-sm btn-soft', title: 'Mainkan ekspedisi', 'aria-label': 'Mainkan ekspedisi ' + ex.title, onClick: () => app.go(`#/play/${ex.puzzle_id}?mode=expedition&expedition=${ex.id}`) }, icon('play')),
      ));
    }
  }

  renderChannelTabs();
  await Promise.all([loadPosts(), loadCrews(), loadExpeditions()]);

  return () => { disposed = true; offChat(); };
}
