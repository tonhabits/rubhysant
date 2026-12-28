// Dimensional Ladder — five acts, 34 trials, one direction: upward.

import { app } from '../store.js';
import { t, L } from '../i18n.js';
import { h, icon, toast, fmtTime, fmtNum, starsHtml, diffHtml, clear } from '../ui.js';
import { sound } from '../audio.js';

export async function renderLadder(view) {
  const acts = app.catalog?.acts || [];
  const trials = app.catalog?.trials || [];
  const progress = app.user?.progress || {};

  const cleared = trials.filter((tr) => progress[tr.id]);
  const totalStars = cleared.reduce((s, tr) => s + (progress[tr.id]?.stars || 0), 0);
  const nextTrial = trials.find((tr) => !progress[tr.id] && (tr.requires || []).every((r) => progress[r]));

  const hero = h('section', { class: 'card ladder-hero fade-up' },
    h('div', {},
      h('div', { class: 'eyebrow', style: { marginBottom: '8px' } }, 'TANGGA DIMENSI'),
      h('h1', {}, t('ladder.title')),
      h('p', {}, t('ladder.lead')),
      nextTrial ? h('div', { class: 'row wrap', style: { marginTop: '14px' } },
        h('span', { class: 'chip cyan' }, `${t('ladder.next')}: ${L(nextTrial, 'title')}`),
        h('button', { class: 'btn btn-primary btn-sm', onClick: () => { sound.click(); app.go(`#/play/${nextTrial.puzzle_id}?mode=trial&trial=${nextTrial.id}`); } }, `${icon('play')}<span>${t('ladder.enter')}</span>`),
      ) : h('div', { class: 'row', style: { marginTop: '14px' } }, h('span', { class: 'chip green' }, 'Semua ujian telah dituntaskan — semesta menunggu musim berikutnya.')),
    ),
    h('div', { class: 'ladder-progress' },
      h('div', {}, h('b', {}, `${cleared.length}/${trials.length}`), h('small', {}, t('ladder.cleared'))),
      h('div', {}, h('b', { style: { color: 'var(--amber)' } }, String(totalStars)), h('small', {}, t('ladder.stars'))),
      h('div', {}, h('b', {}, String(acts.length)), h('small', {}, 'Akta')),
    ),
  );

  const blocks = [];
  for (const act of acts) {
    const actTrials = trials.filter((tr) => tr.act === act.number).sort((a, b) => a.order - b.order);
    const actCleared = actTrials.filter((tr) => progress[tr.id]).length;
    const head = h('div', { class: 'act-head', style: { '--ac': act.accent } },
      h('div', { class: 'act-num' }, String(act.number)),
      h('div', {},
        h('h3', {}, L(act, 'title')),
        h('p', {}, L(act, 'subtitle')),
      ),
      h('div', { class: 'act-line' }),
      h('span', { class: 'chip', style: { borderColor: act.accent, color: act.accent } }, `${actCleared}/${actTrials.length}`),
    );
    const track = h('div', { class: 'ladder-track' });
    for (const tr of actTrials) {
      const prog = progress[tr.id];
      const unlocked = (tr.requires || []).every((r) => progress[r]);
      const isNext = nextTrial && nextTrial.id === tr.id;
      const openTrial = () => {
        if (!unlocked) { toast(t('ladder.locked'), '', 'info', 2400); sound.error(); return; }
        sound.click();
        app.go(`#/play/${tr.puzzle_id}?mode=trial&trial=${tr.id}`);
      };
      const node = h('div', {
        class: `ladder-node ${prog ? 'cleared' : ''} ${unlocked ? '' : 'locked'}`,
        role: 'button',
        tabindex: '0',
        'aria-label': `${String(tr.order).padStart(2, '0')}: ${L(tr, 'title')}${unlocked ? '' : ' — ' + t('ladder.locked')}`,
        style: { '--ac': act.accent, ...(isNext ? { boxShadow: `0 0 0 1px ${act.accent}, 0 0 34px -12px ${act.accent}` } : {}) },
        onClick: openTrial,
        onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTrial(); } },
      },
        h('div', { class: 'ln-top' },
          h('span', { class: 'ln-order' }, `UJIAN ${String(tr.order).padStart(2, '0')}${isNext ? ' · BERIKUTNYA' : ''}`),
          h('span', { class: 'ln-stars', html: prog ? starsHtml(prog.stars) : unlocked ? '☆☆☆' : icon('lock') }),
        ),
        h('h4', { class: 'ln-name' }, L(tr, 'title')),
        h('div', { class: 'ln-meta' },
          h('span', { class: 'chip cyan' }, `${tr.dim}D`),
          h('span', { class: 'chip' }, tr.size_label || ''),
          h('span', { class: 'chip', html: diffHtml(tr.difficulty, act.accent) }),
        ),
        h('div', { class: 'ln-foot' },
          h('span', {}, `${tr.par_moves} ${t('common.moves')} · ${fmtTime(tr.par_time_ms)}`),
          h('b', {}, `+${tr.reward_xp} XP`),
        ),
        prog ? h('div', { class: 'small muted', style: { marginTop: '7px' } }, `Terbaik: ${fmtTime(prog.best_time_ms)} · ${prog.best_moves} ${t('common.moves')}`) : null,
      );
      track.appendChild(node);
    }
    blocks.push(h('section', { class: 'act-block' }, head, track));
  }

  clear(view);
  view.appendChild(hero);
  view.appendChild(h('div', { class: 'stagger' }, ...blocks));
  return () => {};
}
