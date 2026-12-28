// Arena — leaderboards, seasonal events and live community rooms.

import { api } from '../api.js';
import { app } from '../store.js';
import { t, L, getLang } from '../i18n.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, timeAgo, sigil, starsHtml, clear, esc } from '../ui.js';
import { sound } from '../audio.js';

const STATUS_CHIP = { waiting: ['cyan', 'Menunggu'], racing: ['amber', 'Balapan'], finished: ['green', 'Selesai'] };

export async function renderArena(view, param, query) {
  let tab = query.tab || 'boards';
  let boardScope = ['daily', 'weekly', 'alltime', 'xp'].includes(query.tab) ? query.tab : 'alltime';
  if (['daily', 'weekly', 'alltime', 'xp'].includes(query.tab)) tab = 'boards';
  let boardPuzzle = query.puzzle_id || '';
  let eventsData = null;
  let roomsData = null;
  let boardData = null;
  let disposed = false;

  const tabsEl = h('div', { class: 'tabs' });
  const contentEl = h('div', { style: { marginTop: '14px' } });

  const hero = h('section', { class: 'card pad fade-up', style: { marginBottom: '14px' } },
    h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'ARENA'),
    h('h1', { style: { marginBottom: '6px' } }, t('arena.title')),
    h('p', { class: 'muted', style: { margin: '0 0 14px', fontSize: '13.5px' } }, t('arena.lead')),
    tabsEl,
  );

  function renderTabs() {
    clear(tabsEl);
    const defs = [['boards', 'Papan Peringkat', 'trophy'], ['events', 'Event', 'bolt'], ['rooms', 'Room Langsung', 'users']];
    for (const [id, label, ico] of defs) {
      tabsEl.appendChild(h('button', {
        class: `tab ${tab === id ? 'active' : ''}`,
        onClick: () => { tab = id; sound.click(); renderTabs(); loadTab(); },
      }, `${icon(ico)} ${label}`));
    }
  }

  async function loadTab() {
    if (disposed) return;
    clear(contentEl);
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
  async function loadBoards() {
    const qs = new URLSearchParams({ scope: boardScope, limit: '50' });
    if (boardPuzzle && (boardScope === 'alltime' || boardScope === 'weekly')) qs.set('puzzle_id', boardPuzzle);
    boardData = await api.get(`/leaderboards?${qs.toString()}`);
    if (disposed || tab !== 'boards') return;
    clear(contentEl);

    const scopeTabs = h('div', { class: 'tabs', style: { marginBottom: '12px' } });
    for (const [id, label] of [['daily', t('arena.daily')], ['weekly', t('arena.weekly')], ['alltime', t('arena.alltime')], ['xp', t('arena.xp')]]) {
      scopeTabs.appendChild(h('button', {
        class: `tab ${boardScope === id ? 'active' : ''}`,
        onClick: () => { boardScope = id; sound.click(); loadBoards(); },
      }, label));
    }
    const filters = h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, scopeTabs);
    if (boardScope === 'alltime' || boardScope === 'weekly') {
      const sel = h('select', { style: { width: '220px' }, onChange: () => { boardPuzzle = sel.value; loadBoards(); } },
        h('option', { value: '' }, 'Semua puzzle'),
        ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === boardPuzzle }, `${p.dim}D · ${L(p, 'name')}`)),
      );
      filters.appendChild(sel);
    }
    contentEl.appendChild(filters);

    const rows = boardData.rows || [];
    const card = h('div', { class: 'card', style: { overflow: 'hidden' } });
    if (!rows.length) {
      card.appendChild(h('div', { class: 'empty', style: { margin: '14px' } }, h('b', {}, 'Belum ada run'), 'Jadilah yang pertama menaklukkan papan ini.'));
    } else if (boardScope === 'xp') {
      const table = h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Penjelajah'), h('th', {}, 'Gelar'), h('th', {}, 'Level'), h('th', {}, 'XP'), h('th', {}, 'Penaklukan'))),
        h('tbody', {}, ...rows.map((r) => h('tr', { class: `${r.rank <= 3 ? `top${r.rank}` : ''} ${r.user_id === app.user?.id ? 'me' : ''}` },
          h('td', { class: 'rank' }, `#${r.rank}`),
          h('td', {}, h('div', { class: 'row' }, h('span', { class: 'sigil sm', html: sigil(r.user_id) }), h('b', {}, r.name), r.simulated ? h('span', { class: 'tag' }, 'arsiparis') : null)),
          h('td', {}, r.title || '—'),
          h('td', { class: 'mono' }, `Lv ${r.level}`),
          h('td', { class: 'mono', style: { color: 'var(--amber)' } }, fmtNum(r.xp)),
          h('td', { class: 'mono' }, fmtNum(r.solves)),
        ))),
      );
      card.appendChild(table);
    } else {
      const table = h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Penjelajah'), h('th', {}, 'Puzzle'), h('th', {}, t('common.time')), h('th', {}, t('common.moves')), h('th', {}, 'Mode'), h('th', {}, ''))),
        h('tbody', {}, ...rows.map((r) => h('tr', { class: `${r.rank <= 3 ? `top${r.rank}` : ''} ${r.user_id === app.user?.id ? 'me' : ''}` },
          h('td', { class: 'rank' }, `#${r.rank}`),
          h('td', {}, h('div', { class: 'row' }, h('span', { class: 'sigil sm', html: sigil(r.user_id) }), h('div', {}, h('b', { style: { display: 'block', fontSize: '13px' } }, r.name), h('small', { class: 'muted' }, r.title || '')), r.simulated ? h('span', { class: 'tag' }, 'arsiparis') : null)),
          h('td', {}, r.puzzle_name),
          h('td', { class: 'mono', style: { color: 'var(--cyan)' } }, fmtTime(r.time_ms)),
          h('td', { class: 'mono' }, String(r.moves)),
          h('td', {}, h('span', { class: 'chip' }, r.mode), r.stars ? h('span', { class: 'stars', style: { marginLeft: '6px' } }, '★'.repeat(r.stars)) : null),
          h('td', {}, h('button', { class: 'btn btn-sm btn-ghost', title: t('arena.watch'), onClick: () => app.go(`#/play/${r.puzzle_id}?replay=${r.run_id}`) }, icon('play'))),
        ))),
      );
      card.appendChild(table);
    }
    contentEl.appendChild(card);
  }

  // ── Events ────────────────────────────────────────────────────────────
  async function loadEvents() {
    eventsData = await api.get('/events');
    if (disposed || tab !== 'events') return;
    renderEvents();
  }

  function renderEvents() {
    clear(contentEl);
    const events = eventsData?.events || [];
    const season = eventsData?.season || app.me?.season;
    const head = h('div', { class: 'row wrap', style: { justifyContent: 'space-between', marginBottom: '12px' } },
      h('div', { class: 'row wrap' },
        h('span', { class: 'chip amber' }, `${t('obs.season')}: ${L(season, 'title')}`),
        h('span', { class: 'chip' }, `${season?.days_left ?? 0} hari lagi`),
      ),
      h('button', { class: 'btn btn-primary btn-sm', onClick: openCreateEvent }, `${icon('plus')}<span>Buat Event</span>`),
    );
    contentEl.appendChild(head);
    if (!events.length) {
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, 'Belum ada event'), 'Buat event komunitas pertamamu.'));
      return;
    }
    const now = eventsData?.server_time || app.serverTime;
    for (const ev of events) {
      const statusChip = ev.status === 'active' ? h('span', { class: 'chip green' }, '● AKTIF') : ev.status === 'upcoming' ? h('span', { class: 'chip cyan' }, 'SEGERA') : h('span', { class: 'chip' }, 'BERAKHIR');
      const timeLeft = ev.status === 'active' ? ev.ends_at - now : ev.status === 'upcoming' ? ev.starts_at - now : 0;
      const card = h('div', { class: 'card event-card', style: { '--ev': ev.accent } },
        h('div', { class: 'event-top' },
          h('div', {},
            h('div', { class: 'row wrap', style: { marginBottom: '6px' } }, statusChip, h('span', { class: 'chip' }, ev.kind === 'official' ? 'resmi' : 'komunitas'), h('span', { class: 'chip' }, `${ev.participants} peserta`)),
            h('h3', { class: 'event-title' }, L(ev, 'title')),
          ),
          h('div', { style: { textAlign: 'right' } },
            ev.status === 'active' ? h('div', { class: 'mono small', style: { color: 'var(--amber)' } }, `⏱ ${fmtTime(Math.max(0, timeLeft))}`) : null,
            h('div', { class: 'small muted' }, `Hadiah ${ev.reward_xp} XP · ${ev.reward_credits} ${t('common.credits')}`),
          ),
        ),
        h('p', { class: 'event-desc' }, L(ev, 'description')),
        h('div', { class: 'challenge-list' }, ...(ev.challenges || []).map((ch) => {
          const done = (ev.my_completed || []).includes(ch.id);
          return h('div', { class: `challenge-row ${done ? 'done' : ''}` },
            h('span', { class: 'cr-ico', html: icon(done ? 'check' : 'target') }),
            h('div', { class: 'cr-main' },
              h('b', {}, L(ch, 'title')),
              h('small', {}, `${L(ch, 'puzzle_name')} · ${ch.par_moves} ${t('common.moves')} · ${fmtTime(ch.par_time_ms)} · +${ch.reward_xp} XP`),
            ),
            ev.status === 'active'
              ? h('button', { class: 'btn btn-sm btn-soft', onClick: () => app.go(`#/play/${ch.puzzle_id}?mode=event&event=${ev.id}&challenge=${ch.id}`) }, done ? 'Ulangi' : 'Main')
              : null,
          );
        })),
        h('div', { class: 'row wrap', style: { marginTop: '4px' } },
          ev.joined ? h('span', { class: 'chip green' }, `✓ Terdaftar · ${(ev.my_completed || []).length}/${(ev.challenges || []).length} tantangan`) : h('button', { class: 'btn btn-sm btn-primary', onClick: () => joinEvent(ev.id) }, 'Gabung Event'),
          ev.bonus_claimed ? h('span', { class: 'chip amber' }, '★ Bonus tuntas diklaim') : null,
          h('span', { class: 'small muted' }, `Total waktu: ${fmtTime(ev.my_total_time_ms || 0)}`),
        ),
        (ev.leaderboard || []).length ? h('div', { style: { marginTop: '12px' } },
          h('div', { class: 'eyebrow', style: { marginBottom: '6px' } }, 'KLASEMEN EVENT'),
          h('div', { class: 'col', style: { gap: '4px' } }, ...ev.leaderboard.slice(0, 5).map((r) => h('div', { class: 'row', style: { justifyContent: 'space-between', fontSize: '12.5px' } },
            h('span', {}, h('b', { class: 'mono', style: { marginRight: '8px', color: 'var(--amber)' } }, `#${r.rank}`), r.name, r.simulated ? h('span', { class: 'tag', style: { marginLeft: '6px' } }, 'arsiparis') : null),
            h('span', { class: 'mono muted' }, `${r.completed} tantangan · ${fmtTime(r.total_time_ms)}`),
          ))),
        ) : null,
      );
      contentEl.appendChild(card);
    }
  }

  async function joinEvent(id) {
    try {
      const res = await api.post(`/events/${id}/join`);
      toast('Event', `Kamu bergabung dengan ${L(res.event, 'title')}.`, 'success');
      sound.click();
      await loadEvents();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  function openCreateEvent() {
    const title = h('input', { type: 'text', placeholder: 'mis. Turnamen Tesseract Sabtu', maxlength: '60' });
    const desc = h('textarea', { placeholder: 'Deskripsi event…', maxlength: '400' });
    const puzzleSel = h('select', {}, ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === 'cube-3' }, `${p.dim}D · ${L(p, 'name')}`)));
    const hours = h('input', { type: 'number', min: '1', max: '168', value: '72' });
    const chTitle = h('input', { type: 'text', placeholder: 'Judul tantangan (opsional)', maxlength: '60' });
    const body = h('div', {},
      h('div', { class: 'field' }, h('label', {}, 'Judul event'), title),
      h('div', { class: 'field' }, h('label', {}, 'Deskripsi'), desc),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', {}, 'Puzzle'), puzzleSel),
        h('div', { class: 'field' }, h('label', {}, 'Durasi (jam)'), hours),
      ),
      h('div', { class: 'field', style: { marginTop: '10px' } }, h('label', {}, 'Judul tantangan'), chTitle),
    );
    openModal({
      title: 'Buat Event Komunitas', body,
      actions: [
        { label: t('common.cancel'), kind: 'btn-ghost', onClick: (close) => close() },
        {
          label: 'Terbitkan Event', kind: 'btn-primary',
          onClick: async (close) => {
            try {
              const res = await api.post('/events', {
                title: title.value.trim(), description: desc.value.trim(), puzzle_id: puzzleSel.value,
                duration_hours: parseInt(hours.value, 10) || 72, challenge_title: chTitle.value.trim() || undefined,
              });
              toast('Event diterbitkan', L(res.event, 'title'), 'success');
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
    roomsData = await api.get('/rooms');
    if (disposed || tab !== 'rooms') return;
    renderRooms();
  }

  function renderRooms() {
    clear(contentEl);
    const rooms = roomsData?.rooms || [];
    const me = app.user?.id;

    const puzzleSel = h('select', { style: { width: '200px' } }, ...(app.catalog?.puzzles || []).map((p) => h('option', { value: p.id, selected: p.id === 'cube-3' }, `${p.dim}D · ${L(p, 'name')}`)));
    const nameIn = h('input', { type: 'text', placeholder: 'Nama room', maxlength: '40', style: { width: '190px' } });
    const simChk = h('input', { type: 'checkbox', checked: true, style: { width: '16px', height: '16px' } });
    const createBar = h('div', { class: 'card pad', style: { marginBottom: '12px' } },
      h('div', { class: 'row wrap' },
        puzzleSel, nameIn,
        h('label', { class: 'row small muted', style: { gap: '6px' } }, simChk, 'Arsiparis'),
        h('button', { class: 'btn btn-primary btn-sm', onClick: async () => {
          try {
            const res = await api.post('/rooms', { puzzle_id: puzzleSel.value, name: nameIn.value.trim() || undefined, simulated: simChk.checked });
            toast('Room dibuat', `${res.room.name} · kode ${res.room.code}`, 'success');
            sound.click();
            await loadRooms();
          } catch (e) { toast(t('toast.error'), e.message, 'error'); }
        } }, `${icon('plus')}<span>${t('arena.createRoom')}</span>`),
      ),
    );
    contentEl.appendChild(createBar);

    if (!rooms.length) {
      contentEl.appendChild(h('div', { class: 'empty' }, h('b', {}, 'Belum ada room'), t('arena.noRooms')));
      return;
    }
    for (const r of rooms) {
      const isMember = (r.members || []).some((m) => m.user_id === me);
      const isHost = r.host_id === me;
      const [chipCls, chipLabel] = STATUS_CHIP[r.status] || ['cyan', r.status];
      const card = h('div', { class: 'card room-card' },
        h('div', { class: 'room-top' },
          h('div', {},
            h('b', {}, r.name),
            h('div', { class: 'small muted' }, `${r.puzzle_name || r.puzzle_id} · ${r.size_label || ''} · host ${r.host_name} · kode `, h('span', { class: 'mono', style: { color: 'var(--cyan)' } }, r.code)),
          ),
          h('span', { class: `chip ${chipCls}` }, chipLabel),
        ),
        h('div', { class: 'room-members' }, ...(r.members || []).map((m) => h('div', { class: `room-member ${m.finished ? 'finished' : ''}` },
          h('span', { class: 'sigil sm', html: sigil(m.user_id) }),
          h('span', { class: 'rm-name' }, m.name, m.user_id === me ? ' (kamu)' : '', m.simulated ? ' · arsiparis' : '', m.ready && r.status === 'waiting' ? ' ✓' : ''),
          h('div', { class: 'progress' }, h('i', { style: { width: `${m.progress || 0}%` } })),
          h('span', { class: 'rm-time' }, m.finished ? fmtTime(m.time_ms) : `${m.progress || 0}%`),
        ))),
        h('div', { class: 'row wrap', style: { marginTop: '8px' } },
          !isMember && r.status !== 'finished' ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => roomAction(r.id, 'join') }, t('arena.join')) : null,
          isMember && r.status === 'waiting' ? h('button', { class: 'btn btn-sm', onClick: () => roomAction(r.id, 'ready', { ready: !(r.members || []).find((m) => m.user_id === me)?.ready }) }, t('arena.ready')) : null,
          isHost && r.status === 'waiting' ? h('button', { class: 'btn btn-sm btn-soft', onClick: () => roomAction(r.id, 'start') }, `${icon('bolt')}<span>${t('arena.start')}</span>`) : null,
          isMember && r.status === 'racing' ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => app.go(`#/play/${r.puzzle_id}?mode=room&room=${r.id}`) }, `${icon('play')}<span>Balapan!</span>`) : null,
          isMember && r.status === 'finished' ? h('button', { class: 'btn btn-sm', onClick: () => app.go(`#/play/${r.puzzle_id}?mode=room&room=${r.id}`) }, 'Main Lagi') : null,
          isMember ? h('button', { class: 'btn btn-sm btn-ghost', onClick: () => roomAction(r.id, 'leave') }, t('arena.leave')) : null,
        ),
      );
      contentEl.appendChild(card);
    }
  }

  async function roomAction(id, action, body) {
    try {
      if (action === 'leave') await api.post(`/rooms/${id}/leave`);
      else await api.post(`/rooms/${id}/${action}`, body || {});
      sound.click();
      await loadRooms();
    } catch (e) { toast(t('toast.error'), e.message, 'error'); }
  }

  // Live room updates from the universe websocket.
  const offRooms = app.on('rooms', (rooms) => {
    if (tab !== 'rooms' || disposed) return;
    roomsData = { rooms };
    renderRooms();
  });

  renderTabs();
  clear(view);
  view.appendChild(hero);
  view.appendChild(contentEl);
  await loadTab();

  return () => { disposed = true; offRooms(); };
}
