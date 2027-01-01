// Arena — leaderboards, seasonal events and live community rooms.

import { api } from '../api.js';
import { app } from '../store.js';
import { t, L, getLang, titleText } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, sigil, starsHtml, clear, esc, copyText, orderRoomMembers, communityPrizeChip, roomPrizeChip, wireTablist } from '../ui.js';
import { sound } from '../audio.js';

const STATUS_CHIP = { waiting: ['cyan', 'arena.status.waiting'], racing: ['amber', 'arena.status.racing'], finished: ['green', 'arena.status.finished'] };

export async function renderArena(view, param, query) {
  let tab = query.tab || 'boards';
  let boardScope = ['daily', 'weekly', 'alltime', 'xp'].includes(query.tab) ? query.tab : 'alltime';
  if (['daily', 'weekly', 'alltime', 'xp'].includes(query.tab)) tab = 'boards';
  let boardPuzzle = query.puzzle_id || '';
  let eventsData = null;
  let roomsData = null;
  let boardData = null;
  let disposed = false;

  const tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Arena' });
  wireTablist(tabsEl);
  const contentEl = h('div', { role: 'tabpanel', id: 'arena-panel', style: { marginTop: '14px' } });

  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'ARENA'),
    h('h1', { style: { marginBottom: '6px' } }, t('arena.title')),
    h('p', { class: 'muted', style: { margin: '0 0 14px', fontSize: '13.5px' } }, t('arena.lead')),
    tabsEl,
  );

  function renderTabs() {
    clear(tabsEl);
    contentEl.setAttribute('aria-labelledby', 'arena-tab-' + tab);
    const defs = [['boards', t('arena.boards'), 'trophy'], ['events', t('arena.events'), 'bolt'], ['rooms', t('arena.rooms'), 'users']];
    for (const [id, label, ico] of defs) {
      tabsEl.appendChild(h('button', {
        class: 'tab ' + (tab === id ? 'active' : ''),
        role: 'tab',
        id: 'arena-tab-' + id,
        'aria-controls': 'arena-panel',
        'aria-selected': tab === id ? 'true' : 'false',
        tabindex: tab === id ? '0' : '-1',
        onClick: () => { tab = id; sound.click(); renderTabs(); loadTab(); },
      }, icon(ico) + ' ' + label));
    }
  }

  async function loadTab() {
    if (disposed) return;
    clear(contentEl);
    scopeSync = null;
    contentEl.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('common.loading')));
    try {
      if (tab === 'boards') await loadBoards();
      else if (tab === 'events') await loadEvents();
      else await loadRooms();
    } catch (e) {
      clear(contentEl);
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('toast.error')), e.message || String(e)));
    }
  }

  // ── Leaderboards ──────────────────────────────────────────────────────
  // The scope strip is a real tablist: one labelled strip, one selected tab and
  // one `role="tabpanel"` owner for the board it filters. The strip is built
  // once and only its state is synced, so a scope change (which re-reads the
  // board) cannot drop the focus an arrow key just moved there.
  const SCOPE_TABS = [['daily', 'arena.daily'], ['weekly', 'arena.weekly'], ['alltime', 'arena.alltime'], ['xp', 'arena.xp']];
  let scopeSync = null;
  async function loadBoards() {
    if (!scopeSync) {
      // Drop the loadTab placeholder: from here the panel owns the loading state,
      // so a scope change re-reads the board without rebuilding the strip.
      clear(contentEl);
      const scopeTabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('arena.scopeAria'), style: { marginBottom: '12px' } });
      wireTablist(scopeTabs);
      const scopePanel = h('div', { role: 'tabpanel', id: 'arena-scope-panel' });
      const filterSlot = h('span');
      for (const [id, key] of SCOPE_TABS) {
        scopeTabs.appendChild(h('button', {
          class: 'tab', role: 'tab', id: 'arena-scope-' + id,
          'aria-controls': 'arena-scope-panel',
          'aria-selected': 'false', tabindex: '-1',
          dataset: { scope: id },
          onClick: () => { if (boardScope === id) return; boardScope = id; sound.click(); loadBoards(); },
        }, t(key)));
      }
      contentEl.append(h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, scopeTabs, filterSlot), scopePanel);
      scopeSync = () => {
        for (const b of scopeTabs.querySelectorAll('[role="tab"]')) {
          const on = b.dataset.scope === boardScope;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
          b.tabIndex = on ? 0 : -1;
        }
        scopePanel.setAttribute('aria-labelledby', 'arena-scope-' + boardScope);
        clear(filterSlot);
        if (boardScope === 'alltime' || boardScope === 'weekly') {
          const sel = h('select', { style: { width: '220px' }, 'aria-label': t('arena.puzzleFilterAria'), onChange: () => { boardPuzzle = sel.value; loadBoards(); } },
            h('option', { value: '' }, t('arena.allPuzzles')),
            ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === boardPuzzle }, p.dim + 'D · ' + L(p, 'name'))),
          );
          filterSlot.append(sel);
        }
      };
    }
    scopeSync();
    const panel = contentEl.querySelector('#arena-scope-panel');
    if (panel) {
      clear(panel);
      panel.appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), t('common.loading')));
    }
    const qs = new URLSearchParams({ scope: boardScope, limit: '50' });
    if (boardPuzzle && (boardScope === 'alltime' || boardScope === 'weekly')) qs.set('puzzle_id', boardPuzzle);
    boardData = await api.get('/leaderboards?' + qs.toString());
    if (disposed || tab !== 'boards' || !panel) return;
    clear(panel);

    const rows = boardData.rows || [];
    const card = h('div', { class: 'card', style: { overflow: 'hidden' } });
    if (!rows.length) {
      card.appendChild(h('div', { class: 'empty', style: { margin: '14px' } }, h('b', {}, t('arena.noRuns')), t('arena.noRunsLead')));
    } else if (boardScope === 'xp') {
      const table = h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '#'), h('th', { scope: 'col' }, t('arena.col.explorer')), h('th', { scope: 'col' }, t('arena.col.title')), h('th', { scope: 'col' }, 'Level'), h('th', { scope: 'col' }, 'XP'), h('th', { scope: 'col' }, t('arena.col.solves')))),
        h('tbody', {}, ...rows.map((r) => h('tr', { class: (r.rank <= 3 ? 'top' + r.rank : '') + ' ' + (r.user_id === app.user?.id ? 'me' : '') },
          h('td', { class: 'rank' }, '#' + r.rank),
          h('td', {}, h('div', { class: 'row' }, h('span', { class: 'sigil sm', html: sigil(r.user_id) }), h('b', {}, r.name), r.simulated ? h('span', { class: 'tag' }, t('arena.room.archivist')) : null)),
          h('td', {}, titleText(r) || '—'),
          h('td', { class: 'mono' }, 'Lv ' + r.level),
          h('td', { class: 'mono', style: { color: 'var(--amber)' } }, fmtNum(r.xp)),
          h('td', { class: 'mono' }, fmtNum(r.solves)),
        ))),
      );
      card.appendChild(table);
    } else {
      const table = h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '#'), h('th', { scope: 'col' }, t('arena.col.explorer')), h('th', { scope: 'col' }, t('arena.col.puzzle')), h('th', { scope: 'col' }, t('common.time')), h('th', { scope: 'col' }, t('common.moves')), h('th', { scope: 'col' }, t('arena.col.mode')), h('th', { scope: 'col' }, ''))),
        h('tbody', {}, ...rows.map((r) => h('tr', { class: (r.rank <= 3 ? 'top' + r.rank : '') + ' ' + (r.user_id === app.user?.id ? 'me' : '') },
          h('td', { class: 'rank' }, '#' + r.rank),
          h('td', {}, h('div', { class: 'row' }, h('span', { class: 'sigil sm', html: sigil(r.user_id) }), h('div', {}, h('b', { style: { display: 'block', fontSize: '13px' } }, r.name), h('small', { class: 'muted' }, titleText(r) || '')), r.simulated ? h('span', { class: 'tag' }, t('arena.room.archivist')) : null)),
          h('td', {}, r.puzzle_name),
          h('td', { class: 'mono', style: { color: 'var(--cyan)' } }, fmtTime(r.time_ms)),
          h('td', { class: 'mono' }, String(r.moves)),
          h('td', {}, h('span', { class: 'chip' }, r.mode), r.stars ? h('span', { class: 'stars', style: { marginLeft: '6px' } }, '★'.repeat(r.stars)) : null),
          h('td', {}, h('button', { class: 'btn btn-sm btn-ghost', title: t('arena.watch'), onClick: () => app.go('#/play/' + r.puzzle_id + '?replay=' + r.run_id) }, icon('play'))),
        ))),
      );
      card.appendChild(table);
    }
    // The result card told the player where their record landed, but this board
    // stops at `limit` rows: anyone past that saw no row of their own and no
    // answer to the number the card printed. The board now reports the caller's
    // own standing from the same full list its rows are cut from.
    const me = boardData?.me;
    if (me && me.rank && !rows.some((r) => r.user_id === app.user?.id)) {
      card.appendChild(h('p', { class: 'small muted', style: { margin: '0', padding: '10px 14px', borderTop: '1px solid var(--line)' }, 'data-board': 'me' },
        t('arena.myPlace', { rank: me.rank, total: me.total })));
    }
    panel.appendChild(card);
  }

  // ── Events ────────────────────────────────────────────────────────────
  async function loadEvents() {
    // The community prize allowance is shared by every community board and is
    // spent by playing one, so the number on the card has to come from the same
    // read as the events list - a cached `app.me` from before the last lap would
    // still advertise prizes the server will no longer pay.
    const [ev] = await Promise.all([api.get('/events'), app.refreshMe?.().catch(() => {}) ?? null]);
    eventsData = ev;
    if (disposed || tab !== 'events') return;
    renderEvents();
  }

  function renderEvents() {
    clear(contentEl);
    const events = eventsData?.events || [];
    const season = eventsData?.season || app.me?.season;
    const head = h('div', { class: 'row wrap', style: { justifyContent: 'space-between', marginBottom: '12px' } },
      h('div', { class: 'row wrap' },
        h('span', { class: 'chip amber' }, t('obs.season') + ': ' + L(season, 'title')),
        h('span', { class: 'chip' }, t('arena.daysLeft', { n: season?.days_left ?? 0 })),
        communityPrizeChip(app.me),
      ),
      h('button', { class: 'btn btn-primary btn-sm', onClick: openCreateEvent }, icon('plus') + '<span>' + esc(t('arena.createEvent')) + '</span>'),
    );
    contentEl.appendChild(head);
    if (!events.length) {
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('arena.noEvents')), t('arena.noEventsLead')));
      return;
    }
    const now = eventsData?.server_time || app.serverTime;
    for (const ev of events) {
      const statusChip = ev.status === 'active' ? h('span', { class: 'chip green' }, t('arena.ev.active')) : ev.status === 'upcoming' ? h('span', { class: 'chip cyan' }, t('arena.ev.soon')) : h('span', { class: 'chip' }, t('arena.ev.ended'));
      const timeLeft = ev.status === 'active' ? ev.ends_at - now : ev.status === 'upcoming' ? ev.starts_at - now : 0;
      const card = h('div', { class: 'card event-card', style: { '--ev': ev.accent } },
        h('div', { class: 'event-top' },
          h('div', {},
            h('div', { class: 'row wrap', style: { marginBottom: '6px' } }, statusChip, h('span', { class: 'chip' }, ev.kind === 'weekly' ? t('arena.ev.weekly') : ev.kind === 'official' || ev.official ? t('arena.ev.official') : t('arena.ev.community')), h('span', { class: 'chip' }, t('arena.ev.participants', { n: ev.participants }))),
            h('h3', { class: 'event-title' }, L(ev, 'title')),
          ),
          h('div', { style: { textAlign: 'right' } },
            ev.status === 'active' ? h('div', { class: 'mono small', style: { color: 'var(--amber)' } }, '⏱ ' + fmtTime(Math.max(0, timeLeft))) : null,
            h('div', { class: 'small muted' }, t('arena.ev.reward', { xp: ev.reward_xp, credits: ev.reward_credits, creditsLabel: t('common.credits') })),
          ),
        ),
        h('p', { class: 'event-desc' }, L(ev, 'description')),
        h('div', { class: 'challenge-list' }, ...(ev.challenges || []).map((ch) => {
          const done = (ev.my_completed || []).includes(ch.id);
          return h('div', { class: 'challenge-row ' + (done ? 'done' : '') },
            h('span', { class: 'cr-ico', html: icon(done ? 'check' : 'target') }),
            h('div', { class: 'cr-main' },
              h('b', {}, L(ch, 'title')),
              h('small', {}, L(ch, 'puzzle_name') + ' · ' + ch.par_moves + ' ' + t('common.moves') + ' · ' + fmtTime(ch.par_time_ms) + ' · +' + ch.reward_xp + ' XP'),
            ),
            ev.status === 'active'
              ? h('button', { class: 'btn btn-sm btn-soft', onClick: () => app.go('#/play/' + ch.puzzle_id + '?mode=event&event=' + ev.id + '&challenge=' + ch.id) }, done ? t('arena.ev.repeat') : t('arena.ev.play'))
              : null,
          );
        })),
        h('div', { class: 'row wrap', style: { marginTop: '4px' } },
          ev.joined ? h('span', { class: 'chip green' }, t('arena.ev.registered', { done: (ev.my_completed || []).length, total: (ev.challenges || []).length })) : h('button', { class: 'btn btn-sm btn-primary', onClick: () => joinEvent(ev.id) }, t('arena.ev.join')),
          ev.bonus_claimed ? h('span', { class: 'chip amber' }, t('arena.ev.bonus')) : null,
          h('span', { class: 'small muted' }, t('arena.ev.totalTime', { time: fmtTime(ev.my_total_time_ms || 0) })),
        ),
        (ev.leaderboard || []).length ? h('div', { style: { marginTop: '12px' } },
          h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, t('arena.ev.standings')),
          h('div', { class: 'col', style: { gap: '4px' } }, ...ev.leaderboard.slice(0, 5).map((r) => h('div', { class: 'row', style: { justifyContent: 'space-between', fontSize: '12.5px' } },
            h('span', {}, h('b', { class: 'mono', style: { marginRight: '8px', color: 'var(--amber)' } }, '#' + r.rank), r.name, r.simulated ? h('span', { class: 'tag', style: { marginLeft: '6px' } }, t('arena.room.archivist')) : null),
            h('span', { class: 'mono muted' }, t('arena.ev.standingsRow', { n: r.completed, time: fmtTime(r.total_time_ms) })),
          ))),
        ) : null,
      );
      contentEl.appendChild(card);
    }
  }

  async function joinEvent(id) {
    try {
      const res = await api.post('/events/' + id + '/join');
      toast('Event', t('arena.ev.joined', { title: L(res.event, 'title') }), 'success');
      sound.click();
      await loadEvents();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  function openCreateEvent() {
    const title = h('input', { type: 'text', id: 'ev-title', placeholder: t('arena.ev.titlePh'), maxlength: '60' });
    const desc = h('textarea', { id: 'ev-desc', placeholder: t('arena.ev.descPh'), maxlength: '400' });
    const puzzleSel = h('select', { id: 'ev-puzzle' }, ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === 'cube-3' }, p.dim + 'D · ' + L(p, 'name'))));
    const hours = h('input', { type: 'number', id: 'ev-hours', min: '1', max: '168', value: '72' });
    const chTitle = h('input', { type: 'text', id: 'ev-challenge', placeholder: t('arena.ev.challengePh'), maxlength: '60' });
    const body = h('div', {},
      h('div', { class: 'field' }, h('label', { for: 'ev-title' }, t('arena.ev.title')), title),
      h('div', { class: 'field' }, h('label', { for: 'ev-desc' }, t('arena.ev.desc')), desc),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', { for: 'ev-puzzle' }, 'Puzzle'), puzzleSel),
        h('div', { class: 'field' }, h('label', { for: 'ev-hours' }, t('arena.ev.duration')), hours),
      ),
      h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', { for: 'ev-challenge' }, t('arena.ev.challengeTitle')), chTitle),
    );
    openModal({
      title: t('arena.ev.createTitle'), body,
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        {
          label: t('arena.ev.publish'), kind: 'btn-primary',
          onClick: async (close) => {
            try {
              const res = await api.post('/events', {
                title: title.value.trim(), description: desc.value.trim(), puzzle_id: puzzleSel.value,
                duration_hours: parseInt(hours.value, 10) || 72, challenge_title: chTitle.value.trim() || undefined,
              });
              toast(t('arena.ev.published'), L(res.event, 'title'), 'success');
              close();
              await loadEvents();
            } catch (e) { toast(t('toast.error'), e.message, 'error'); }
          },
        },
      ],
    });
  }

  // ── Rooms ─────────────────────────────────────────────────────────────
  async function loadRooms() {
    // The race prize allowance (`MAX_ROOM_PRIZES_PER_DAY` clean, paced race
    // finishes a day) is spent by racing, so the number on the rooms tab has to
    // come from a fresh `GET /api/me` in the same read as the room list - a
    // cached `app.me` from before the last race would still advertise prizes the
    // server will pay only as a consolation.
    const [rm] = await Promise.all([api.get('/rooms'), app.refreshMe?.().catch(() => {}) ?? null]);
    roomsData = rm;
    if (disposed || tab !== 'rooms') return;
    renderRooms();
  }

  // A live race is played as a series (best of 3 or 5) and the server keeps the
  // decided rounds (`RoomView.series`). The Play page printed the tally, but the
  // Arena — where a player picks which room to enter — showed only this board's
  // podium, so "who is ahead 2-1" was invisible from the room card itself.
  function seriesText(room) {
    const series = (room.series || []).filter((s) => s.wins > 0);
    if (!series.length) return '';
    return t('play.series') + ': ' + series.map((s) => s.name + ' ' + s.wins).join(' · ');
  }

  function openRoomWatch(room) {
    let cur = room;
    const membersEl = h('div', { class: 'room-live' });
    const chatEl = h('div', { class: 'room-chat', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': t('room.chat') });
    const chatInput = h('input', { type: 'text', placeholder: t('arena.room.chatPh'), 'aria-label': t('arena.room.chatAria'), maxlength: '300', autocomplete: 'off' });
    const seen = new Set();
    const msgs = [];
    const renderChat = () => {
      clear(chatEl);
      for (const m of msgs) chatEl.appendChild(h('div', { class: 'room-chat-msg ' + (m.user_id === app.user?.id ? 'mine' : '') }, h('b', {}, m.name), h('span', {}, m.body)));
      chatEl.scrollTop = chatEl.scrollHeight;
    };
    const append = (m) => { if (!m || seen.has(m.id)) return; seen.add(m.id); msgs.push(m); if (msgs.length > 60) msgs.shift(); renderChat(); };
    const renderMembers = () => {
      clear(membersEl);
      const seriesLine = seriesText(cur);
      if (seriesLine) membersEl.appendChild(h('div', { class: 'small muted room-series', style: { marginBottom: '6px' } }, seriesLine));
      const list = orderRoomMembers(cur.members, cur.ranking);
      for (const m of list) {
        membersEl.appendChild(h('div', { class: 'room-member ' + (m.finished ? 'finished' : '') + (m.assisted ? ' assisted' : ''), title: m.assisted ? t('play.assistedTitle') : '' },
          h('span', { class: 'rm-name' }, m.name + (m.simulated ? t('play.archivist') : '') + (m.assisted ? ' · solver' : '') + (m.left ? t('room.left') : '') + (m.ready && cur.status === 'waiting' ? ' ✓' : '')),
          h('div', { class: 'progress' }, h('i', { style: { width: (m.progress || 0) + '%' } })),
          h('span', { class: 'rm-time' }, m.finished ? fmtTime(m.time_ms) : (m.progress || 0) + '%')));
      }
    };
    const send = async () => {
      const text = chatInput.value.trim();
      if (!text) return;
      chatInput.value = '';
      try { const res = await api.post('/rooms/' + cur.id + '/chat', { body: text }); append(res.message); } catch (e) { toast(t('toast.error'), e.message, 'error'); }
    };
    chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    for (const m of room.chat || []) append(m);
    renderMembers();
    renderChat();
    const offRoom = app.on('room', (r) => { if (r && r.id === cur.id) { cur = r; renderMembers(); } });
    const offChat = app.on('room_chat', (ev) => { if (ev.room_id === cur.id) append(ev.message); });
    const body = h('div', {},
      h('div', { class: 'row wrap', style: { marginBottom: '8px' } },
        h('button', { class: 'chip-btn', title: t('arena.room.copyCode'), 'aria-label': t('arena.room.copyCode') + ' ' + cur.code, onClick: async () => { const ok = await copyText(cur.code); toast(ok ? t('arena.room.codeCopied') : t('arena.room.copyFailed'), ok ? t('arena.room.codeToast', { code: cur.code }) : t('arena.room.copyManual', { code: cur.code }), ok ? 'success' : 'error'); } }, t('arena.room.codeLabel', { code: cur.code })),
        h('span', { class: 'chip' }, cur.puzzle_name || cur.puzzle_id),
        h('span', { class: 'small muted' }, 'host ' + cur.host_name),
      ),
      membersEl,
      h('div', { class: 'room-chat-wrap' }, chatEl, h('div', { class: 'room-chat-form' }, chatInput, h('button', { class: 'btn btn-sm btn-soft', title: t('arena.room.send'), 'aria-label': t('arena.room.send'), onClick: send }, h('span', { html: icon('send') })))),
    );
    openModal({ title: t('arena.room.watchTitle', { name: cur.name }), body, wide: true, onClose: () => { offRoom(); offChat(); } });
  }

  function renderRooms() {
    clear(contentEl);
    const rooms = roomsData?.rooms || [];
    const me = app.user?.id;

    const puzzleSel = h('select', { style: { width: '190px' }, 'aria-label': t('arena.room.puzzleAria') }, ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === 'cube-3' }, p.dim + 'D · ' + L(p, 'name'))));
    const nameIn = h('input', { type: 'text', placeholder: t('arena.room.namePh'), 'aria-label': t('arena.room.nameAria'), maxlength: '40', style: { width: '170px' } });
    const simChk = h('input', { type: 'checkbox', checked: true, style: { width: '16px', height: '16px' } });
    const codeIn = h('input', { type: 'text', placeholder: t('arena.room.codePh'), 'aria-label': t('arena.room.codeAria'), maxlength: '8', style: { width: '110px', textTransform: 'uppercase' } });
    const quickBtn = h('button', { class: 'btn btn-sm btn-soft', onClick: async () => {
      try {
        const res = await api.post('/rooms/quick', { puzzle_id: puzzleSel.value });
        toast(res.created ? t('arena.room.quickCreated') : 'Quick Match', t('arena.room.toastRoom', { name: res.room.name, code: res.room.code }), 'success');
        sound.click();
        app.go('#/play/' + res.room.puzzle_id + '?mode=room&room=' + res.room.id);
      } catch (e) { toast(t('toast.error'), e.message, 'error'); }
    } }, icon('bolt') + '<span>' + t('arena.quick') + '</span>');
    const joinCodeBtn = h('button', { class: 'btn btn-sm', onClick: async () => {
      const code = codeIn.value.trim().toUpperCase();
      if (!code) { toast(t('arena.room.codePh'), t('arena.room.needCode'), 'info'); return; }
      try {
        const res = await api.post('/rooms/join-code', { code });
        toast(t('arena.room.joined'), res.room.name, 'success');
        sound.click();
        app.go('#/play/' + res.room.puzzle_id + '?mode=room&room=' + res.room.id);
      } catch (e) { toast(t('toast.error'), e.message, 'error'); }
    } }, t('arena.joinCode'));
    codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); joinCodeBtn.click(); } });
    const createRoom = async () => {
      try {
        const res = await api.post('/rooms', { puzzle_id: puzzleSel.value, name: nameIn.value.trim() || undefined, simulated: simChk.checked });
        toast(t('arena.room.created'), t('arena.room.toastRoom', { name: res.room.name, code: res.room.code }), 'success');
        sound.click();
        await loadRooms();
      } catch (e) { toast(t('toast.error'), e.message, 'error'); }
    };
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); createRoom(); } });
    const createBar = h('div', { class: 'card pad', style: { marginBottom: '12px' } },
      h('div', { class: 'row wrap' },
        puzzleSel, nameIn,
        h('label', { class: 'row small muted', style: { gap: '6px' } }, simChk, t('arena.room.archivist')),
        h('button', { class: 'btn btn-primary btn-sm', onClick: createRoom }, icon('plus') + '<span>' + t('arena.createRoom') + '</span>'),
        quickBtn,
      ),
      h('div', { class: 'row wrap', style: { marginTop: '8px' } }, codeIn, joinCodeBtn,
        h('span', { class: 'small muted' }, t('arena.room.quickLead'))),
      h('div', { class: 'row wrap', style: { marginTop: '8px' } }, roomPrizeChip(app.me)),
    );
    contentEl.appendChild(createBar);

    if (!rooms.length) {
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, t('arena.room.none')), t('arena.noRooms')));
      return;
    }
    for (const r of rooms) {
      // A racer who left after finishing keeps their result row on this round's
      // board (`left`), so membership and the seat count ignore departed rows.
      const present = (r.members || []).filter((m) => !m.left);
      const isMember = present.some((m) => m.user_id === me);
      const isHost = r.host_id === me;
      const [chipCls, chipKey] = STATUS_CHIP[r.status] || ['cyan', null];
      const chipLabel = chipKey ? t(chipKey) : r.status;
      const realCount = present.filter((m) => !m.simulated).length;
      const card = h('div', { class: 'card room-card' },
        h('div', { class: 'room-top' },
          h('div', {},
            h('b', {}, r.name),
            h('div', { class: 'small muted' }, (r.puzzle_name || r.puzzle_id) + ' · ' + (r.size_label || '') + ' · host ' + r.host_name + ' · ' + t('arena.room.codePh').toLowerCase() + ' ', h('button', { class: 'chip-btn', title: t('arena.room.copyCode'), 'aria-label': t('arena.room.copyCode') + ' ' + r.code, style: { padding: '1px 7px' }, onClick: async () => { const ok = await copyText(r.code); toast(ok ? t('arena.room.codeCopied') : t('arena.room.copyFailed'), ok ? t('arena.room.codeToast', { code: r.code }) : t('arena.room.copyManual', { code: r.code }), ok ? 'success' : 'error'); sound.click(); } }, h('span', { class: 'mono', style: { color: 'var(--cyan)' } }, r.code))),
          ),
          h('div', { class: 'row wrap', style: { gap: '6px' } },
            h('span', { class: 'chip' }, t('arena.room.real', { n: realCount })),
            r.status === 'waiting' ? h('span', { class: 'chip' }, t('arena.room.readyCount', { ready: present.filter((m) => m.ready).length, total: present.length })) : null,
            r.round ? h('span', { class: 'chip' }, t('arena.room.round', { n: r.round + 1 })) : null,
            h('span', { class: 'chip ' + chipCls }, chipLabel),
          ),
        ),
        h('div', { class: 'room-members' }, ...orderRoomMembers(r.members, r.ranking).map((m) => h('div', { class: 'room-member ' + (m.finished ? 'finished' : '') + (m.assisted ? ' assisted' : ''), title: m.assisted ? t('play.assistedTitle') : '' },
          h('span', { class: 'sigil sm', html: sigil(m.user_id) }),
          h('span', { class: 'rm-name' }, m.name, m.user_id === me ? t('play.you') : '', m.simulated ? t('play.archivist') : '', m.assisted ? ' · solver' : '', m.left ? t('room.left') : '', m.ready && r.status === 'waiting' ? ' ✓' : ''),
          h('div', { class: 'progress' }, h('i', { style: { width: (m.progress || 0) + '%' } })),
          h('span', { class: 'rm-time' }, m.finished ? fmtTime(m.time_ms) : (m.progress || 0) + '%'),
        ))),
        seriesText(r) ? h('div', { class: 'small muted room-series', style: { marginTop: '6px' } }, seriesText(r)) : null,
        (r.chat || []).length ? h('div', { class: 'room-chat-preview' }, h('b', {}, (r.chat[r.chat.length - 1].name) + ': '), r.chat[r.chat.length - 1].body) : null,
        h('div', { class: 'row wrap', style: { marginTop: '8px' } },
          !isMember && r.status !== 'finished' ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => roomAction(r.id, 'join') }, t('arena.join')) : null,
          isMember && r.status === 'waiting' ? h('button', { class: 'btn btn-sm', onClick: () => roomAction(r.id, 'ready', { ready: !present.find((m) => m.user_id === me)?.ready }) }, t('arena.ready')) : null,
          isHost && r.status === 'waiting' ? h('button', { class: 'btn btn-sm btn-soft', onClick: () => roomAction(r.id, 'start') }, icon('bolt') + '<span>' + t('arena.start') + '</span>') : null,
          isMember && r.status === 'racing' ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => app.go('#/play/' + r.puzzle_id + '?mode=room&room=' + r.id) }, icon('play') + '<span>' + esc(t('arena.room.raceCta')) + '</span>') : null,
          r.status === 'racing' ? h('button', { class: 'btn btn-sm btn-ghost', onClick: () => openRoomWatch(r) }, icon('eye') + '<span>' + t('arena.watchLive') + '</span>') : null,
          isHost && r.status === 'finished' ? h('button', { class: 'btn btn-sm btn-soft', onClick: () => roomAction(r.id, 'rematch') }, icon('refresh') + '<span>' + t('arena.rematch') + '</span>') : null,
          isMember && r.status === 'finished' ? h('button', { class: 'btn btn-sm', onClick: () => app.go('#/play/' + r.puzzle_id + '?mode=room&room=' + r.id) }, t('play.playAgain')) : null,
          isMember ? h('button', { class: 'btn btn-sm btn-ghost', onClick: () => roomAction(r.id, 'leave') }, t('arena.leave')) : null,
        ),
      );
      contentEl.appendChild(card);
    }
  }

  async function roomAction(id, action, body) {
    try {
      if (action === 'leave') await api.post('/rooms/' + id + '/leave');
      else await api.post('/rooms/' + id + '/' + action, body || {});
      sound.click();
      await loadRooms();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  // Live room updates from the universe websocket.
  let renderPending = false;
  const scheduleRoomsRender = () => {
    if (renderPending || tab !== 'rooms' || disposed) return;
    renderPending = true;
    requestAnimationFrame(() => { renderPending = false; if (tab === 'rooms' && !disposed) renderRooms(); });
  };
  const offRooms = app.on('rooms', (rooms) => {
    if (tab !== 'rooms' || disposed) return;
    roomsData = { rooms: rooms || [] };
    scheduleRoomsRender();
  });
  const offRoom = app.on('room', (r) => {
    if (tab !== 'rooms' || disposed || !r) return;
    const list = roomsData?.rooms || [];
    const idx = list.findIndex((x) => x.id === r.id);
    if (idx >= 0) list[idx] = r; else list.unshift(r);
    roomsData = { rooms: list };
    scheduleRoomsRender();
  });

  renderTabs();
  clear(view);
  view.appendChild(hero);
  view.appendChild(contentEl);
  await loadTab();

  return () => { disposed = true; offRooms(); offRoom(); };
}
