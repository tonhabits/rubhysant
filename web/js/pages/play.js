// Play Lab — the N-dimensional twisty puzzle workbench.
// Mirrors the Rust engine in the browser (accelerated by the WASM core when
// available) for instant feedback while the universe server stays the
// authority: every completed run is replayed and verified server-side.

import { api } from '../api.js';
import { app, puzzleById, trialForPuzzle, ownedItems } from '../store.js';
import { t, L, getLang, rankText, hintGainText } from '../i18n.js';
import { pickLiveops } from '../liveops.js';
import { h, icon, toast, openModal, fmtTime, fmtNum, clear, copyText, esc, starsHtml, orderRoomMembers, wireTablist } from '../ui.js';
import { sound } from '../audio.js';
import { NdimRenderer } from '../renderer.js';
import { axisLetter } from '../engine.js';
import { expandConsoleTokens, consoleBoardTag } from '../notation.js';
import { settings, onSettings } from '../settings.js';
import { openSettingsModal, openShortcutsModal, openNdimGuideModal } from '../settings-ui.js';
import { openFeedbackModal } from './feedback.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MODE_LABEL = {
  free: 'play.free', trial: 'play.trial', daily: 'play.daily', event: 'play.event',
  expedition: 'play.expedition', room: 'play.room', replay: 'play.replay',
};

const FACE_MAP = { R: [0, 1], L: [0, 0], U: [1, 1], D: [1, 0], F: [2, 1], B: [2, 0], A: [3, 1], K: [3, 0] };
const SIMPLE_GROUPS = new Set(['R', 'L', 'U', 'D', 'F', 'B', 'A', 'K', 'Blok']);
const TOUR_KEY = 'rubhysant_play_tour_v1';
const FIRST_RUN_KEY = 'rubhysant_first_run_v1';

export async function renderPlay(view, param, query) {
  const replayId = query.replay || null;
  const mode = replayId ? 'replay' : (query.mode || 'free');
  let puzzleId = param || localStorage.getItem('rubhysant_last_puzzle') || 'cube-3';

  let data;
  let session = null;
  let scramble = [];
  let solution = [];
  let run = null;
  let body = null;

  try {
    if (replayId) {
      data = await api.get('/runs/' + encodeURIComponent(replayId) + '/replay');
      run = data.run;
      scramble = data.scramble || [];
      solution = data.solution || [];
      puzzleId = data.puzzle.id;
    } else {
      body = { puzzle_id: puzzleId, mode };
      if (mode === 'trial') body.trial_id = query.trial || trialForPuzzle(puzzleId)?.id;
      if (mode === 'event') { body.event_id = query.event; body.challenge_id = query.challenge; }
      if (mode === 'expedition') body.expedition_id = query.expedition;
      if (mode === 'room') body.room_id = query.room;
      data = await api.post('/sessions', body);
      session = data.session;
      scramble = session.scramble || [];
      puzzleId = data.puzzle.id;
    }
  } catch (e) {
    renderError(view, e, mode);
    return () => {};
  }

  const puzzle = data.puzzle;
  const palette = data.palette || [];
  const generators = data.generators || [];
  const trial = data.trial || null;
  const event = data.event || null;
  const expedition = data.expedition || null;
  let room = data.room || null;
  if (mode === 'room' && room) {
    try {
      const rr = await api.get('/rooms');
      const cur = (rr.rooms || []).find((x) => x.id === room.id);
      if (cur) room = cur;
    } catch { /* keep session snapshot */ }
  }
  localStorage.setItem('rubhysant_last_puzzle', puzzle.id);

  // ── DOM skeleton ──────────────────────────────────────────────────────
  const pickList = h('div', { class: 'puzzle-pick' });
  const infoBox = h('div', { class: 'play-info' });
  const prizeBox = h('div', { class: 'play-prize', 'data-prize': 'hint' });
  const scheduleBox = h('div', { class: 'play-schedule', 'data-liveops': 'schedule' });
  const scrambleText = h('code', { class: 'scramble-tokens' }, '');
  const firstRunBox = h('div', { class: 'first-run hidden', 'data-first-run': '1' });
  const scrambleSection = h('div', { class: 'scramble-section hidden', 'data-scramble': 'sequence' },
    h('div', { class: 'divider' }),
    h('div', { class: 'row', style: { justifyContent: 'space-between', gap: '6px', alignItems: 'center' } },
      h('h4', {}, t('play.scrambleSequence')),
      h('button', {
        class: 'btn btn-sm btn-ghost', title: t('play.copyScramble'), 'aria-label': t('play.copyScramble'),
        onClick: async () => {
          const seq = scrambleTokens().join(' ');
          if (!seq) return;
          const ok = await copyText(seq);
          toast(ok ? t('play.copyScramble') : t('play.copyFailed'), ok ? t('play.scrambleCopied') : t('play.manualCopy', { code: seq }), ok ? 'success' : 'error');
        },
      }, t('play.copyScramble')),
    ),
    scrambleText,
  );
  const leftPanel = h('aside', { class: 'play-panel card' },
    h('h4', {}, t('play.puzzles')),
    firstRunBox,
    pickList,
    h('div', { class: 'divider' }),
    infoBox,
    prizeBox,
    scrambleSection,
    h('div', { class: 'divider' }),
    h('h4', {}, t('play.schedule')),
    scheduleBox,
  );

  const canvas = h('canvas', { role: 'application', 'aria-label': t('play.canvasAria', { name: L(puzzle, 'name') }) });
  const modeChip = h('span', { class: 'chip cyan' }, t(MODE_LABEL[mode] || 'play.free'));
  const puzzleChip = h('span', { class: 'chip' }, puzzle.dim + 'D · ' + puzzle.size_label);
  // The time a player arrives to beat. `renderBestTarget` fills it from
  // `stats.best`; it stays out of the way until the board has a record.
  const bestChip = h('span', { class: 'chip', 'data-pb': 'target', style: { display: 'none' } });
  // A learner told to "finish one cell at a time" needs to know which cell: the
  // chip names the first unfinished face and the turn that works it.
  const hintChip = h('span', { class: 'chip', 'data-hint': 'face', style: { display: 'none' } });
  // A hinted turn, pair or plan is one to three tokens, and on a 4D+ board each
  // token carries a plane (`D(XZ)`), so a learner who cannot yet type one has no
  // way to take the step the board just verified. The button plays exactly what
  // the chip names, through the same `doToken` path as the console.
  const hintGoBtn = h('button', { class: 'btn btn-sm btn-ghost', 'data-hint-go': '1', style: { display: 'none' }, onClick: () => playHint() });
  const inspectCallEl = h('span', { class: 'chip amber', 'data-inspection-callout': '1', style: { display: 'none' } });
  const timerEl = h('b', {}, '0.00s');
  const movesEl = h('b', {}, '0');
  const tpsEl = h('b', {}, '0.00');
  const fpsEl = h('b', {}, '60');
  const solvedBox = h('div', { class: 'hud-box' }, h('b', {}, '—'), h('small', {}, 'status'));
  const statusBox = solvedBox;
  const hudTop = h('div', { class: 'play-hud-top' },
    h('div', { class: 'hud-cluster' }, modeChip, puzzleChip, bestChip, hintChip, hintGoBtn, trial ? h('span', { class: 'chip amber' }, '★ ' + trial.par_moves + ' / ' + fmtTime(trial.par_time_ms)) : null),
    h('div', { class: 'hud-cluster' },
      h('div', { class: 'hud-box', role: 'timer', 'aria-label': t('play.timer'), 'data-timer': 'solve' }, timerEl, h('small', {}, t('play.timer'))),
      h('div', { class: 'hud-box' }, movesEl, h('small', {}, t('play.movecount'))),
      h('div', { class: 'hud-box', 'data-tps': '1', 'aria-label': t('play.tps') }, tpsEl, h('small', {}, t('play.tps'))),
      statusBox,
      inspectCallEl,
    ),
  );

  const consoleInput = h('input', { type: 'text', placeholder: puzzle.dim >= 4 ? t('play.consoleND') : t('play.console'), 'aria-label': t('play.consoleAria'), autocomplete: 'off', spellcheck: 'false' });
  const consoleBox = h('div', { class: 'move-console' }, h('span', {}, '›'), consoleInput);
  const consoleHistory = [];
  let consoleCursor = 0;
  let consoleDraft = '';
  const actionsBox = h('div', { class: 'play-actions' });
  const hudBottom = h('div', { class: 'play-hud-bottom' }, consoleBox, actionsBox);
  const burst = h('div', { class: 'solved-burst hidden' },
    h('div', { class: 'sb-card' }, h('h3', {}, t('play.solved')), h('p', {}, '')));
  const srStatus = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const turnHint = h('div', { class: 'turn-hint', 'data-turn-hint': '1', 'aria-hidden': 'true', style: { display: 'none' } },
    h('span', { class: 'turn-hint-ring' }),
    h('span', { class: 'turn-hint-arrow' }, '➜'),
    h('span', { class: 'turn-hint-face' }, ''));
  const stage = h('section', { class: 'play-stage' }, canvas, turnHint, hudTop, hudBottom, burst, srStatus);

  const tourTitleEl = h('h3', { id: 'play-tour-title', 'data-tour-title': '1' }, '');
  const tourBodyEl = h('p', { 'data-tour-body': '1' }, '');
  const tourStepEl = h('span', { class: 'small muted mono', 'data-tour-step': '1' }, '');
  const tourNextBtn = h('button', { class: 'btn btn-sm btn-primary', 'data-tour-next': '1', onClick: () => nextTour() }, t('tour.next'));
  const tourSkipBtn = h('button', { class: 'btn btn-sm btn-ghost', 'data-tour-skip': '1', onClick: () => closeTour(true) }, t('tour.skip'));
  const tourCard = h('div', { class: 'play-tour hidden', 'data-play-tour': '1', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'play-tour-title' },
    h('div', { class: 'play-tour-card' },
      h('div', { class: 'eyebrow', 'data-tour-kicker': '1' }, t('tour.kicker')),
      tourTitleEl,
      tourBodyEl,
      h('div', { class: 'play-tour-foot' }, tourStepEl, h('div', { class: 'row', style: { gap: '6px' } }, tourSkipBtn, tourNextBtn))));

  let firstRun = readFirstRun();
  function readFirstRun() {
    try {
      const raw = JSON.parse(localStorage.getItem(FIRST_RUN_KEY) || '{}');
      return { pick: !!raw.pick, scramble: !!raw.scramble, turn: !!raw.turn, solve: !!raw.solve, hidden: !!raw.hidden };
    } catch {
      return { pick: false, scramble: false, turn: false, solve: false, hidden: false };
    }
  }
  function saveFirstRun() {
    try { localStorage.setItem(FIRST_RUN_KEY, JSON.stringify(firstRun)); } catch { /* ignore */ }
  }
  function firstRunSteps() {
    return [
      { id: 'pick', label: t('firstrun.pick'), hint: t('firstrun.pickHint') },
      { id: 'scramble', label: t('firstrun.scramble'), hint: t('firstrun.scrambleHint') },
      { id: 'turn', label: t('firstrun.turn'), hint: t('firstrun.turnHint') },
      { id: 'solve', label: t('firstrun.solve'), hint: t('firstrun.solveHint') },
    ];
  }
  function renderFirstRun() {
    clear(firstRunBox);
    const show = mode === 'free' && !firstRun.hidden;
    firstRunBox.classList.toggle('hidden', !show);
    if (!show) return;
    const steps = firstRunSteps();
    const done = steps.filter((step) => firstRun[step.id]).length;
    firstRunBox.appendChild(h('div', { class: 'row', style: { justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
      h('h4', { style: { margin: '0' } }, t('firstrun.title')),
      h('span', { class: 'chip cyan mono', 'data-first-run-progress': '1', 'aria-live': 'polite' }, t('firstrun.progress', { done: String(done), total: String(steps.length) }))));
    firstRunBox.appendChild(h('p', { class: 'small muted', style: { margin: '4px 0 8px' } }, t('firstrun.intro')));
    const list = h('ol', { class: 'first-run-steps' });
    steps.forEach((step, i) => {
      const ok = !!firstRun[step.id];
      list.appendChild(h('li', {
        class: ok ? 'done' : '',
        'data-first-run-step': step.id,
        'data-done': ok ? '1' : '0',
        'aria-label': t('firstrun.stepAria', { i: String(i + 1), label: step.label, status: ok ? t('firstrun.doneAria') : t('firstrun.todoAria') }),
      },
        h('span', { class: 'first-run-mark', 'aria-hidden': 'true' }, ok ? '✓' : '○'),
        h('span', {}, h('b', {}, step.label), h('small', {}, step.hint))));
    });
    firstRunBox.appendChild(list);
    if (done === steps.length) firstRunBox.appendChild(h('p', { class: 'small', style: { color: 'var(--green)', margin: '6px 0' }, 'data-first-run-complete': '1' }, t('firstrun.allDone')));
    const row = h('div', { class: 'row', style: { gap: '6px', marginTop: '6px' } });
    if (!firstRun.pick) row.appendChild(h('button', {
      class: 'btn btn-sm btn-primary', 'data-first-run-action': 'pick',
      onClick: () => { sound.click(); markFirstRun('pick'); if (puzzle.id !== 'cube-2') app.go('#/play/cube-2'); },
    }, t('firstrun.try2x2')));
    row.appendChild(h('button', {
      class: 'btn btn-sm btn-ghost', 'data-first-run-hide': '1',
      onClick: () => { firstRun.hidden = true; saveFirstRun(); renderFirstRun(); announce(t('firstrun.hidden')); },
    }, t('firstrun.hide')));
    firstRunBox.appendChild(row);
  }
  function markFirstRun(step) {
    if (mode !== 'free' || firstRun.hidden || firstRun[step]) return;
    firstRun[step] = true;
    saveFirstRun();
    renderFirstRun();
  }

  // The group strip picks which move grid is open, so it is a tablist over one
  // panel: the buttons used to show the open group only through `.active`.
  const moveGroupsEl = wireTablist(h('div', { class: 'move-groups', role: 'tablist', 'aria-label': t('play.groupAria') }));
  const moveModeEl = h('div', { class: 'move-mode-row' });
  const moveGridEl = h('div', { class: 'move-grid', role: 'tabpanel', id: 'play-move-grid', tabindex: '0' });
  const lensListEl = h('div', { class: 'lens-list' });
  const telemetryEl = h('div', { class: 'telemetry' });
  const coachBox = h('div', { class: 'coach-box hidden' });
  const historyEl = h('div', { class: 'history' });
  let historyExpanded = false;
  const skinRowEl = h('div', { class: 'skin-row', role: 'group', 'aria-label': t('play.paletteAria') });
  const autoBtn = h('button', { class: 'btn btn-sm btn-ghost', onClick: () => toggleAuto() }, t('play.auto'));
  const historyCopyBtn = h('button', {
    class: 'btn btn-sm btn-ghost', title: t('play.historyCopy'), 'aria-label': t('play.historyCopy'),
    onClick: async () => {
      const seq = history.map(playerLabelOf).filter(Boolean).join(' ');
      if (!seq) return;
      const ok = await copyText(seq);
      toast(ok ? t('play.historyCopy') : t('play.copyFailed'), ok ? t('play.historyCopied') : t('play.manualCopy', { code: seq }), ok ? 'success' : 'error');
    },
  }, t('play.historyCopy'));
  historyCopyBtn.disabled = true;
  const historyMoreBtn = h('button', {
    class: 'btn btn-sm btn-ghost hidden', 'data-history-more': '1',
    onClick: () => {
      historyExpanded = !historyExpanded;
      updateHistory();
      historyEl.scrollTop = historyExpanded ? 0 : historyEl.scrollHeight;
      sound.click();
    },
  }, t('play.historyAll', { n: '0' }));
  // ── my algorithms ─────────────────────────────────────────────────────
  // A 4D+ solve is the same handful of sequences played over and over, and the
  // leader in this space (Magic Cube 4D) is the one with macros while the
  // modern one (Hyperspeedcube) has none - a learner here had to retype the
  // algorithm they just invented, from memory, every time. The library keeps
  // the player's own sequences per board, on this device, and plays one back
  // through the same `doMacro` path as the palette: an ordinary move, streamed
  // and paced like any other, nothing marked.
  const ALG_KEY = 'rubhysant_algs_v1';
  const ALG_MAX = 12;
  let lastConsoleTokens = [];
  function readAlgs() {
    try {
      const all = JSON.parse(localStorage.getItem(ALG_KEY) || '{}');
      const mine = all && typeof all === 'object' ? all[puzzleId] : null;
      return Array.isArray(mine) ? mine.filter((a) => a && Array.isArray(a.tokens) && a.tokens.length) : [];
    } catch { return []; }
  }
  function writeAlgs(list) {
    try {
      const all = JSON.parse(localStorage.getItem(ALG_KEY) || '{}');
      const next = all && typeof all === 'object' ? all : {};
      next[puzzleId] = list;
      localStorage.setItem(ALG_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
  }
  const algListEl = h('div', { class: 'alg-list', 'data-algs': '1' });
  const algNameInput = h('input', { type: 'text', class: 'alg-name', placeholder: t('play.algName'), 'aria-label': t('play.algName'), autocomplete: 'off', spellcheck: 'false', maxlength: '28' });
  const algSaveBtn = h('button', { class: 'btn btn-sm btn-ghost', 'data-alg-save': '1', title: t('play.algSave'), 'aria-label': t('play.algSave'), onClick: () => saveAlg() }, t('play.algSave'));
  const algRow = h('div', { class: 'alg-row' }, algNameInput, algSaveBtn);
  const algLabelOf = (a) => a.name || (a.tokens.length + '×');
  // A saved algorithm only lives on this device, in this browser, for this
  // board - so the one thing a player needs is a way to carry it out: the
  // sequence in the same friendly notation the console takes, so pasting it
  // back into the console (or a friend's console) replays it move for move.
  const algSeqOf = (a) => a.tokens.map((tok) => playerLabelOf(tok)).filter(Boolean).join(' ');
  // A saved sequence only lives on this device for this board, so the copy that
  // leaves the library has to carry the board with it: `R(YZ) U(XZ)'` is a
  // tesseract line and nothing in the text says so, so a friend who pasted it
  // into a 3x3 got a broken move list. The tag rides as a console comment.
  const algShareText = (a) => algSeqOf(a) + '  # ' + puzzleId;
  async function copyAlg(a) {
    const seq = algSeqOf(a);
    if (!seq) return;
    const ok = await copyText(algShareText(a));
    toast(ok ? t('play.algCopied', { name: algLabelOf(a) }) : t('play.copyFailed'), ok ? t('play.algCopiedSay') : t('play.manualCopy', { code: seq }), ok ? 'success' : 'error');
    if (ok) announce(t('play.algCopiedSay'));
  }
  function renderAlgs() {
    clear(algListEl);
    const list = readAlgs();
    if (!list.length) { algListEl.appendChild(h('span', { class: 'muted small', 'data-alg-none': '1' }, t('play.algNone'))); return; }
    list.forEach((a, i) => {
      algListEl.appendChild(h('div', { class: 'alg-item' },
        h('button', { class: 'alg-apply', 'data-alg': String(i), title: algSeqOf(a), 'aria-label': t('play.algPlaySay', { name: algLabelOf(a), n: a.tokens.length }), onClick: () => applyAlg(a) }, algLabelOf(a)),
        h('button', { class: 'alg-copy', 'data-alg-copy': String(i), title: t('play.algCopy'), 'aria-label': t('play.algCopy') + ' ' + algLabelOf(a), onClick: () => copyAlg(a) }, '⧉'),
        h('button', { class: 'alg-drop', 'data-alg-drop': String(i), title: t('play.algDrop'), 'aria-label': t('play.algDrop') + ' ' + algLabelOf(a), onClick: () => dropAlg(i) }, '✕'),
      ));
    });
  }
  // A player who types or edits a line in the console and then presses **Simpan
  // algoritma** means the line they can see, not the one that last ran: the
  // button used to read only the tokens of the last executed entry, so an edited
  // line saved the old sequence, and a freshly typed one saved nothing at all
  // until Enter had played it. The live field is parsed with the same
  // normalisation the Enter path uses; an empty or half-typed field leaves the
  // played tokens as the answer.
  function boardTagError(raw) {
    const tag = consoleBoardTag(raw);
    if (!tag || tag === puzzleId) return null;
    const from = puzzleById(tag);
    return { board: from ? L(from, 'name') : tag };
  }
  function consoleTokensNow() {
    const raw = consoleInput.value.trim();
    if (!raw) return lastConsoleTokens;
    if (boardTagError(raw)) return [];
    try {
      const out = [];
      for (const tok of expandConsoleTokens(raw)) {
        if (/^[xyzXYZ]('|2)?$/.test(tok) && engine.family === 'hypercube') continue;
        out.push(expandFaceToken(normalizeConsoleToken(tok)));
      }
      return out.length ? out : lastConsoleTokens;
    } catch { return lastConsoleTokens; }
  }
  function saveAlg() {
    // The console line in front of the player comes first; with no console entry
    // to take, the moves on the board are what there is.
    const rawLine = consoleInput.value.trim();
    const wrongTag = rawLine ? boardTagError(rawLine) : null;
    if (wrongTag) {
      toast(t('play.algWrongBoard', wrongTag), t('play.algWrongBoardSay', wrongTag), 'warn');
      sound.error();
      return;
    }
    const source = consoleTokensNow().slice();
    if (!source.length) {
      toast(t('play.algEmpty'), t('play.algEmptySay'), 'warn');
      sound.error();
      return;
    }
    const name = (algNameInput.value || '').trim().slice(0, 28) || (source.length + '×');
    const list = readAlgs().filter((a) => a.name !== name);
    list.unshift({ name, tokens: source });
    writeAlgs(list.slice(0, ALG_MAX));
    algNameInput.value = '';
    lastConsoleTokens = [];
    renderAlgs();
    toast(t('play.algSaved', { name }), t('play.algSavedSay', { n: source.length }), 'success');
    announce(t('play.algSavedSay', { n: source.length }));
    sound.click();
  }
  function dropAlg(i) {
    const list = readAlgs();
    const gone = list[i];
    if (!gone) return;
    list.splice(i, 1);
    writeAlgs(list);
    renderAlgs();
    announce(t('play.algDropSay', { name: algLabelOf(gone) }));
    sound.click();
  }
  function applyAlg(a) {
    if (mode === 'replay' || finished || disposed || !a.tokens.length) return;
    lastConsoleTokens = [];
    doMacro(a.tokens);
  }
  // ── notation key ──────────────────────────────────────────────────────
  // Saving and copying an algorithm (A11/A13) only helps a learner who can also
  // *write* one, and the console takes a notation the page never spelled out
  // next to it: `R(YZ) U(XW)'`, `(R U)*6`, `2R(YZ)`, `M`. The card reads the board
  // it sits on - its faces and the planes that exist in this dimension - so the
  // key cannot describe a different puzzle than the one in front of the player.
  function notationHelp() {
    const body = [];
    if (engine.family === 'mosaic') {
      body.push(h('p', { class: 'small muted', 'data-notation-faces': '1' }, t('play.notationMosaic')));
    } else {
      const faces = [];
      for (let a = 0; a < engine.dim; a++) for (const side of [0, 1]) faces.push(engine.faceLabel(a, side));
      body.push(h('p', { class: 'small muted', 'data-notation-faces': '1' }, t('play.notationFaces', { list: faces.join(' ') })));
      if (engine.family === 'hypercube' && engine.dim >= 4) {
        const planes = [];
        for (let b = 0; b < engine.dim; b++) for (let c = b + 1; c < engine.dim; c++) planes.push(axisLetter(b) + axisLetter(c));
        const ex = engine.defaultPlaneForFace(0);
        const exLabel = engine.faceLabel(0, 1) + '(' + axisLetter(ex[0]) + axisLetter(ex[1]) + ')';
        body.push(h('p', { class: 'small muted', 'data-notation-planes': '1' }, t('play.notationPlanes', { list: planes.join(' '), ex: exLabel })));
      }
      body.push(h('p', { class: 'small muted', 'data-notation-mods': '1' }, t('play.notationMods')));
      body.push(h('p', { class: 'small muted', 'data-notation-repeat': '1' }, t('play.notationRepeat')));
    }
    // The card told a learner how the console is spelled, so the next thing
    // they want is to watch one of those lines move the board. Each chip writes
    // its notation into the console and plays it through the same macro path as
    // a saved algorithm, so the key is something a finger can press instead of
    // a paragraph to transcribe by hand.
    const tryRow = (samples) => h('div', { class: 'notation-try', 'data-notation-try': '1' },
      h('span', { class: 'small muted', 'data-notation-try-label': '1' }, t('play.notationTry')),
      ...samples.map((s) => h('button', {
        type: 'button',
        class: 'btn btn-sm btn-soft notation-chip',
        'data-notation-sample': s.seq,
        title: t('play.notationTryAria', { seq: s.seq }),
        'aria-label': t('play.notationTryAria', { seq: s.seq }),
        onClick: () => tryNotation(s),
      }, s.seq)));
    if (engine.family === 'mosaic') {
      // A mosaic board spells its moves as tile blocks (`B(0,0)+`), so its
      // samples are tile blocks: the same pressable key the 3D and 4D boards
      // get, built from the board's own size so the block always exists on it.
      const tiles = [{ seq: 'B(0,0)+', tokens: ['B(0,0)+'] }, { seq: 'B(0,0)-', tokens: ['B(0,0)-'] }];
      if (engine.mosaicSize >= 3) tiles.push({ seq: 'B(1,1)+', tokens: ['B(1,1)+'] });
      body.push(tryRow(tiles));
    } else {
      const faceTok = expandFaceToken(engine.faceLabel(0, 1));
      const otherTok = expandFaceToken(engine.faceLabel(1, 1));
      const samples = [
        { seq: faceTok, tokens: [faceTok] },
        { seq: faceTok + "'", tokens: [faceTok + "'"] },
        { seq: faceTok + '2', tokens: [faceTok + '2'] },
        { seq: '(' + faceTok + ' ' + otherTok + ')*2', tokens: [faceTok, otherTok, faceTok, otherTok] },
      ];
      body.push(tryRow(samples));
    }
    return h('details', { class: 'notation-help', 'data-notation-help': '1' },
      h('summary', {}, t('play.notationHelp')),
      ...body,
    );
  }
  // A sample from the key plays exactly what the console would play: the line is
  // left in the input so it can be edited or run again.
  function tryNotation(s) {
    if (mode === 'replay' || finished || disposed || !s.tokens.length) return;
    consoleInput.value = s.seq;
    lastConsoleTokens = [];
    doMacro(s.tokens);
  }
  const lensResetBtn = h('button', { class: 'btn btn-sm btn-ghost hidden', title: t('play.lensReset'), 'aria-label': t('play.lensReset'), onClick: () => resetLens() }, t('play.lensReset'));
  const cameraResetBtn = h('button', { class: 'btn btn-sm btn-ghost', title: t('play.cameraReset'), 'aria-label': t('play.cameraReset'), onClick: () => resetCamera() }, t('play.cameraReset'));

  // The notation card reads the board (its faces and planes), and the board's
  // engine only exists once the renderer is up - so the panel holds a slot and
  // the card goes in after `renderer.engine`.
  const notationSlot = h('div', { 'data-notation-slot': '1' });
  const rightPanel = h('aside', { class: 'play-panel card' },
    h('h4', {}, t('play.moves')),
    moveModeEl,
    moveGroupsEl,
    moveGridEl,
    h('div', { class: 'divider' }),
    h('div', { class: 'row', style: { justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' } }, h('h4', {}, t('play.lens')), h('div', { class: 'row', style: { gap: '6px' } }, lensResetBtn, cameraResetBtn, autoBtn)),
    lensListEl,
    h('div', { class: 'divider' }),
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h4', {}, t('play.telemetry')), h('button', { class: 'btn btn-sm btn-soft', title: t('play.readBoard'), 'aria-label': t('play.readBoard'), onClick: () => announce(boardSummary()) }, t('play.readBoard'))),
    telemetryEl,
    coachBox,
    h('div', { class: 'divider' }),
    h('div', { class: 'row', style: { justifyContent: 'space-between', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } }, h('h4', {}, t('play.history')), h('div', { class: 'row', style: { gap: '6px' } }, historyMoreBtn, historyCopyBtn)),
    historyEl,
    h('div', { class: 'divider' }),
    h('h4', {}, t('play.algs')),
    algRow,
    algListEl,
    notationSlot,
    h('div', { class: 'divider' }),
    h('h4', {}, t('play.skin')),
    skinRowEl,
  );

  const layout = h('div', { class: 'play-layout fade-up' }, leftPanel, stage, rightPanel);
  clear(view);
  view.appendChild(layout);
  view.appendChild(tourCard);

  renderScramble();
  renderAlgs();

  // ── Renderer ──────────────────────────────────────────────────────────
  const lensInputs = new Map();
  let activeLensKey = null;
  let renderer;
  function renderTurnHint(info) {
    if (!info || disposed) {
      turnHint.style.display = 'none';
      turnHint.dataset.active = '0';
      canvas.dataset.turnFace = 'none';
      return;
    }
    turnHint.style.display = '';
    turnHint.dataset.active = '1';
    turnHint.dataset.face = info.face || '';
    turnHint.dataset.layer = info.layer || '';
    turnHint.dataset.dragging = info.dragging ? '1' : '0';
    turnHint.dataset.angle = String(info.angle || 0);
    turnHint.dataset.angleDeg = String(info.angleDeg || 0);
    canvas.dataset.turnFace = info.face || 'none';
    turnHint.style.left = info.x.toFixed(1) + 'px';
    turnHint.style.top = info.y.toFixed(1) + 'px';
    const arrow = turnHint.querySelector('.turn-hint-arrow');
    const label = turnHint.querySelector('.turn-hint-face');
    const deg = info.angleDeg + (info.dragging && info.angle < 0 ? 180 : 0);
    arrow.style.transform = 'rotate(' + deg.toFixed(1) + 'deg)';
    label.textContent = info.face || '';
    turnHint.classList.toggle('dragging', !!info.dragging);
    turnHint.classList.toggle('neg', !!(info.dragging && info.angle < 0));
  }
  try {
    renderer = new NdimRenderer(canvas, {
      autoRotate: app.prefs.autoRotate !== false && !settings.visuals.reducedMotion,
      onLens: (lens) => syncLens(lens),
      onFrame: (f) => { fpsEl.textContent = String(f.fps); },
      onHover: (info) => renderTurnHint(info),
      onFaceTurn: (mv, opts) => doMove(mv, opts),
    });
  } catch (e) {
    stage.appendChild(h('div', { class: 'empty', style: { position: 'absolute', inset: '20px', zIndex: '5' } },
      h('b', {}, t('play.webglUnavailable')), t('play.webglHint')));
    return () => {};
  }
  if (!renderer.ok) {
    stage.appendChild(h('div', { class: 'empty', style: { position: 'absolute', inset: '20px', zIndex: '5' } },
      h('b', {}, t('play.webglUnavailable')), t('play.webglHint')));
    return () => {};
  }
  renderer.applySettings(settings);
  renderer.setPuzzle(puzzle, palette, app.activeSkinColors || null);
  const engine = renderer.engine;
  notationSlot.appendChild(notationHelp());
  const offSettings = onSettings(() => { renderer.applySettings(settings); });

  // ── State ─────────────────────────────────────────────────────────────
  let state = engine.solvedState();
  let history = [];
  let redoStack = [];
  let startedAt = null;
  let timerId = null;
  let finalMs = 0;
  // The time the run was actually stored with. The page's own stopwatch and the
  // server's clamp differ by a few dozen milliseconds, and the result card already
  // shows the server's number - so everything the player carries away from the
  // solve (the card, the spoken result, the shared summary) has to be that one.
  let resultMs = 0;
  let inspectionActive = false;
  let inspectionEndsAt = 0;
  let inspectionPenaltyMs = 0;
  let inspectionCall = 0;
  let inspectionTimer = null;
  let inspectBtn = null;
  let inspectCancelBtn = null;
  let tourBtn = null;
  let tourOpen = false;
  let tourIndex = 0;
  let tourTarget = null;
  let tourTimer = null;
  let finished = false;
  let assisted = false;
  let sessionDone = false;
  let roomTimer = null;
  let scheduleTimer = null;
  let scheduleBase = null;
  let disposed = false;
  let latestRoom = room;
  let lastRound = room?.round || 0;
  let sessionSeq = 0;
  let boundRaceKey = null;
  let bindingRace = false;
  const ROOM_RANK = { waiting: 0, racing: 1, finished: 2 };
  let lastWaitToastAt = 0;
  let coach = null;
  let coachBusy = false;

  function tourSteps() {
    const nd = puzzle.dim >= 4;
    return [
      { id: 'board', title: t('tour.s1.title'), body: nd ? t('tour.s1.bodyND') : t('tour.s1.body3D'), target: () => stage },
      { id: 'camera', title: t('tour.s2.title'), body: nd ? t('tour.s2.bodyND') : t('tour.s2.body3D'), target: () => (nd ? rightPanel : canvas) },
      { id: 'console', title: t('tour.s3.title'), body: t('tour.s3.body'), target: () => consoleBox },
      { id: 'timer', title: t('tour.s4.title'), body: t('tour.s4.body'), target: () => inspectBtn || hudTop },
    ];
  }
  function clearTourFocus() {
    if (tourTarget) { tourTarget.classList.remove('tour-focus'); tourTarget = null; }
  }
  function placeTourCard(target) {
    if (!tourOpen || !tourCard || tourCard.classList.contains('hidden')) return;
    const cardRect = tourCard.getBoundingClientRect();
    const cw = cardRect.width || 340, ch = cardRect.height || 180;
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = (vw - cw) / 2, top = (vh - ch) / 2;
    if (target && target.getBoundingClientRect) {
      const r = target.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const gap = 14;
        if (r.right + gap + cw <= vw - 12) { left = r.right + gap; top = r.top; }
        else if (r.left - gap - cw >= 12) { left = r.left - gap - cw; top = r.top; }
        else if (r.bottom + gap + ch <= vh - 12) { left = r.left; top = r.bottom + gap; }
        else { left = r.left; top = Math.max(12, r.top - ch - gap); }
      }
    }
    left = Math.max(12, Math.min(vw - cw - 12, left));
    top = Math.max(12, Math.min(vh - ch - 12, top));
    tourCard.style.left = Math.round(left) + 'px';
    tourCard.style.top = Math.round(top) + 'px';
  }
  function renderTour() {
    const steps = tourSteps();
    if (!steps.length) return;
    tourIndex = Math.max(0, Math.min(steps.length - 1, tourIndex));
    const step = steps[tourIndex];
    clearTourFocus();
    const target = step.target ? step.target() : null;
    if (target && target !== tourCard) { target.classList.add('tour-focus'); tourTarget = target; }
    tourTitleEl.textContent = step.title;
    tourBodyEl.textContent = step.body;
    tourStepEl.textContent = t('tour.step', { i: String(tourIndex + 1), n: String(steps.length) });
    tourNextBtn.textContent = tourIndex === steps.length - 1 ? t('tour.done') : t('tour.next');
    tourCard.classList.remove('hidden');
    tourCard.dataset.step = String(tourIndex + 1);
    tourCard.dataset.target = step.id || '';
    requestAnimationFrame(() => { if (!disposed && tourOpen) placeTourCard(target); });
    announce(t('tour.say', { i: String(tourIndex + 1), n: String(steps.length), title: step.title }));
    setTimeout(() => { if (tourOpen && !disposed && tourNextBtn) tourNextBtn.focus({ preventScroll: true }); }, 0);
  }
  function startTour(index = 0) {
    if (disposed) return;
    tourOpen = true;
    tourIndex = index;
    renderTour();
    sound.click();
  }
  function nextTour() {
    if (!tourOpen) return;
    const steps = tourSteps();
    if (tourIndex >= steps.length - 1) { closeTour(true); return; }
    tourIndex += 1;
    sound.click();
    renderTour();
  }
  function closeTour(done = false) {
    if (!tourOpen) return;
    tourOpen = false;
    clearTourFocus();
    tourCard.classList.add('hidden');
    if (done) { try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* ignore */ } }
    if (!disposed) announce(t('tour.closed'));
  }
  function updateRoom(r) {
    if (!r) return;
    if (latestRoom && r.id === latestRoom.id) {
      const nextRound = r.round || 0;
      const curRound = latestRoom.round || 0;
      if (nextRound < curRound) return;
      if (nextRound === curRound && (ROOM_RANK[r.status] ?? 0) < (ROOM_RANK[latestRoom.status] ?? 0)) return;
    }
    latestRoom = r;
  }
  function roomRaceKey(r) {
    return r ? `${r.round || 0}:${r.started_at || 0}` : '';
  }
  function sessionRaceKey(s) {
    if (!s || s.room_round == null || s.room_started_at == null) return '';
    return `${s.room_round}:${s.room_started_at}`;
  }
  function raceSessionBound() {
    if (mode !== 'room') return true;
    if (!latestRoom || latestRoom.status !== 'racing') return false;
    const key = roomRaceKey(latestRoom);
    return !!session && sessionRaceKey(session) === key && boundRaceKey === key;
  }
  // The Profile records card can open a board to beat a record, and the result
  // card names a record once it falls, but the board itself never said what
  // time was being chased: a player arrived from "Kalahkan" with no target in
  // front of them. The HUD now carries the stored personal best for this board
  // (the one in `stats.best`, the same number the Profile row and the result
  // card read) and refreshes the moment a run improves it.
  function renderBestTarget() {
    const ms = app.user?.stats?.best?.[puzzle.id];
    if (!ms || mode === 'replay') {
      bestChip.style.display = 'none';
      bestChip.textContent = '';
      bestChip.removeAttribute('aria-label');
      return;
    }
    bestChip.style.display = '';
    bestChip.textContent = t('play.recordTarget') + ' ' + fmtTime(ms);
    bestChip.setAttribute('aria-label', t('play.recordTargetAria', { time: fmtTime(ms) }));
  }
  renderBestTarget();
  function blockIfRoomWaiting() {
    if (mode !== 'room') return false;
    if (raceSessionBound()) return false;
    const now = performance.now();
    if (now - lastWaitToastAt > 1500) {
      lastWaitToastAt = now;
      if (latestRoom && latestRoom.status === 'racing') {
        toast(t('play.roomPreparingTitle'), t('play.roomPreparingBody'), 'info', 1600);
      } else {
        toast(t('play.roomNotStartedTitle'), t('play.roomNotStartedBody'), 'info', 1800);
      }
    }
    return true;
  }
  let widePending = false;
  let wideTimer = null;

  function movesOf(item) {
    if (item && Array.isArray(item.moves) && item.moves.length) return item.moves;
    if (typeof item === 'string') return engine.parseToken(item);
    return engine.parseToken(item.token);
  }
  function playerLabelOf(item) {
    const token = typeof item === 'string' ? item : (item.token || '');
    if (puzzle.family === 'mosaic') return token;
    if (item && typeof item !== 'string' && item.label && item.label !== item.token) return item.label;
    if (!token) return '';
    try {
      const moves = movesOf(item);
      if (moves.length === 1) return engine.labelForMove(moves[0]);
    } catch { /* keep the canonical token */ }
    return token;
  }
  function scrambleTokens() {
    return scramble.map(playerLabelOf).filter(Boolean);
  }
  function renderScramble() {
    const seq = scrambleTokens().join(' ');
    scrambleSection.classList.toggle('hidden', !seq);
    scrambleText.textContent = seq || '—';
  }
  function applyScramble(s) {
    for (const sc of scramble) for (const mv of movesOf(sc)) s = engine.applyMove(s, mv);
    return s;
  }
  function rebuildState() {
    let s = applyScramble(engine.solvedState());
    for (const item of history) for (const mv of engine.parseToken(item.token)) s = engine.applyMove(s, mv);
    return s;
  }
  function elapsed() { return startedAt ? Math.max(0, Math.round(performance.now() - startedAt)) : 0; }
  function effectiveElapsed() { return finalMs || (elapsed() + inspectionPenaltyMs); }
  function tpsFor(ms) {
    return ms > 0 ? (history.length / (ms / 1000)).toFixed(2) : '0.00';
  }
  function updateTps() {
    tpsEl.textContent = tpsFor(effectiveElapsed());
  }
  function stopInspectionTimer() {
    inspectionActive = false;
    if (inspectionTimer) { clearInterval(inspectionTimer); inspectionTimer = null; }
    if (inspectCancelBtn) inspectCancelBtn.classList.add('hidden');
  }
  function clearInspectionCall() {
    inspectionCall = 0;
    inspectCallEl.style.display = 'none';
    stage.dataset.inspectionCall = '';
  }
  function resetInspection() {
    stopInspectionTimer();
    clearInspectionCall();
    inspectionPenaltyMs = 0;
    if (inspectBtn) inspectBtn.disabled = false;
    stage.dataset.inspection = 'idle';
  }
  function cancelInspection() {
    if (!inspectionActive) return false;
    stopInspectionTimer();
    clearInspectionCall();
    inspectionPenaltyMs = 0;
    if (inspectBtn) inspectBtn.disabled = false;
    stage.dataset.inspection = 'idle';
    timerEl.textContent = fmtTime(0);
    announce(t('play.say.inspectionCancel'));
    return true;
  }
  function startInspection() {
    if (finished || disposed || mode === 'replay' || startedAt || inspectionActive) return;
    inspectionActive = true;
    inspectionEndsAt = performance.now() + 15000;
    inspectionPenaltyMs = 0;
    finalMs = 0;
    if (inspectBtn) inspectBtn.disabled = true;
    if (inspectCancelBtn) inspectCancelBtn.classList.remove('hidden');
    clearInspectionCall();
    stage.dataset.inspection = 'running';
    timerEl.textContent = fmtTime(15000);
    announce(t('play.say.inspectionStart'));
    inspectionTimer = setInterval(() => {
      if (disposed) return;
      const left = inspectionEndsAt - performance.now();
      if (left > 0) {
        timerEl.textContent = fmtTime(left);
        // WCA A3b: call 8 seconds when 8 s have elapsed (7 s left) and
        // 12 seconds when 12 s have elapsed (3 s left).
        const call = left <= 3000 ? 12 : left <= 7000 ? 8 : 0;
        if (call && call !== inspectionCall) {
          inspectionCall = call;
          inspectCallEl.textContent = t(call === 12 ? 'play.inspectCall12' : 'play.inspectCall8');
          inspectCallEl.style.display = '';
          stage.dataset.inspectionCall = String(call);
          announce(inspectCallEl.textContent);
        }
      } else {
        inspectionActive = false;
        if (inspectionTimer) { clearInterval(inspectionTimer); inspectionTimer = null; }
        if (inspectCancelBtn) inspectCancelBtn.classList.add('hidden');
        inspectionPenaltyMs = 2000;
        timerEl.textContent = fmtTime(0);
        clearInspectionCall();
        stage.dataset.inspection = 'over';
        announce(t('play.say.inspectionOver'));
      }
    }, 50);
  }
  function startTimer() {
    if (startedAt) return;
    clearInspectionCall();
    if (inspectionActive) {
      stopInspectionTimer();
      if (performance.now() > inspectionEndsAt) {
        inspectionPenaltyMs = 2000;
        announce(t('play.say.inspectionPenalty'));
      }
    }
    if (inspectionPenaltyMs > 0 || inspectionActive || stage.dataset.inspection !== 'idle') stage.dataset.inspection = 'solve';
    startedAt = performance.now();
    timerId = setInterval(() => { if (!disposed) { timerEl.textContent = fmtTime(effectiveElapsed()); updateTps(); } }, 80);
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function animMs(multi = false) {
    if (settings.visuals.reducedMotion) return 0;
    const base = Number(settings.physics.animMs) || 0;
    return multi ? Math.max(180, Math.round(base * 1.4)) : base;
  }

  // ── Telemetry / history / status ──────────────────────────────────────
  function updateTelemetry() {
    const m = engine.metrics(state);
    clear(telemetryEl);
    const items = [
      [fmtNum(m.stickers), t('play.tel.stickers')],
      [fmtNum(m.in_place), t('play.tel.inPlace')],
    ];
    // Stickers in place only jumps on the last move; a face that already shows
    // one colour is a step a learner can see and aim at, so it sits next to the
    // sticker count on every board that has faces. The Panduan ND guide tells
    // the learner to watch "those counts" in this strip, so the faces that are
    // really finished sit next to the monochrome ones: one colour is progress,
    // not a solve (its stickers can still be swapped inside the face).
    const fp = engine.faceProgress(state);
    if (fp) {
      items.push([fp.done + '/' + fp.faces, t('play.tel.faces')]);
      items.push([fp.settled + '/' + fp.faces, t('play.tel.settled')]);
      // The turn the board verified: `next.turn` is the one face turn out of
      // every option that adds the most finished work, not the named face's own
      // turn (turning a face only shuffles its own stickers, so a mixed face
      // stays mixed). When no single turn adds anything the board answers one
      // ply deeper with a pair (`next.pair`), then three plies deep with a plan
      // (`next.plan`), and only when all three are missing does the strip show
      // the face alone instead of a move that does not help.
      // A pair that is empty too is answered three plies deep, so the strip
      // reads `A → B → C` rather than going quiet.
      if (fp.next) items.push([fp.next.turn || (fp.next.pair ? fp.next.pair.first + ' → ' + fp.next.pair.second : fp.next.plan ? fp.next.plan.tokens.join(' → ') : fp.next.label), t('play.tel.nextFace')]);
    }
    // The same face, spelled out where the player looks while playing.
    if (fp && fp.next && !engine.isSolved(state)) {
      hintChip.textContent = hintLine(fp.next);
      const promised = hintGain(fp.next);
      hintChip.title = promised ? hintGainText(promised) : hintChip.textContent;
      hintChip.style.display = '';
      const toks = hintTokens(fp.next);
      if (toks.length) {
        hintGoBtn.textContent = t('play.hintPlay', { n: String(toks.length) });
        hintGoBtn.setAttribute('aria-label', t('play.hintPlayAria', { moves: toks.join(', ') }));
        hintGoBtn.title = toks.join(' ');
        hintGoBtn.style.display = '';
      } else {
        hintGoBtn.style.display = 'none';
      }
    } else {
      hintChip.textContent = '';
      hintChip.style.display = 'none';
      hintGoBtn.style.display = 'none';
    }
    items.push(
      [fmtNum(m.cycles), t('play.tel.cycles')],
      [fmtNum(m.order), t('play.tel.order')],
      [m.parity > 0 ? t('play.say.even') : t('play.say.odd'), t('play.tel.parity')],
      [fmtNum(m.max_cycle), t('play.tel.maxCycle')],
    );
    for (const [v, k] of items) telemetryEl.appendChild(h('div', { class: 'tel-item' }, h('b', {}, v), h('small', {}, k)));
    telemetryEl.appendChild(h('div', { class: 'tel-item' }, fpsEl, h('small', {}, 'FPS')));
    telemetryEl.appendChild(h('div', { class: 'tel-item' }, h('b', {}, engine._wasm ? 'WASM' : 'JS'), h('small', {}, t('play.tel.engine'))));
  }
  function updateHistory() {
    clear(historyEl);
    if (history.length <= 40) historyExpanded = false;
    const tail = historyExpanded ? history : history.slice(-40);
    const start = history.length - tail.length;
    historyMoreBtn.classList.toggle('hidden', history.length <= 40);
    historyMoreBtn.textContent = historyExpanded ? t('play.historyTail') : t('play.historyAll', { n: String(history.length) });
    historyMoreBtn.setAttribute('aria-expanded', historyExpanded ? 'true' : 'false');
    historyMoreBtn.title = historyMoreBtn.textContent;
    historyMoreBtn.setAttribute('aria-label', historyMoreBtn.textContent);
    tail.forEach((it, i) => historyEl.appendChild(h('span', {
      class: i === tail.length - 1 ? 'last' : '',
      role: 'button',
      tabindex: '0',
      title: t('play.rewindAria', { n: start + i + 1 }),
      'aria-label': t('play.rewindAria', { n: start + i + 1 }),
      onClick: () => rewindTo(start + i),
      onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); rewindTo(start + i); } },
    }, playerLabelOf(it))));
    if (!tail.length) historyEl.appendChild(h('span', { class: 'muted' }, '—'));
    historyCopyBtn.disabled = !history.length;
    if (!historyExpanded) historyEl.scrollTop = historyEl.scrollHeight;
  }
  function updateStatus() {
    const solved = engine.isSolved(state);
    statusBox.classList.toggle('solved', solved);
    statusBox.firstChild.textContent = solved ? '✓' : '…';
    statusBox.lastChild.textContent = solved ? t('play.solved') : 'status';
  }
  function refreshAll() {
    updateTelemetry();
    updateHistory();
    updateStatus();
    movesEl.textContent = String(history.length);
    updateTps();
    // The hint guide reads the board again on every change, so a move played by
    // hand, an undo or a rewind keeps it standing with a fresh step.
    if (coach && coach.kind === 'hint') renderCoach();
  }
  // Screen readers cannot see the WebGL board, so every move is spoken as a
  // concise status update and `Baca papan` reads the current telemetry aloud.
  let announceTimer = null;
  function announce(text) {
    if (!srStatus || disposed) return;
    clearTimeout(announceTimer);
    srStatus.textContent = '';
    announceTimer = setTimeout(() => { if (!disposed) srStatus.textContent = text; }, 40);
  }
  function boardSummary() {
    const m = engine.metrics(state);
    const solved = engine.isSolved(state);
    const fp = engine.faceProgress(state);
    // Spoken text follows the player's language, like the rest of the page.
    return t('play.say.summary', {
      name: L(puzzle, 'name'), moves: history.length, place: m.in_place, stickers: m.stickers,
      faces: fp ? fp.done + '/' + fp.faces : '—',
      settled: fp ? fp.settled + '/' + fp.faces : '—',
      next: fp && fp.next && !solved
        ? (fp.next.turn
          ? t('play.say.next', { face: fp.next.label, turn: fp.next.turn, away: String(fp.next.away) })
          : fp.next.pair
            ? t('play.say.nextPair', { face: fp.next.label, first: fp.next.pair.first, second: fp.next.pair.second, away: String(fp.next.away) })
            : fp.next.plan
              ? t('play.say.nextPlan', { face: fp.next.label, first: fp.next.plan.tokens[0], second: fp.next.plan.tokens[1], third: fp.next.plan.tokens[2], away: String(fp.next.away) })
              : t('play.say.nextNone', { face: fp.next.label, away: String(fp.next.away) }))
        : '',
      cycles: m.cycles, order: m.order, parity: m.parity > 0 ? t('play.say.even') : t('play.say.odd'),
      done: solved ? t('play.say.done') : '',
    });
  }

  // LiveOps schedule: the UTC daily reset, the running or next community
  // event and the season countdown read from the server's own clock, so a
  // player can see when prizes rotate instead of guessing (docs/INSIGHTS.md #6).
  function fmtCountdown(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function renderSchedule() {
    if (!scheduleBase || disposed) return;
    clear(scheduleBox);
    const nowAt = scheduleBase.at + (Date.now() - scheduleBase.local) / 1000;
    const row = (label, value) => h('div', { class: 'kv' }, h('span', { class: 'small muted' }, label), h('span', { class: 'mono small' }, value));
    scheduleBox.appendChild(row(t('play.schedule.daily'), fmtCountdown(scheduleBase.resetAt - nowAt)));
    const live = pickLiveops(scheduleBase.events, nowAt);
    if (live.active) {
      const title = L(live.active, 'title') || live.active.title || '';
      scheduleBox.appendChild(row(t('play.schedule.ends'), title + ' · ' + fmtCountdown(live.active.ends_at - nowAt)));
    } else if (live.upcoming) {
      const title = L(live.upcoming, 'title') || live.upcoming.title || '';
      scheduleBox.appendChild(row(t('play.schedule.starts'), title + ' · ' + fmtCountdown(live.upcoming.starts_at - nowAt)));
    } else scheduleBox.appendChild(row(t('arena.events'), t('arena.noEvents')));
    if (live.last) {
      const title = L(live.last, 'title') || live.last.title || '';
      const endedOn = new Date(live.last.ends_at * 1000).toLocaleDateString(getLang() === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'short' });
      scheduleBox.appendChild(row(t('play.history'), title + ' · ' + endedOn));
    }
    if (scheduleBase.season) scheduleBox.appendChild(row(t('play.schedule.season'), scheduleBase.season.name + ' · ' + t('arena.daysLeft', { n: scheduleBase.season.daysLeft })));
    scheduleBox.appendChild(h('a', { href: '#/arena', class: 'small', style: { display: 'inline-block', marginTop: '4px' } }, t('arena.events') + ' →'));
  }
  async function loadSchedule() {
    try {
      const [rules, ev] = await Promise.all([api.get('/rules'), api.get('/events')]);
      if (disposed) return;
      const at = Number(rules.server_time || ev.server_time || Math.floor(Date.now() / 1000));
      const resetHour = Number(rules.daily_reset_utc_hour ?? 0);
      const day = 86400;
      let resetAt = Math.floor(at / day) * day + resetHour * 3600;
      if (resetAt <= at) resetAt += day;
      const events = Array.isArray(ev.events) ? ev.events : [];
      const season = ev.season && ev.season.active ? ev.season : null;
      scheduleBase = {
        at, local: Date.now(), resetAt, events,
        season: season ? { name: L(season, 'name') || season.name || '', daysLeft: season.days_left || 0 } : null,
      };
      renderSchedule();
      if (!scheduleTimer) scheduleTimer = setInterval(renderSchedule, 1000);
    } catch {
      clear(scheduleBox);
      scheduleBox.appendChild(h('div', { class: 'small muted' }, t('arena.noEvents')));
    }
  }

  // ── Lens sliders ──────────────────────────────────────────────────────
  function buildLens() {
    clear(lensListEl);
    lensInputs.clear();
    activeLensKey = null;
    const planes = renderer.lensPlanes();
    lensResetBtn.classList.toggle('hidden', !planes.length);
    if (!planes.length) {
      lensListEl.appendChild(h('div', { class: 'small muted' }, t('play.lensNone')));
      return;
    }
    for (const [i, j] of planes) {
      const key = i + ',' + j;
      const axes = axisLetter(i) + axisLetter(j);
      const inputId = 'lens-' + axes;
      const out = h('output', { for: inputId }, '0°');
      if (!activeLensKey) activeLensKey = key;
      const input = h('input', {
        type: 'range', id: inputId, min: '-3.14', max: '3.14', step: '0.01', value: String(renderer.lens[key] || 0),
        'aria-label': t('play.lens') + ' ' + axes,
        onFocus: () => { activeLensKey = key; syncLensActive(); },
        onKeyDown: (e) => {
          if (e.key === '[' || e.key === ']') {
            e.preventDefault();
            rotateLens(e.key === '[' ? -0.2 : 0.2);
            return;
          }
          if (e.key !== 'Home') return;
          e.preventDefault();
          if (e.shiftKey) resetLens(); else resetLensPlane(key);
        },
        onInput: () => {
          activeLensKey = key;
          syncLensActive();
          renderer._lensTouched = true;
          renderer.lens[key] = parseFloat(input.value);
          const deg = Math.round((parseFloat(input.value) * 180) / Math.PI) + '°';
          out.textContent = deg;
          input.setAttribute('aria-valuetext', deg);
        },
      });
      const resetBtn = h('button', {
        type: 'button', class: 'btn btn-sm btn-ghost lens-reset',
        title: t('play.lensResetPlane', { plane: axes }),
        'aria-label': t('play.lensResetPlane', { plane: axes }),
        onClick: () => resetLensPlane(key),
      }, '↺');
      lensInputs.set(key, { input, out });
      lensListEl.appendChild(h('div', { class: 'lens-row' }, h('label', { for: inputId }, axes), input, out, resetBtn));
    }
    syncLens(renderer.lens);
    syncLensActive();
  }
  function syncLensActive() {
    for (const [key, { input }] of lensInputs) {
      const row = input.closest('.lens-row');
      if (!row) continue;
      const on = key === activeLensKey;
      row.classList.toggle('active', on);
      if (on) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    }
  }
  function syncLens(lens, force = false) {
    for (const [key, { input, out }] of lensInputs) {
      const v = lens[key] || 0;
      if (force || document.activeElement !== input) input.value = String(v);
      const deg = Math.round((v * 180) / Math.PI) + '°';
      out.textContent = deg;
      input.setAttribute('aria-valuetext', deg);
    }
  }
  function resetCamera() {
    if (!renderer) return;
    renderer.resetCamera();
    announce(t('play.say.cameraReset'));
    sound.click();
  }
  function lensPlaneName(key) {
    return key.split(',').map((n) => axisLetter(Number(n))).join('');
  }
  function resetLens() {
    if (!renderer) return;
    renderer._lensTouched = true;
    for (const [i, j] of renderer.lensPlanes()) renderer.lens[i + ',' + j] = 0;
    renderer._emitLens();
    syncLens(renderer.lens, true);
    announce(t('play.say.lensReset'));
    sound.click();
  }
  function resetLensPlane(key) {
    if (!renderer) return;
    renderer._lensTouched = true;
    renderer.lens[key] = 0;
    renderer._emitLens();
    activeLensKey = key;
    syncLens(renderer.lens, true);
    syncLensActive();
    announce(t('play.say.lensResetPlane', { plane: lensPlaneName(key) }));
    sound.click();
  }
  function rotateLens(delta) {
    if (engine.dim < 4) return;
    const planes = renderer.lensPlanes();
    if (!planes.length) return;
    const keys = planes.map(([i, j]) => i + ',' + j);
    const key = activeLensKey && keys.includes(activeLensKey) ? activeLensKey : keys[0];
    renderer._lensTouched = true;
    renderer.lens[key] = (renderer.lens[key] || 0) + delta;
    renderer._emitLens();
    syncLens(renderer.lens, true);
    sound.click();
  }
  function syncAutoBtn() {
    autoBtn.setAttribute('aria-pressed', String(!!renderer.autoRotate));
    autoBtn.classList.toggle('btn-soft', renderer.autoRotate);
    autoBtn.classList.toggle('btn-ghost', !renderer.autoRotate);
  }
  function toggleAuto() {
    renderer.autoRotate = !renderer.autoRotate;
    app.prefs.autoRotate = renderer.autoRotate;
    syncAutoBtn();
  }
  syncAutoBtn();

  // ── Move palette ──────────────────────────────────────────────────────
  const groupKey = (g) => {
    if (puzzle.dim >= 4 && g.group.includes('(')) return g.group.slice(0, g.group.indexOf('('));
    return g.group;
  };
  const groups = [];
  const byGroup = new Map();
  for (const g of generators) {
    const k = groupKey(g);
    if (!byGroup.has(k)) { byGroup.set(k, []); groups.push(k); }
    byGroup.get(k).push(g);
  }
  let activeGroup = groups[0] || null;
  let moveMode = 'all';

  function buildExtras() {
    const extras = [];
    // The view buttons orbit the camera on every hypercube. They used to be 3D
    // only, but the 4D-10D board is a projection of the same camera: without them
    // (and without the X/Y/Z keys, gated the same way) a player could yaw and
    // pitch a higher-dimensional board but never roll it, even though the
    // renderer's `rotateView(2, ±1)` already does.
    if (engine.family === 'hypercube') {
      extras.push({ key: t('play.viewGroup'), items: [
        { label: 'X', action: () => renderer.rotateView(0, 1) }, { label: "X'", action: () => renderer.rotateView(0, -1) },
        { label: 'Y', action: () => renderer.rotateView(1, 1) }, { label: "Y'", action: () => renderer.rotateView(1, -1) },
        { label: 'Z', action: () => renderer.rotateView(2, 1) }, { label: "Z'", action: () => renderer.rotateView(2, -1) },
      ] });
    }
    if (engine.family === 'hypercube' && puzzle.dim === 3) {
      const dims = puzzle.dims || [];
      const uniform3 = dims.length === 3 && dims.every((d) => d === 3);
      if (uniform3) {
        extras.push({ key: 'Macro 3×3', items: [
          { label: t('play.macroSexy'), action: () => doMacro(['R', 'U', "R'", "U'"]) },
          { label: 'Sune', action: () => doMacro(['R', 'U', "R'", 'U', 'R', 'U2', "R'"]) },
          { label: 'T-Perm', action: () => doMacro(['R', 'U', "R'", "U'", "R'", 'F', 'R2', "U'", "R'", "U'", 'R', 'U', "R'", 'F']) },
          { label: 'Superflip', action: () => doMacro(['U', 'R2', 'F', 'B', 'R', 'B2', 'R', 'U2', 'L', 'B2', 'R', "U'", "D'", 'R2', 'F', "R'", 'L', 'B2', 'U2', 'F2']) },
        ] });
      }
      const uniform = dims.length === 3 && dims.every((d) => d === dims[0]);
      if (uniform && dims[0] >= 3) {
        const wide = [];
        for (const f of ['R', 'L', 'U', 'D', 'F', 'B']) {
          wide.push({ label: f + 'w', action: () => doToken(f + 'w') });
          wide.push({ label: f + "w'", action: () => doToken(f + "w'") });
        }
        extras.push({ key: t('play.wideGroup'), items: wide });
      }
      if (uniform && dims[0] >= 3 && dims[0] % 2 === 1) {
        const slices = [];
        for (const f of ['M', 'E', 'S']) {
          slices.push({ label: f, action: () => doToken(f) });
          slices.push({ label: f + "'", action: () => doToken(f + "'") });
        }
        extras.push({ key: t('play.sliceGroup'), items: slices });
      }
    }
    return extras;
  }
  for (const ex of buildExtras()) {
    if (!byGroup.has(ex.key)) { byGroup.set(ex.key, ex.items); groups.push(ex.key); }
  }
  const isComplexGroup = (k) => !SIMPLE_GROUPS.has(k);

  function renderMoveGrid() {
    clear(moveGridEl);
    if (!activeGroup) { moveGridEl.appendChild(h('div', { class: 'small muted' }, t('play.noGenerator'))); return; }
    for (const g of byGroup.get(activeGroup) || []) {
      moveGridEl.appendChild(h('button', {
        class: 'move-btn', title: g.token || g.label,
        onClick: () => { if (g.action) g.action(); else doToken(g.token, { label: g.label }); },
      }, g.label));
    }
  }
  function renderMoveGroups() {
    const hadFocus = moveGroupsEl.contains(document.activeElement);
    clear(moveGroupsEl);
    const visible = groups.filter((k) => moveMode === 'all' || (moveMode === 'simple' ? !isComplexGroup(k) : isComplexGroup(k)));
    if (!visible.includes(activeGroup)) activeGroup = visible[0] || null;
    let selectedId = null;
    visible.forEach((k, i) => {
      const on = k === activeGroup;
      const id = 'play-group-' + i;
      if (on) selectedId = id;
      moveGroupsEl.appendChild(h('button', {
        class: 'move-group-btn ' + (on ? 'active' : ''),
        type: 'button',
        role: 'tab',
        id,
        'aria-selected': on ? 'true' : 'false',
        'aria-controls': 'play-move-grid',
        tabindex: on ? '0' : '-1',
        onClick: () => { activeGroup = k; renderMoveGroups(); renderMoveGrid(); sound.click(); },
      }, k));
    });
    if (selectedId) {
      moveGridEl.setAttribute('aria-labelledby', selectedId);
      if (hadFocus) document.getElementById(selectedId)?.focus();
    } else {
      moveGridEl.setAttribute('aria-label', t('play.noGenerator'));
    }
    renderMoveGrid();
  }
  function renderMoveMode() {
    clear(moveModeEl);
    for (const [id, label] of [['all', t('play.modeAll')], ['simple', t('play.modeSimple')], ['complex', t('play.modeComplex')]]) {
      moveModeEl.appendChild(h('button', {
        class: 'chip-btn ' + (moveMode === id ? 'active' : ''),
        'aria-pressed': String(moveMode === id),
        onClick: () => { moveMode = id; sound.click(); renderMoveMode(); renderMoveGroups(); },
      }, label));
    }
  }
  renderMoveMode();
  renderMoveGroups();

  // ── Skin row ──────────────────────────────────────────────────────────
  function renderSkins() {
    clear(skinRowEl);
    const def = h('button', {
      class: 'skin-dot ' + (!app.activeSkinColors ? 'active' : ''), title: t('play.defaultPalette'),
      type: 'button', 'aria-label': t('play.defaultPalette'), 'aria-pressed': String(!app.activeSkinColors),
      style: { background: 'linear-gradient(135deg, ' + (palette[0] || '#5ef2ff') + ', ' + (palette[1] || '#ff4fd8') + ', ' + (palette[2] || '#ffc857') + ')' },
      onClick: () => { app.activeSkinColors = null; renderer.setSkin(null); renderSkins(); sound.click(); },
    });
    skinRowEl.appendChild(def);
    for (const item of ownedItems('skin')) {
      const colors = item.payload?.colors;
      if (!Array.isArray(colors) || colors.length < 2) continue;
      const active = app.activeSkinColors && app.activeSkinColors[0] === colors[0] && app.activeSkinColors.length === colors.length;
      skinRowEl.appendChild(h('button', {
        class: 'skin-dot ' + (active ? 'active' : ''), title: item.name,
        type: 'button', 'aria-label': L(item, 'name') || t('play.defaultPalette'), 'aria-pressed': String(!!active),
        style: { background: 'linear-gradient(135deg, ' + colors[0] + ', ' + (colors[1] || colors[0]) + ', ' + (colors[2] || colors[1] || colors[0]) + ')' },
        onClick: () => { app.activeSkinColors = colors; renderer.setSkin(colors); renderSkins(); sound.click(); },
      }));
    }
  }
  renderSkins();

  // ── Puzzle picker ─────────────────────────────────────────────────────
  function renderPicker() {
    clear(pickList);
    const puzzles = app.catalog?.puzzles || [];
    const progress = app.user?.progress || {};
    for (const p of puzzles) {
      const trialP = trialForPuzzle(p.id);
      const cleared = trialP && progress[trialP.id];
      const active = p.id === puzzle.id;
      const openPuzzle = () => { if (!active) { markFirstRun('pick'); app.go('#/play/' + p.id); } };
      pickList.appendChild(h('div', {
        class: 'puzzle-pick-item ' + (active ? 'active' : ''),
        style: { '--pc': p.accent },
        role: 'button',
        tabindex: '0',
        'aria-current': active ? 'true' : null,
        'aria-label': `${p.dim}D ${L(p, 'name')} — ${p.size_label} · ${p.family}`,
        onClick: openPuzzle,
        onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPuzzle(); } },
      },
        h('span', { class: 'pp-dim' }, p.dim + 'D'),
        h('span', {}, h('div', { class: 'pp-name' }, L(p, 'name')), h('div', { class: 'pp-sub' }, p.size_label + ' · ' + p.family)),
        h('span', { class: 'pp-stars' }, cleared ? '★'.repeat(cleared.stars) : ''),
      ));
    }
  }
  renderPicker();

  // ── Room live state ───────────────────────────────────────────────────
  let roomLiveEl = null;
  let roomStatusEl = null;
  let roomChatEl = null;
  let roomChatInput = null;
  const roomChat = [];
  const chatIds = new Set();

  function appendChat(msg) {
    if (!msg || chatIds.has(msg.id)) return;
    chatIds.add(msg.id);
    roomChat.push(msg);
    if (roomChat.length > 60) roomChat.shift();
    renderRoomChat();
  }
  function renderRoomChat() {
    if (!roomChatEl) return;
    clear(roomChatEl);
    for (const m of roomChat) {
      const mine = m.user_id === app.user?.id;
      roomChatEl.appendChild(h('div', { class: 'room-chat-msg ' + (mine ? 'mine' : '') },
        h('b', {}, m.name), h('span', {}, m.body)));
    }
    roomChatEl.scrollTop = roomChatEl.scrollHeight;
  }
  // A race finish is only a paced finish when the server watched the moves land;
  // an offline solve with a plausible time is tagged as unwatched, not as a pace
  // that is merely too fast.
  function paceTag(m) {
    if (m.witnessed === false) return t('play.notWitnessed');
    return m.paced === false ? t('play.notPaced') : '';
  }
  function paceTitle(m) {
    if (m.assisted) return t('play.assistedTitle');
    if (m.witnessed === false) return t('play.notWitnessedTitle');
    return m.paced === false ? t('play.notPacedTitle') : '';
  }
  function renderRoomMembers() {
    if (!roomLiveEl || !latestRoom) return;
    clear(roomLiveEl);
    const members = orderRoomMembers(latestRoom.members, latestRoom.ranking);
    for (const m of members) {
      roomLiveEl.appendChild(h('div', { class: 'room-member ' + (m.finished ? 'finished' : '') + (m.assisted ? ' assisted' : '') + (m.paced === false ? ' unpaced' : ''), title: paceTitle(m) },
        h('span', { class: 'rm-name' }, m.name + (m.user_id === app.user?.id ? t('play.you') : '') + (m.simulated ? t('play.archivist') : '') + (m.assisted ? ' · solver' : '') + (m.left ? t('room.left') : '') + (paceTag(m) ? ' · ' + paceTag(m) : '') + (m.ready && latestRoom.status === 'waiting' ? ' ✓' : '')),
        h('div', { class: 'progress' }, h('i', { style: { width: (m.progress || 0) + '%' } })),
        h('span', { class: 'rm-time' }, m.finished ? fmtTime(m.time_ms) : (m.progress || 0) + '%')));
    }
    // A live race is usually a series (best of 3 or 5), not one board: the room
    // publishes the rounds already decided, so the players can read who is ahead
    // after a rematch instead of counting the rounds they remember.
    const series = (latestRoom.series || []).filter((s) => s.wins > 0);
    if (series.length) {
      roomLiveEl.appendChild(h('div', { class: 'small muted', style: { marginTop: '6px' } },
        t('play.series') + ': ' + series.map((s) => s.name + ' ' + s.wins).join(' · ')));
    }
  }
  async function startRoom() {
    if (!latestRoom) return;
    try {
      const res = await api.post('/rooms/' + latestRoom.id + '/start');
      updateRoom(res.room);
      renderRoomLive();
      ensureRaceBinding();
      sound.click();
    } catch (e) { toast(t('toast.error'), e?.message || String(e), 'error'); }
  }
  async function toggleReady() {
    if (!latestRoom) return;
    const me = (latestRoom.members || []).find((m) => m.user_id === app.user?.id);
    try {
      const res = await api.post('/rooms/' + latestRoom.id + '/ready', { ready: !(me?.ready) });
      updateRoom(res.room);
      renderRoomLive();
      sound.click();
    } catch (e) { toast(t('toast.error'), e?.message || String(e), 'error'); }
  }
  function renderRoomLive() {
    if (!roomStatusEl || !latestRoom) return;
    clear(roomStatusEl);
    const st = latestRoom.status;
    const isHost = latestRoom.host_id === app.user?.id;
    const me = (latestRoom.members || []).find((m) => m.user_id === app.user?.id);
    // Departures keep a result row on the board but take no seat.
    const members = (latestRoom.members || []).filter((m) => !m.left);
    const readyCount = members.filter((m) => m.ready).length;
    const label = st === 'waiting' ? t('play.roomStatusWaiting', { ready: readyCount, total: members.length }) : st === 'racing' ? t('room.racing') : t('room.finished');
    roomStatusEl.appendChild(h('span', { class: 'chip ' + (st === 'racing' ? 'amber' : st === 'finished' ? 'green' : 'cyan') }, label));
    if (st === 'waiting') {
      if (isHost) roomStatusEl.appendChild(h('button', { class: 'btn btn-sm btn-primary', onClick: startRoom }, h('span', { html: icon('bolt') }), t('room.start')));
      else roomStatusEl.appendChild(h('button', { class: 'btn btn-sm ' + (me?.ready ? 'btn-soft' : ''), onClick: toggleReady }, me?.ready ? t('play.readyCheck') : t('room.ready')));
    } else if (st === 'finished' && isHost) {
      roomStatusEl.appendChild(h('button', { class: 'btn btn-sm btn-primary', onClick: () => rematch() }, h('span', { html: icon('refresh') }), 'Rematch'));
    }
    const hint = st === 'waiting' ? t('play.roomHintWaiting') : st === 'finished' ? t('play.roomHintFinished') : t('play.roomHintRacing');
    roomStatusEl.appendChild(h('div', { class: 'small muted', style: { width: '100%' } }, hint));
    renderRoomMembers();
  }
  async function sendRoomChat() {
    if (!roomChatInput || !latestRoom) return;
    const text = roomChatInput.value.trim();
    if (!text) return;
    roomChatInput.value = '';
    try {
      const res = await api.post('/rooms/' + latestRoom.id + '/chat', { body: text });
      appendChat(res.message);
    } catch (e) { toast(t('toast.error'), e?.message || String(e), 'error'); }
  }

  // ── Info box ──────────────────────────────────────────────────────────
  function renderInfo() {
    clear(infoBox);
    if (mode === 'replay' && run) {
      const modeKey = 'profile.history.mode.' + run.mode;
      const modeLabel = t(modeKey);
      infoBox.appendChild(h('h3', {}, t('play.replayRun')));
      infoBox.appendChild(h('p', {}, run.user_name + ' · ' + fmtTime(run.time_ms) + ' · ' + run.moves + ' ' + t('common.moves')));
      infoBox.appendChild(h('div', { class: 'kv' }, h('span', {}, t('arena.col.mode')), h('span', {}, modeLabel === modeKey ? run.mode : modeLabel)));
      infoBox.appendChild(h('div', { class: 'kv' }, h('span', {}, t('arena.col.puzzle')), h('span', {}, L(puzzle, 'name'))));
      infoBox.appendChild(h('div', { class: 'kv' }, h('span', {}, t('play.dateLabel')), h('span', {}, new Date(run.created_at * 1000).toLocaleDateString(getLang() === 'en' ? 'en-US' : 'id-ID'))));
      return;
    }
    infoBox.appendChild(h('h3', {}, L(puzzle, 'name')));
    infoBox.appendChild(h('p', {}, L(puzzle, 'blurb')));
    if (trial) {
      infoBox.appendChild(h('div', { class: 'divider' }));
      infoBox.appendChild(h('div', { class: 'row wrap' }, h('span', { class: 'chip amber' }, '★ ' + trial.par_moves + ' ' + t('common.moves')), h('span', { class: 'chip' }, fmtTime(trial.par_time_ms))));
      infoBox.appendChild(h('p', { style: { marginTop: '8px' } }, L(trial, 'brief')));
      infoBox.appendChild(h('div', { class: 'small muted' }, t('play.rewardLabel') + trial.reward_xp + ' XP · ' + trial.reward_credits + ' ' + t('common.credits')));
    }
    if (event) {
      infoBox.appendChild(h('div', { class: 'divider' }));
      infoBox.appendChild(h('h3', {}, L(event, 'title')));
      const ch = (event.challenges || []).find((c) => c.id === session?.challenge_id);
      if (ch) infoBox.appendChild(h('p', {}, L(ch, 'title') + ' — ' + ch.par_moves + ' ' + t('common.moves') + ' / ' + fmtTime(ch.par_time_ms)));
    }
    if (expedition) {
      infoBox.appendChild(h('div', { class: 'divider' }));
      infoBox.appendChild(h('h3', {}, expedition.title));
      infoBox.appendChild(h('p', {}, expedition.description));
      infoBox.appendChild(h('div', { class: 'small muted' }, t('play.byAuthor', { name: expedition.author_name }) + ' · ' + t('play.par').toLowerCase() + ' ' + expedition.par_moves + ' ' + t('common.moves') + ' / ' + fmtTime(expedition.par_time_ms)));
    }
    if (room) {
      infoBox.appendChild(h('div', { class: 'divider' }));
      infoBox.appendChild(h('h3', {}, room.name));
      infoBox.appendChild(h('p', {}, t('play.codeLabel') + ' ',
        h('button', { class: 'chip-btn', title: t('play.copyRoomCodeTitle'), 'aria-label': t('play.copyRoomCodeAria', { code: room.code }), style: { padding: '1px 7px' }, onClick: async () => { const ok = await copyText(room.code); toast(ok ? t('play.codeCopied') : t('play.copyFailed'), ok ? t('play.roomCodeToast', { code: room.code }) : t('play.manualCopy', { code: room.code }), ok ? 'success' : 'error'); } }, h('span', { class: 'mono', style: { color: 'var(--cyan)' } }, room.code)),
        ' · host ' + room.host_name));
      roomStatusEl = h('div', { class: 'room-status row wrap' });
      roomLiveEl = h('div', { class: 'room-live' });
      roomChatEl = h('div', { class: 'room-chat', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': t('room.chat') });
      roomChatInput = h('input', { type: 'text', placeholder: t('play.chatPlaceholder'), 'aria-label': t('play.chatAria'), maxlength: '300', autocomplete: 'off' });
      const sendBtn = h('button', { class: 'btn btn-sm btn-soft', title: t('play.sendMessage'), 'aria-label': t('play.sendMessage'), onClick: () => sendRoomChat() }, h('span', { html: icon('send') }));
      roomChatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); sendRoomChat(); } });
      infoBox.appendChild(roomStatusEl);
      infoBox.appendChild(roomLiveEl);
      infoBox.appendChild(h('div', { class: 'room-chat-wrap' }, roomChatEl, h('div', { class: 'room-chat-form' }, roomChatInput, sendBtn)));
      for (const m of room.chat || []) appendChat(m);
      renderRoomLive();
    }
    if (mode === 'free') {
      infoBox.appendChild(h('div', { class: 'divider' }));
      infoBox.appendChild(h('div', { class: 'kv' }, h('span', {}, 'Par'), h('span', {}, puzzle.par_moves + ' ' + t('common.moves') + ' · ' + fmtTime(puzzle.par_time_ms))));
      infoBox.appendChild(h('div', { class: 'kv' }, h('span', {}, 'Solver'), h('span', {}, puzzle.solver ? t('play.solverAvailable') : t('play.solverMeditation'))));
      infoBox.appendChild(h('div', { class: 'kv' }, h('span', {}, t('play.tel.stickers')), h('span', {}, fmtNum(puzzle.sticker_count))));
    }
    infoBox.appendChild(h('div', { class: 'divider' }));
    infoBox.appendChild(h('button', {
      class: 'btn btn-sm btn-ghost', style: { width: '100%' },
      onClick: () => openFeedbackModal({ kind: 'bug', title: t('play.feedbackFor', { name: L(puzzle, 'name') }) }),
    }, h('span', { html: icon('flag') }), t('play.report')));
  }
  renderInfo();

  // ── Prize hint, before the run instead of after it ────────────────────
  // Every reward in the universe is bounded (a free board pays once per puzzle
  // per UTC day, the daily board pays its first clean clear, a cleared trial pays
  // no second time, an event challenge pays once, an expedition pays its first
  // clear by someone else, a race pays `MAX_ROOM_PRIZES_PER_DAY` times), and the
  // only place a player could read that was a chip on the result card - after the
  // moves were spent. `POST /api/sessions` now answers with `prize_hint`, which
  // the server builds from the same fields its completion branches on, so this
  // board's own rule is the one on screen. `GET /api/me` `prize_state` is the
  // fallback (and what the panel shows again after the run is spent).
  const PRIZE_REASON_KEYS = {
    custom_board: 'play.prize.customBoard',
    free_claimed: 'play.prize.claimed',
    daily_claimed: 'play.prize.daily',
    trial_cleared: 'play.prize.trial',
    room_allowance: 'play.prize.room',
    community_allowance: 'play.prize.community',
    own_event: 'play.prize.ownEvent',
    event_cleared: 'play.prize.eventCleared',
    own_expedition: 'play.prize.ownExpedition',
    expedition_cleared: 'play.prize.expeditionCleared',
  };
  const sessionHint = data.prize_hint || null;
  // What the move stream has told us so far. A record and a prize both need the
  // server to have watched the moves land, so this is the one thing a player can
  // still get wrong while the board is open - and until now the page said nothing
  // about it until the result card, after the moves were spent.
  let streamState = null; // { status: 'ok' | 'fast' | 'lost', logged }
  // A daily session is dealt a board for one UTC day (`session.ref_id`). A page
  // left open past midnight is solving yesterday's board, and the server judges
  // the run by the day it finished: it pays only the practice consolation. The
  // player should read that while the board is still open, not from the result
  // card after the moves are spent.
  function dailyIsStale() {
    return mode === 'daily' && session && session.ref_id && session.ref_id !== new Date().toISOString().slice(0, 10);
  }
  function renderPrizeHint(useServerHint = true) {
    clear(prizeBox);
    const ps = app.me && app.me.prize_state;
    const hint = useServerHint ? sessionHint : null;
    if (mode === 'replay' || (!ps && !hint)) return;
    const budget = ps ? (ps.consolations_left ?? 0) : 1;
    let status = null; // 'open' = the full prize is still available, 'practice' = this run is a practice lap
    if (hint) status = hint.status;
    else if (mode === 'free') status = (ps.free_claimed_today || []).includes(puzzleId) ? 'practice' : 'open';
    else if (mode === 'daily') status = ps.daily_claimed ? 'practice' : 'open';
    else if (mode === 'trial') status = trial && app.me?.user?.progress?.[trial.id] ? 'practice' : 'open';
    else if (mode === 'room') status = (ps.room_races_left ?? 1) > 0 ? 'open' : 'practice';
    const lines = [];
    if (dailyIsStale()) {
      status = 'practice';
      lines.push(['play.prize.staleDay', 'amber']);
      if (budget <= 0) lines.push(['play.prize.noBudget', 'amber']);
    } else if (status === 'practice') {
      const fallback = mode === 'free' ? 'play.prize.claimed' : mode === 'daily' ? 'play.prize.daily' : mode === 'trial' ? 'play.prize.trial' : 'play.prize.room';
      const key = (hint && PRIZE_REASON_KEYS[hint.reason]) || fallback;
      lines.push([key, 'amber']);
      if (budget <= 0) lines.push(['play.prize.noBudget', 'amber']);
    } else if (status === 'open') {
      // The pace is part of the rule, so it belongs on the same line: a run whose
      // moves land faster than `min_ms_per_move` cannot be a record either.
      lines.push(['play.prize.open', 'cyan', { ms: ps?.min_ms_per_move ?? 80 }]);
    } else if (budget <= 0) {
      lines.push(['play.prize.noBudget', 'amber']);
    }
    // A daily player is not only chasing today's prize: the run of days behind
    // them is the thing a daily ritual is built on. Shown only when there is a
    // streak to show, and only on the daily board.
    if (mode === 'daily' && ps?.streak?.current > 0) {
      lines.push(['play.streak', 'amber', { days: ps.streak.current }]);
      if (ps.streak.best > ps.streak.current) lines.push(['play.streakBest', 'cyan', { days: ps.streak.best }]);
    }
    if (streamState && !finished) {
      if (streamState.status === 'ok') lines.push(['play.stream.ok', 'cyan', { moves: streamState.logged }]);
      else if (streamState.status === 'fast') lines.push(['play.stream.fast', 'amber']);
      else lines.push(['play.stream.lost', 'amber']);
    }
    if (!lines.length) return;
    prizeBox.appendChild(h('h4', {}, t('play.prize')));
    for (const [key, tone, vars] of lines) prizeBox.appendChild(h('div', { class: 'chip ' + tone, style: { marginBottom: '6px' } }, t(key, vars)));
  }
  renderPrizeHint();

  // ── Actions ───────────────────────────────────────────────────────────
  // On 4D+ the B face takes a plane (`B(XY)`), but the Rust parser reads any
  // token starting with `B(` as a mosaic block coordinate and rejects it. The
  // axis-letter spelling `Z-(XY)` is the same face move to both engines and
  // keeps its `'` / `2` modifier, so the history streams a token the server
  // accepts while the player still sees the familiar `B(XY)` label.
  function serverSafeToken(token) {
    if (puzzle.dim < 4 || engine.family !== 'hypercube') return token;
    if (!/^B\([A-Z]{2}\)['2]?$/.test(token)) return token;
    return 'Z-(' + token.slice(2);
  }
  function doToken(token, opts = {}) {
    if (finished || disposed) return false;
    if (blockIfRoomWaiting()) return false;
    // A solver walk is closed when the player takes the board back; the hint
    // guide only re-reads the board, so it stays open. A guide that was walking
    // itself, though, must stop the moment the player touches the board - they
    // took the puzzle back.
    if (coach && !opts.fromCoach) {
      if (coach.kind !== 'hint') stopCoach(false);
      else if (coach.auto) coach.auto = false;
    }
    let moves;
    try { moves = engine.parseToken(token); } catch (e) {
      toast(t('toast.error'), e.message || String(e), 'error');
      sound.error();
      return false;
    }
    let prev = state;
    let cur = state;
    for (const mv of moves) cur = engine.applyMove(cur, mv);
    const ms = opts.ms ?? animMs(moves.length > 1);
    renderer.animateMove(moves, prev, cur, ms, { fromAngle: opts.fromAngle || 0 });
    state = cur;
    const label = playerLabelOf({ token, label: opts.label || '' });
    history.push({ token: serverSafeToken(token), label });
    redoStack = [];
    if (!startedAt) startTimer();
    sound.move(history.length);
    refreshAll();
    markFirstRun('turn');
    announce(`${label}. ${boardSummary()}`);
    if (mode === 'room') scheduleRoomProgress();
    scheduleStream();
    if (engine.isSolved(state)) onSolved();
    return true;
  }
  // The tokens a hint actually asks for, in the order the board checked them:
  // one turn, a pair, or a three-move plan. Empty when the board has no answer.
  function hintTokens(nx) {
    if (!nx) return [];
    if (nx.turn) return [nx.turn];
    if (nx.pair) return [nx.pair.first, nx.pair.second];
    if (nx.plan && nx.plan.tokens) return nx.plan.tokens;
    return [];
  }
  // The gain the board verified for this hint: the turn's own gain, the pair's
  // or the plan's. Null when the board answered with a face and no move at all.
  function hintGain(nx) {
    if (!nx) return null;
    return nx.turn ? nx.gain : nx.pair ? nx.pair.gain : nx.plan ? nx.plan.gain : null;
  }
  // The hint in words, shared by the HUD chip and the guided walk so the two
  // surfaces can never describe the same board differently.
  function hintLine(nx) {
    if (!nx) return '';
    if (nx.turn) return t('play.hintFace', { face: nx.label, turn: nx.turn, away: String(nx.away) });
    if (nx.pair) return t('play.hintFacePair', { face: nx.label, first: nx.pair.first, second: nx.pair.second, gain: hintGainText(nx.pair.gain) });
    if (nx.plan) {
      // A three-move plan has its own sentence; the deeper search the learner
      // asks for on a quiet board answers four (or two), and the panel has to
      // name every move it is about to play, not the first three of four.
      if (nx.plan.tokens.length === 3) return t('play.hintFacePlan', { face: nx.label, first: nx.plan.tokens[0], second: nx.plan.tokens[1], third: nx.plan.tokens[2], gain: hintGainText(nx.plan.gain) });
      return t('play.hintFacePlanN', { face: nx.label, n: String(nx.plan.tokens.length), line: nx.plan.tokens.join(' → '), gain: hintGainText(nx.plan.gain) });
    }
    return t('play.hintFaceNone', { face: nx.label, away: String(nx.away) });
  }
  // What the hint promised: the net gain the board verified when it named the
  // turn, the pair or the plan. Null when the board answered with a face and no
  // move, so the caller has nothing to hold the board to.
  function hintPromise(nx) {
    const g = hintGain(nx);
    if (!g) return null;
    return { faces: g.faces || 0, settled: g.settled || 0 };
  }
  async function playHint() {
    if (finished || disposed || coach) return;
    const fp = engine.faceProgress(state);
    const nx = fp && fp.next;
    const toks = hintTokens(nx);
    if (!toks.length) return;
    const promised = hintPromise(nx);
    const before = fp ? { done: fp.done, settled: fp.settled } : null;
    await doMacro(toks);
    // The button played the board's own answer, so the board has to be asked
    // what it got out of it: a learner who pressed `Putar 3` saw three moves
    // land with no word on whether the promise held. Solving the board ends the
    // run and speaks its own line, so there is nothing left to report.
    if (finished || disposed || !before) return;
    const after = engine.faceProgress(state);
    if (!after) return;
    const got = { faces: after.done - before.done, settled: after.settled - before.settled };
    const kept = !promised || (got.faces >= promised.faces && got.settled >= promised.settled);
    announce(t(kept ? 'play.say.hintKept' : 'play.say.hintMissed', {
      n: String(toks.length),
      faces: String(after.done), total: String(after.faces),
      settled: String(after.settled),
    }));
  }
  function doMove(mv, opts = {}) {
    try {
      const token = engine.canonicalToken(mv);
      const label = engine.labelForMove(mv);
      doToken(token, { label, fromAngle: opts.fromAngle || 0 });
    } catch (e) { toast(t('toast.error'), e?.message || String(e), 'error'); }
  }
  async function doMacro(tokens, opts = {}) {
    if (blockIfRoomWaiting()) return;
    for (const tok of tokens) {
      if (finished || disposed) break;
      doToken(tok, { ms: animMs(false), fromCoach: !!opts.fromCoach });
      await sleep(Math.max(70, animMs(false)));
    }
  }

  // ── move stream ──────────────────────────────────────────────────────
  // The server keeps its own arrival clock for the moves it watches land, and only a
  // run it watched at a human pace can become a personal record. The whole history is
  // sent, so an undo simply shortens the server's log.
  //
  // Each move is flushed as it lands instead of waiting for 150 ms of quiet: the
  // server stamps every token in a request with that request's arrival time, so a
  // trailing debounce collapsed a quick run into one stamp at the end - a 2 s solve
  // with moves ~110 ms apart was judged an instant burst and lost its record, its
  // prize and its trial stars. Sending per move keeps the gaps the player really
  // played; the chain below keeps the requests in order.
  let streamLog = '';
  let streamChain = Promise.resolve();
  function streamPayload() { return JSON.stringify(history.map((x) => x.token)); }
  // Flushes go on the wire one at a time. The server truncates its log to the prefix
  // a request shares with what it already holds, so two overlapping flushes that
  // arrived out of order would hand it an older, shorter list last and wipe the
  // record of an honest run. Chaining them keeps the newest list the one the server
  // ends up holding, and `submitRun` awaits the same chain before it finishes.
  function flushStream() {
    if (mode === 'replay' || !session) return Promise.resolve();
    const payload = streamPayload();
    if (payload === streamLog) return streamChain;
    streamLog = payload;
    const sid = session.id;
    streamChain = streamChain.then(async () => {
      try {
        const res = await api.post('/sessions/' + sid + '/move', { moves: JSON.parse(payload) });
        if (disposed) return;
        const logged = res && typeof res.logged === 'number' ? res.logged : 0;
        streamState = { status: res && res.paced === false ? 'fast' : 'ok', logged };
        renderPrizeHint();
      } catch {
        if (streamLog === payload) streamLog = '';
        if (disposed) return;
        streamState = { status: 'lost', logged: 0 };
        renderPrizeHint();
      }
    });
    return streamChain;
  }
  function scheduleStream() {
    if (mode === 'replay' || !session || finished) return;
    flushStream();
  }

  function scheduleRoomProgress() {
    if (!room || roomTimer) return;
    roomTimer = setTimeout(async () => {
      roomTimer = null;
      if (disposed || finished) return;
      const m = engine.metrics(state);
      const pct = Math.round((m.in_place / Math.max(1, m.stickers)) * 100);
      try { await api.post('/rooms/' + room.id + '/progress', { progress: pct, moves: history.length }); } catch { /* ignore */ }
    }, 600);
  }

  function undo() {
    if (finished || mode === 'replay' || !history.length) return;
    if (blockIfRoomWaiting()) return;
    if (coach && coach.kind !== 'hint') stopCoach(false);
    else if (coach && coach.auto) coach.auto = false;
    redoStack.push(history.pop());
    state = rebuildState();
    renderer.setState(state);
    sound.click();
    refreshAll();
    announce(t('play.say.undo') + boardSummary());
    if (mode === 'room') scheduleRoomProgress();
    scheduleStream();
  }

  function rewindTo(index) {
    if (finished || mode === 'replay' || index < 0 || index >= history.length - 1) return;
    if (blockIfRoomWaiting()) return;
    if (coach && coach.kind !== 'hint') stopCoach(false);
    else if (coach && coach.auto) coach.auto = false;
    while (history.length > index + 1) redoStack.push(history.pop());
    state = rebuildState();
    renderer.setState(state);
    sound.click();
    refreshAll();
    announce(t('play.say.rewind', { n: history.length }) + boardSummary());
    if (mode === 'room') scheduleRoomProgress();
    scheduleStream();
  }

  function redo() {
    if (finished || mode === 'replay' || !redoStack.length) return;
    if (blockIfRoomWaiting()) return;
    if (coach && coach.kind !== 'hint') stopCoach(false);
    const item = redoStack.pop();
    let moves;
    try { moves = engine.parseToken(item.token); } catch { return; }
    let prev = state;
    let cur = state;
    for (const mv of moves) cur = engine.applyMove(cur, mv);
    renderer.animateMove(moves, prev, cur, animMs(moves.length > 1));
    state = cur;
    history.push(item);
    sound.move(history.length);
    refreshAll();
    announce(t('play.say.redo') + boardSummary());
    if (mode === 'room') scheduleRoomProgress();
    scheduleStream();
    if (engine.isSolved(state)) onSolved();
  }

  function resetLocal() {
    if (coach) stopCoach(false);
    streamLog = '';
    history = [];
    redoStack = [];
    state = applyScramble(engine.solvedState());
    renderer.setState(state);
    startedAt = null;
    finalMs = 0;
    resultMs = 0;
    stopTimer();
    resetInspection();
    timerEl.textContent = fmtTime(0);
    finished = false;
    assisted = false;
    burst.classList.add('hidden');
    refreshAll();
    announce(t('play.say.reset') + boardSummary());
    scheduleStream();
  }

  async function newSession(opts = {}) {
    if (mode === 'replay') return;
    const seq = ++sessionSeq;
    try {
      const res = await api.post('/sessions', body);
      if (disposed || seq !== sessionSeq) return;
      session = res.session;
      scramble = session.scramble || [];
      renderScramble();
      sessionDone = false;
      if (res.room) { updateRoom(res.room); room = res.room; }
      if (mode === 'room') {
        const key = roomRaceKey(latestRoom);
        boundRaceKey = latestRoom?.status === 'racing' && sessionRaceKey(session) === key ? key : null;
      }
      resetLocal();
      renderRoomLive();
      if (!opts.silent) toast(t('play.scramble'), scramble.length + ' ' + t('common.moves'), 'info', 2200);
    } catch (e) {
      if (seq === sessionSeq) toast(t('toast.error'), e.message, 'error');
    }
  }

  function ensureRaceBinding() {
    if (mode !== 'room' || disposed || bindingRace) return;
    if (!latestRoom || latestRoom.status !== 'racing') return;
    if (raceSessionBound()) return;
    bindingRace = true;
    newSession({ silent: true }).finally(() => { bindingRace = false; });
  }

  function reset() {
    if (mode === 'replay') { setReplayIndex(0); return; }
    if (sessionDone) newSession(); else resetLocal();
  }

  async function rematch() {
    if (!room) return;
    try {
      const res = await api.post('/rooms/' + room.id + '/rematch');
      updateRoom(res.room);
      lastRound = res.room.round || 0;
      await newSession();
      toast(t('play.rematchTitle'), t('play.rematchBody'), 'success');
    } catch (e) { toast(t('toast.error'), e?.message || String(e), 'error'); }
  }

  async function useSolver() {
    if (finished || mode === 'replay' || !session) return;
    if (blockIfRoomWaiting()) return;
    const btn = solverBtn;
    btn.disabled = true;
    toast(t('play.solving'), '', 'info', 2200);
    try {
      const res = await api.post('/sessions/' + session.id + '/solve', { moves: history.map((x) => x.token) });
      const sol = res.solution || [];
      if (!sol.length) { toast('Solver', t('play.alreadySolved'), 'info'); return; }
      assisted = true;
      for (const item of sol) {
        if (finished || disposed) break;
        await sleep(105);
        doToken(item.token, { ms: 85, label: item.label });
      }
    } catch (e) {
      toast(t('toast.error'), e.message || t('play.noSolver'), 'error');
      sound.error();
    } finally {
      btn.disabled = false;
    }
  }

  // ── Learn mode: follow the solver one step at a time ──────────────────
  function stopCoach(say = true) {
    if (!coach) return;
    coach = null;
    renderCoach();
    if (say) announce(t('play.coachStopped'));
  }
  async function startCoach() {
    if (finished || mode === 'replay' || coachBusy) return;
    if (blockIfRoomWaiting()) return;
    if (coach) { renderCoach(); return; }
    // A 4D+ board has no server solver, so the only walk the page can honestly
    // offer there is the board's own checked hint, re-read after every step.
    if (!puzzle.solver) { startHintCoach(); return; }
    if (!session) return;
    coachBusy = true;
    toast(t('play.solving'), '', 'info', 2200);
    try {
      const res = await api.post('/sessions/' + session.id + '/solve', { moves: history.map((x) => x.token) });
      const sol = res.solution || [];
      if (!sol.length) { toast(t('play.coachTitle'), t('play.alreadySolved'), 'info'); return; }
      assisted = true;
      coach = { items: sol, index: 0 };
      renderCoach();
      announce(t('play.coachSay', { i: 1, n: sol.length, move: sol[0].label || sol[0].token }));
    } catch (e) {
      toast(t('toast.error'), e.message || t('play.noSolver'), 'error');
      sound.error();
    } finally {
      coachBusy = false;
      renderCoach();
    }
  }
  // The guide a 4D+ learner gets: no server solver covers these worlds, so the
  // walk follows the same hint the HUD chip shows — one checked turn, a pair or
  // a three-move plan — and asks the board again after every step.
  function startHintCoach() {
    const fp = engine.faceProgress(state);
    if (!fp) return;
    if (engine.isSolved(state)) { toast(t('play.coachTitle'), t('play.alreadySolved'), 'info'); return; }
    coach = { kind: 'hint', applied: 0, items: null, index: 0, deep: null, searching: false };
    renderCoach();
    announce(hintLine(fp.next));
  }
  // What the guide is allowed to step on right now: the board's own hint, or -
  // when the board has none at three plies - the deeper plan the learner asked
  // for by name. The plan is kept with the state it was searched on, so a move
  // of any kind throws it away and the guide goes back to asking the board.
  function coachNext(fp) {
    const nx = fp && fp.next;
    if (!nx) return { nx: null, toks: [] };
    const deep = coach && coach.deep;
    if (!hintTokens(nx).length && deep && deep.plan && deep.state === state) {
      const withPlan = { ...nx, plan: deep.plan };
      return { nx: withPlan, toks: hintTokens(withPlan) };
    }
    return { nx, toks: hintTokens(nx) };
  }
  // The button the quiet guide gets: the board is not out of moves, it is out of
  // cheap ones. One more ply, budgeted, and only when asked - the search costs up
  // to half a second, which is too much to spend drawing a board.
  async function coachDeepSearch() {
    if (!coach || coach.kind !== 'hint' || coachBusy || finished || disposed) return;
    const fp = engine.faceProgress(state);
    if (!fp || !fp.next || hintTokens(fp.next).length) return;
    coachBusy = true;
    coach.searching = true;
    renderCoach();
    // Nothing may be painted while the search runs, so let the button show its
    // busy label first.
    await sleep(0);
    const plan = engine.deepTurnPlan(state);
    if (!coach || coach.kind !== 'hint') { coachBusy = false; return; }
    coachBusy = false;
    coach.searching = false;
    // A search that came back empty is remembered too: the panel only has to
    // ask once per board, and the answer is what unlocks the practice turn
    // below instead of offering the same search again.
    coach.deep = { state, plan: plan || null, empty: !plan };
    if (plan) {
      const shown = {
        ...fp.next,
        plan,
      };
      announce(t('play.ndCoachDeepSay', { line: hintLine(shown) }));
    } else {
      announce(t('play.ndCoachDeepNone'));
    }
    renderCoach();
  }
  // The bottom of the guide: the board has no turn, no pair, no three-move plan
  // and no four-move one either. Measured on stuck boards - quiet after a walk
  // and empty at four plies - the named face's own turn reopened the guide in
  // 38 of 38 cases, so that is what the panel offers. It makes no promise: it
  // is a plain practice turn the learner plays by hand, un-counted by the guide
  // and marked by nothing - it can leave the counts where they were, and on a
  // few 2^4 boards it even takes one backwards.
  async function coachOwnTurn() {
    if (!coach || coach.kind !== 'hint' || coachBusy || finished || disposed) return;
    const fp = engine.faceProgress(state);
    const nx = fp && fp.next;
    if (!nx || !nx.ownTurn || hintTokens(nx).length) return;
    coachBusy = true;
    renderCoach();
    await doMacro([nx.ownTurn], { fromCoach: true });
    coachBusy = false;
    if (!coach || coach.kind !== 'hint' || finished || disposed) return;
    coach.deep = null;
    renderCoach();
    announce(t('play.ndCoachOwnSay', { move: nx.ownTurn }));
  }
  // One guided step: the board is asked again, and the hinted tokens land.
  // Returns the counts the board is on after the step, or null when there was
  // nothing to play.
  async function coachHintStep() {
    const fp = engine.faceProgress(state);
    const toks = coachNext(fp).toks;
    if (!toks.length) return;
    coachBusy = true;
    renderCoach();
    await doMacro(toks, { fromCoach: true });
    coachBusy = false;
    if (!coach || finished || disposed) return;
    coach.applied += 1;
    renderCoach();
    const after = engine.faceProgress(state);
    if (after) {
      announce(t('play.ndCoachSay', {
        n: String(coach.applied),
        faces: String(after.done), total: String(after.faces),
        settled: String(after.settled),
      }));
    }
  }
  // A 4D+ learner had to press `Terapkan langkah berikutnya` thirty times to see
  // where the board was going. The same walk now runs itself: every pass asks
  // the board for its checked hint again and plays it, so the guide is still the
  // board's own answer at every step - no solver, nothing marked. It stops when
  // the board is solved, when the board has no checked move left (the counts are
  // frozen there, which the panel says), when the learner takes the board back,
  // or at ND_WALK_STEPS so a walk can never run away. The same button stops it:
  // the loop reads `coach.auto` on every pass.
  const ND_WALK_STEPS = 80;
  // Why the walk still stops on the first plateau instead of breaking out of it
  // on its own: an experimental version took the panel's way out here (one ply
  // deeper, then the named face's practice turn, six plateaus per walk).
  // Measured over 12 scrambled boards per family, that walk played 4.2-5.4
  // practice turns and 0.6-1.8 deeper searches more and ended on exactly the
  // same board: identical one-colour faces, identical settled faces and
  // identical misplaced stickers on the 2⁴ (36.3), 3³ (28.7), 3⁴ (135.8) and
  // 2⁵ (100.3). It only made the counter longer. So the walk stops, says the
  // counts are frozen, and leaves the way out to the learner: the panel offers
  // both buttons (deep search, then the practice turn) and the learner presses.
  async function coachHintAuto() {
    if (!coach || coach.kind !== 'hint') return;
    if (coach.auto) { coach.auto = false; return; }
    if (coachBusy || finished || disposed) return;
    coach.auto = true;
    coachBusy = true;
    renderCoach();
    let why = 'limit';
    for (let i = 0; i < ND_WALK_STEPS; i++) {
      if (!coach || coach.kind !== 'hint' || !coach.auto) { why = 'manual'; break; }
      if (finished || disposed) { why = 'done'; break; }
      const fp = engine.faceProgress(state);
      const toks = coachNext(fp).toks;
      if (!toks.length) { why = 'quiet'; break; }
      await doMacro(toks, { fromCoach: true });
      if (!coach || coach.kind !== 'hint') { why = 'manual'; break; }
      coach.applied += 1;
      renderCoach();
      const after = engine.faceProgress(state);
      // A solved board speaks its own line, so the step does not talk over it.
      if (after && !finished && !disposed) {
        announce(t('play.ndCoachSay', {
          n: String(coach.applied),
          faces: String(after.done), total: String(after.faces),
          settled: String(after.settled),
        }));
      }
      if (finished || disposed) { why = 'done'; break; }
      await sleep(120);
    }
    if (coach && coach.kind === 'hint') {
      coach.auto = false;
      coachBusy = false;
      renderCoach();
      if (why === 'quiet' && !finished && !disposed) announce(t('play.ndCoachQuiet'));
    } else {
      coachBusy = false;
    }
  }
  async function coachStep() {
    if (!coach || coachBusy || finished) return;
    if (coach.kind === 'hint') { await coachHintStep(); return; }
    const item = coach.items[coach.index];
    if (!item) return;
    coachBusy = true;
    renderCoach();
    const ok = doToken(item.token, { ms: 160, label: item.label, fromCoach: true });
    coachBusy = false;
    if (!ok) { renderCoach(); return; }
    if (coach && coach.index < coach.items.length) coach.index += 1;
    renderCoach();
    const next = coach?.items[coach.index];
    announce(`${item.label || item.token}. ${boardSummary()}` + (next ? ' ' + t('play.coachSay', { i: coach.index + 1, n: coach.items.length, move: next.label || next.token }) : ''));
  }
  function renderCoach() {
    clear(coachBox);
    if (!coach) { coachBox.classList.add('hidden'); return; }
    coachBox.classList.remove('hidden');
    coachBox.appendChild(h('h4', {}, t('play.coachTitle')));
    if (coach.kind === 'hint') {
      const fp = engine.faceProgress(state);
      const picked = coachNext(fp);
      const nx = picked.nx;
      const toks = picked.toks;
      coachBox.appendChild(h('p', { class: 'small muted', style: { margin: '4px 0' } }, t('play.ndCoachIntro')));
      coachBox.appendChild(h('div', { class: 'small', 'data-coach': 'progress' }, t('play.ndCoachProgress', {
        n: String(coach.applied),
        faces: String(fp ? fp.done : 0), total: String(fp ? fp.faces : 0), settled: String(fp ? fp.settled : 0),
      })));
      if (engine.isSolved(state)) {
        coachBox.appendChild(h('div', { class: 'small', role: 'status' }, t('play.coachDone')));
      } else if (toks.length) {
        coachBox.appendChild(h('div', { class: 'coach-move', 'data-coach': 'next' }, hintLine(nx)));
        const applyBtn = h('button', { class: 'btn btn-sm btn-primary', 'aria-label': t('play.coachApply'), onClick: () => coachStep() }, t('play.coachApply'));
        applyBtn.disabled = coachBusy;
        coachBox.appendChild(applyBtn);
        // Walking the guide by hand is thirty clicks on a 4D board; the same
        // walk runs itself, and the button turns into its own stop control.
        const autoLabel = coach.auto ? t('play.ndCoachAutoStop') : t('play.ndCoachAuto');
        coachBox.appendChild(h('button', {
          class: 'btn btn-sm btn-ghost', 'data-coach': 'auto',
          'aria-label': autoLabel, 'aria-pressed': coach.auto ? 'true' : 'false',
          onClick: () => coachHintAuto(),
        }, autoLabel));
      } else {
        coachBox.appendChild(h('div', { class: 'small muted' }, hintLine(nx)));
        // Quiet is where every guided walk ends, so it is also where the learner
        // needs a way out: ask the board one ply deeper, by hand, and when that
        // is empty too, offer the named face's own turn as a practice turn.
        const deep = coach.deep;
        if (deep && deep.empty && deep.state === state && nx.ownTurn) {
          const ownLabel = t('play.ndCoachOwn', { face: nx.label });
          const ownBtn = h('button', {
            class: 'btn btn-sm btn-ghost', 'data-coach': 'own',
            'aria-label': ownLabel,
            onClick: () => coachOwnTurn(),
          }, ownLabel);
          ownBtn.disabled = coachBusy;
          coachBox.appendChild(ownBtn);
        } else {
          const deepBtn = h('button', {
            class: 'btn btn-sm btn-ghost', 'data-coach': 'deep',
            'aria-label': t('play.ndCoachDeep'),
            onClick: () => coachDeepSearch(),
          }, coach.searching ? t('play.ndCoachDeepBusy') : t('play.ndCoachDeep'));
          deepBtn.disabled = coachBusy;
          coachBox.appendChild(deepBtn);
        }
      }
      coachBox.appendChild(h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': t('play.coachExit'), onClick: () => stopCoach() }, t('play.coachExit')));
      return;
    }
    const n = coach.items.length;
    const i = coach.index;
    coachBox.appendChild(h('p', { class: 'small muted', style: { margin: '4px 0' } }, t('play.coachIntro')));
    if (i >= n) {
      coachBox.appendChild(h('div', { class: 'small', role: 'status' }, t('play.coachDone')));
    } else {
      const item = coach.items[i];
      const move = item.label || item.token;
      coachBox.appendChild(h('div', { class: 'small' }, t('play.coachStep', { i: i + 1, n })));
      coachBox.appendChild(h('div', { class: 'coach-move' }, t('play.coachNextMove', { move })));
      const applyBtn = h('button', { class: 'btn btn-sm btn-primary', 'aria-label': t('play.coachApply'), onClick: () => coachStep() }, t('play.coachApply'));
      applyBtn.disabled = coachBusy;
      coachBox.appendChild(applyBtn);
    }
    coachBox.appendChild(h('button', { class: 'btn btn-sm btn-ghost', 'aria-label': t('play.coachExit'), onClick: () => stopCoach() }, t('play.coachExit')));
  }

  async function share() {
    const url = location.origin + '/#/play/' + puzzle.id;
    let text = 'RUBHYSANT — ' + L(puzzle, 'name') + ' (' + puzzle.dim + 'D · ' + puzzle.size_label + ') ' + url;
    const shareMs = resultMs || finalMs;
    if (finished && shareMs > 0 && mode !== 'replay') {
      text = t('play.shareResult', {
        name: L(puzzle, 'name'), dim: String(puzzle.dim), size: puzzle.size_label,
        time: fmtTime(shareMs), moves: String(history.length), tps: tpsFor(shareMs), url,
      }) + (assisted ? t('play.shareAssisted') : '');
    }
    const ok = await copyText(text);
    toast(ok ? t('toast.copied') : t('play.share'), text, ok ? 'success' : 'info');
  }

  function onSolved() {
    if (finished) return;
    finished = true;
    if (coach) { if (coach.items) coach.index = coach.items.length; renderCoach(); }
    stopTimer();
    stopInspectionTimer();
    const timeMs = elapsed() + inspectionPenaltyMs;
    finalMs = timeMs;
    timerEl.textContent = fmtTime(timeMs);
    updateTps();
    sound.solved();
    announce(t('play.say.solved', { time: fmtTime(timeMs), moves: history.length }));
    if (mode === 'replay') return;
    markFirstRun('solve');
    burst.classList.remove('hidden');
    burst.querySelector('p').textContent = fmtTime(timeMs) + ' · ' + history.length + ' ' + t('common.moves');
    submitRun(timeMs);
  }

  async function submitRun(timeMs) {
    try {
      // The last moves have to be on the wire before the finish, or the server has
      // no arrival clock for them and the run cannot become a record.
      await flushStream();
      const res = await api.post('/sessions/' + session.id + '/complete', {
        moves: history.map((x) => x.token),
        elapsed_ms: Math.max(1, timeMs),
        assisted,
      });
      sessionDone = true;
      // The server decides whether the run was solver-assisted; mirror its verdict
      // so the result card never claims a clean run the server does not agree with.
      if (res.run && res.run.assisted) assisted = true;
      app.toastRewards(res);
      if (res.user) { app.me.user = res.user; app.user = res.user; }
      if (res.season) app.me.season = res.season;
      renderBestTarget();
      app.updateChrome();
      // The run just spent the prize, so re-read the rules from /api/me
      // instead of repeating the hint this board was dealt with.
      app.refreshMe().then(() => renderPrizeHint(false)).catch(() => {});
      if (mode === 'room' && room) {
        try {
          const rr = await api.get('/rooms');
          const cur = (rr.rooms || []).find((x) => x.id === room.id);
          if (cur) { updateRoom(cur); renderRoomLive(); }
        } catch { /* ignore */ }
      }
      // One clock on the card: the one the server stored the run under. A
      // completion clamps a claim to the wall clock it saw, so the page's own
      // stopwatch can print a number the run was never written with - and the
      // record line next to it was already the server's.
      const shownMs = res.run && Number.isFinite(res.run.time_ms) ? res.run.time_ms : timeMs;
      resultMs = shownMs;
      showResult(res, shownMs);
      const rw = res.rewards || {};
      const pb = res.personal_best || null;
      // The distance to a record the run did not beat is the server's number:
      // it stores both the record and the elapsed it judged the run by, while
      // this page only has its own stopwatch.
      const pbMissed = pb && !pb.improved && res.recorded && pb.time_ms && pb.gap_ms > 0;
      // Where the run landed on the board it is allowed to appear on, as the
      // server read it: a player who sets a record is making a competitive
      // claim, so the standing is spoken with the rest of the result instead of
      // waiting on another page.
      const lp = boardPlace(res);
      // A beaten record is the one line a player carries away from a solve, so
      // it is spoken with the rest of the result, not left in the modal.
      announce(t('play.say.result', { time: fmtTime(shownMs), moves: history.length, xp: rw.xp || 0, credits: rw.credits || 0 })
        + (pb && pb.improved ? t('play.say.newBest', { time: fmtTime(pb.time_ms ?? timeMs) })
          : pbMissed ? t('play.say.recordMissed', { time: fmtTime(pb.time_ms), gap: fmtTime(pb.gap_ms) }) : '')
        + (lp ? t('play.say.boardPlace', { rank: lp.rank, total: lp.total }) : ''));
    } catch (e) {
      toast(t('toast.error'), e.message || t('play.runRejected'), 'error');
      sound.error();
    }
  }

  // The standing the completion reported: `{ rank, total }` only when the run
  // recorded (an assisted, unpaced or practice run holds no row). The server
  // reads it from the same board `GET /api/leaderboards` serves, so the card and
  // the Ladder can never disagree.
  function boardPlace(res) {
    const lp = res && res.leaderboard_place;
    if (!lp || !lp.rank || !lp.total) return null;
    return { rank: lp.rank, total: lp.total };
  }

  function showResult(res, timeMs) {
    const rw = res.rewards || {};
    const tp = res.trial_progress;
    const ep = res.event_progress;
    const xp2 = res.expedition_progress;
    const dp = res.daily_progress;
    const rp = res.room_progress;
    const fp = res.free_progress;
    const pb = res.personal_best || null;
    const parts = [];
    parts.push('<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
      '<span class="chip cyan">' + fmtTime(timeMs) + '</span>' +
      '<span class="chip">' + history.length + ' ' + t('common.moves') + '</span>' +
      '<span class="chip" data-result="tps">' + tpsFor(timeMs) + ' TPS</span>' +
      (assisted ? '<span class="chip amber">' + t('play.assisted') + '</span>' : '') +
      (res.paced === false ? '<span class="chip amber">' + t('play.notPaced') + '</span>' : '') +
      (res.witnessed === false ? '<span class="chip amber">' + t('play.notWitnessed') + '</span>' : '') +
      (res.custom_board ? '<span class="chip">' + t('play.practiceBoard') + '</span>' : '') +
      (tp ? '<span class="stars" style="font-size:16px">' + starsHtml(tp.stars) + '</span>' : '') +
      (tp && tp.counted === false ? '<span class="chip">' + t('play.notRecorded') + '</span>' : '') +
      (dp && dp.stale_day ? '<span class="chip amber">' + t('play.staleDay') + '</span>' : '') +
      (dp && dp.prize_paid === false && !dp.stale_day ? '<span class="chip">' + t(dp.counted ? 'play.dailyRepeat' : 'play.notRecorded') + '</span>' : '') +
      (ep && ep.stale_event ? '<span class="chip amber">' + t('play.staleEvent') + '</span>' : '') +
      (ep && ep.counted === false && !ep.stale_event ? '<span class="chip">' + t('play.notRecorded') + '</span>' : '') +
      (xp2 && xp2.counted === false ? '<span class="chip">' + t('play.notRecorded') + '</span>' : '') +
      (fp && fp.prize_paid === false ? '<span class="chip">' + t(fp.counted ? 'play.freeRepeat' : 'play.notRecorded') + '</span>' : '') +
      (rp && rp.prize_paid === false ? '<span class="chip">' + t(rp.counted ? 'play.raceRepeat' : 'play.notRecorded') + '</span>' : '') +
      (pb && pb.improved ? '<span class="chip green">' + t('play.newBest') + '</span>' : '') +
      '</div>');
    // The number the player just beat belongs next to the new one, otherwise a
    // record reads the same as any other time on the card.
    if (pb && pb.improved) {
      parts.push('<p style="color:var(--green);margin:0 0 10px">'
        + esc(pb.previous_ms ? t('play.newBestPrev', { time: fmtTime(pb.previous_ms) }) : t('play.newBestFirst'))
        + '</p>');
    } else if (pb && !pb.improved && res.recorded && pb.time_ms && pb.gap_ms > 0) {
      parts.push('<p style="margin:0 0 10px" data-pb="gap">'
        + esc(t('play.recordMissed', { time: fmtTime(pb.time_ms), gap: fmtTime(pb.gap_ms) }))
        + '</p>');
    }
    // A record is a competitive claim, so the card says where the run landed on
    // the board the server put it on.
    const place = boardPlace(res);
    if (place) {
      parts.push('<p class="small muted" style="margin:0 0 10px" data-board="place">'
        + esc(t('play.boardPlace', { rank: place.rank, total: place.total, puzzle: puzzle.name }))
        + '</p>');
    }
    parts.push('<div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin:0 0 12px">' +
      '<div class="stat-card"><b>+' + (rw.xp || 0) + '</b><small>XP</small></div>' +
      '<div class="stat-card"><b>+' + (rw.credits || 0) + '</b><small>' + t('common.credits') + '</small></div>' +
      '<div class="stat-card"><b>Lv ' + (rw.level || app.user?.level || 1) + '</b><small>' + esc(rankText(rw) || rankText(app.user || {})) + '</small></div>' +
      '</div>');
    if (rw.level_up) parts.push('<p style="color:var(--green);margin:0 0 10px">' + t('play.levelUp') + '<b>' + esc(rankText(rw)) + '</b></p>');
    for (const a of res.achievements || []) {
      parts.push('<div class="notif-item unread" style="margin-bottom:6px"><b>🏆 ' + esc(L(a, 'name')) + '</b><small>' + esc(L(a, 'desc')) + ' (+' + a.xp + ' XP)</small></div>');
    }
    if (mode === 'room' && latestRoom) {
      const members = orderRoomMembers(latestRoom.members, latestRoom.ranking);
      parts.push('<div class="eyebrow" style="margin:12px 0 6px">' + t('play.roomStandings') + '</div><div class="room-results">' +
        members.map((m, i) => '<div class="room-result ' + (m.user_id === app.user?.id ? 'me' : '') + (m.assisted ? ' assisted' : '') + (m.paced === false ? ' unpaced' : '') + '"><span class="rr-rank">#' + (i + 1) + '</span><b>' + esc(m.name) + (m.assisted ? ' <span class="rr-tag">solver</span>' : '') + (m.left ? ' <span class="rr-tag">' + esc(t('room.left').trim()) + '</span>' : '') + (paceTag(m) ? ' <span class="rr-tag">' + esc(paceTag(m)) + '</span>' : '') + '</b><span class="mono">' + (m.finished ? fmtTime(m.time_ms) : (m.progress || 0) + '%') + '</span></div>').join('') +
        '</div>');
      const solverNames = (latestRoom.round_solver_names?.length
        ? latestRoom.round_solver_names
        : (latestRoom.round_solver || []).map((id) => (latestRoom.members || []).find((m) => m.user_id === id)?.name || id));
      if (solverNames.length) {
        parts.push('<div class="small muted" style="margin:6px 0 0">' + t('play.solverAudit') + ': ' + esc(solverNames.join(', ')) + ' · ' + t('play.round') + ' ' + (latestRoom.round || 1) + '</div>');
      }
    }
    const actions = [];
    if (mode === 'room' && room) {
      if (latestRoom?.host_id === app.user?.id) actions.push({ label: 'Rematch', kind: 'btn-primary', onClick: (close) => { close(); rematch(); } });
      else actions.push({ label: t('play.playAgain'), kind: 'btn-primary', onClick: (close) => { close(); newSession(); } });
      actions.push({ label: t('play.backToArena'), kind: '', onClick: (close) => { close(); app.go('#/arena?tab=rooms'); } });
      actions.push({ label: t('common.close'), kind: 'btn-ghost', onClick: (close) => close() });
    } else {
      if (mode === 'trial' && trial) {
        const next = (app.catalog?.trials || []).find((x) => x.requires?.includes(trial.id));
        if (next) actions.push({ label: t('play.nextTrial'), kind: 'btn-primary', onClick: (close) => { close(); app.go('#/play/' + next.puzzle_id + '?mode=trial&trial=' + next.id); } });
      }
      actions.push({ label: t('play.playAgain'), kind: mode === 'trial' ? '' : 'btn-primary', onClick: (close) => { close(); newSession(); } });
      actions.push({ label: t('play.share'), kind: 'btn-ghost', onClick: () => { share(); } });
      actions.push({ label: t('common.close'), kind: 'btn-ghost', onClick: (close) => close() });
    }
    openModal({ title: t('play.solved'), body: parts.join(''), actions });
  }

  // ── Replay controls ───────────────────────────────────────────────────
  let replayIdx = 0;
  let replayPlaying = false;
  let replayTimer = null;
  let replaySpeed = 520;
  let progressEl = null;
  let stepLabel = null;
  let playBtn = null;
  function syncReplaySlider() {
    if (progressEl) {
      progressEl.value = String(replayIdx);
      progressEl.setAttribute('aria-valuetext', t('play.coachStep', { i: replayIdx, n: solution.length }));
    }
    if (stepLabel) stepLabel.textContent = replayIdx + '/' + solution.length;
  }

  function setReplayIndex(idx) {
    replayIdx = Math.max(0, Math.min(solution.length, idx));
    let s = applyScramble(engine.solvedState());
    for (let i = 0; i < replayIdx; i++) for (const mv of movesOf(solution[i])) s = engine.applyMove(s, mv);
    state = s;
    renderer.setState(s);
    updateTelemetry();
    updateStatus();
    syncReplaySlider();
  }
  function stopReplay() {
    replayPlaying = false;
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    if (playBtn) { playBtn.innerHTML = icon('play') + '<span>' + esc(t('play.replayPlay')) + '</span>'; }
  }
  function stepReplay() {
    if (replayIdx >= solution.length) { stopReplay(); return; }
    const item = solution[replayIdx];
    const mvs = movesOf(item);
    let prev = state;
    let cur = state;
    for (const mv of mvs) cur = engine.applyMove(cur, mv);
    renderer.animateMove(mvs, prev, cur, Math.min(360, replaySpeed));
    state = cur;
    replayIdx++;
    updateTelemetry();
    updateStatus();
    syncReplaySlider();
    if (replayIdx >= solution.length) { stopReplay(); sound.solved(); }
  }
  function toggleReplay() {
    if (replayPlaying) { stopReplay(); return; }
    if (replayIdx >= solution.length) setReplayIndex(0);
    replayPlaying = true;
    if (playBtn) playBtn.innerHTML = icon('pause') + '<span>' + esc(t('play.replayPause')) + '</span>';
    replayTimer = setInterval(stepReplay, replaySpeed);
  }

  // ── Bottom HUD actions ────────────────────────────────────────────────
  let solverBtn;
  if (mode === 'replay') {
    clear(hudBottom);
    progressEl = h('input', { type: 'range', min: '0', max: String(solution.length), step: '1', value: '0', 'aria-label': t('play.replayPos'), onInput: () => { stopReplay(); setReplayIndex(parseInt(progressEl.value, 10) || 0); } });
    stepLabel = h('span', { class: 'mono small muted' }, '0/' + solution.length);
    playBtn = h('button', { class: 'btn btn-primary btn-sm', onClick: toggleReplay, html: icon('play') + '<span>' + esc(t('play.replayPlay')) + '</span>' });
    const backBtn = h('button', { class: 'btn btn-sm', 'aria-label': t('play.prevStep'), onClick: () => { stopReplay(); setReplayIndex(replayIdx - 1); } }, '◀');
    const fwdBtn = h('button', { class: 'btn btn-sm', 'aria-label': t('play.nextStep'), onClick: () => { stopReplay(); stepReplay(); } }, '▶');
    const speedSel = h('select', { style: { width: '84px' }, 'aria-label': t('play.replaySpeed'), onChange: () => { replaySpeed = parseInt(speedSel.value, 10); if (replayPlaying) { stopReplay(); toggleReplay(); } } },
      h('option', { value: '900' }, '0.5×'), h('option', { value: '520', selected: true }, '1×'), h('option', { value: '220' }, '2×'));
    hudBottom.appendChild(h('div', { class: 'move-console', style: { gap: '10px' } }, playBtn, backBtn, fwdBtn, progressEl, stepLabel, speedSel));
    setReplayIndex(0);
  } else {
    const scrambleBtn = h('button', { class: 'btn btn-sm', onClick: () => { sound.click(); markFirstRun('scramble'); newSession(); } }, icon('shuffle') + '<span>' + t('play.scramble') + '</span>');
    const undoBtn = h('button', { class: 'btn btn-sm', onClick: undo }, icon('undo') + '<span>' + t('play.undo') + '</span>');
    const resetBtn = h('button', { class: 'btn btn-sm', onClick: reset }, icon('reset') + '<span>' + t('play.reset') + '</span>');
    solverBtn = h('button', { class: 'btn btn-sm btn-soft', onClick: useSolver }, icon('solve') + '<span>' + t('play.solve') + '</span>');
    const coachBtn = h('button', { class: 'btn btn-sm btn-soft', 'aria-label': t('play.coach'), onClick: () => { sound.click(); startCoach(); } }, icon('book') + '<span>' + t('play.coach') + '</span>');
    inspectBtn = h('button', { class: 'btn btn-sm btn-ghost', 'data-inspection-start': '1', title: t('play.inspectAria'), 'aria-label': t('play.inspectAria'), onClick: startInspection }, t('play.inspect'));
    inspectCancelBtn = h('button', { class: 'btn btn-sm btn-ghost hidden', 'data-inspection-cancel': '1', title: t('play.inspectCancelAria'), 'aria-label': t('play.inspectCancelAria'), onClick: () => { if (cancelInspection()) sound.click(); } }, t('play.inspectCancel'));
    const shareBtn = h('button', { class: 'btn btn-sm', onClick: share }, icon('share') + '<span>' + t('play.share') + '</span>');
    const setBtn = h('button', { class: 'btn btn-sm btn-ghost', title: t('play.settingsAria'), 'aria-label': t('play.settingsAria'), onClick: () => openSettingsModal('physics') }, icon('settings'));
    const keyBtn = h('button', { class: 'btn btn-sm btn-ghost', title: t('play.shortcutsTitle'), 'aria-label': t('play.shortcutsAria'), onClick: () => openShortcutsModal() }, icon('keyboard'));
    // A 4D+ board asks for a lens plane, an A-face and a projected view before it
    // asks for a move, and the solver does not cover these worlds - so the page a
    // new player needs is here, beside the console, instead of nowhere.
    const ndGuideBtn = h('button', { class: 'btn btn-sm btn-ghost', title: t('play.ndGuideAria'), 'aria-label': t('play.ndGuideAria'), onClick: () => { sound.click(); openNdimGuideModal(puzzle, engine.faceProgress(state), { onStart: () => startCoach() }); } }, icon('book') + '<span>' + t('play.ndGuide') + '</span>');
    tourBtn = h('button', { class: 'btn btn-sm btn-ghost', 'data-play-tour-open': '1', title: t('tour.openAria'), 'aria-label': t('tour.openAria'), onClick: () => startTour(0) }, icon('book') + '<span>' + t('tour.open') + '</span>');
    if (mode === 'free') actionsBox.appendChild(scrambleBtn);
    actionsBox.appendChild(inspectBtn);
    actionsBox.appendChild(inspectCancelBtn);
    actionsBox.appendChild(undoBtn);
    actionsBox.appendChild(resetBtn);
    if (puzzle.solver) actionsBox.appendChild(solverBtn);
    // Belajar stays on every board with faces to read: a 4D+ board has no
    // server solver, so its guide walks the checked hint instead.
    if (puzzle.solver || engine.family !== 'mosaic') actionsBox.appendChild(coachBtn);
    actionsBox.appendChild(shareBtn);
    if (puzzle.dim >= 4) actionsBox.appendChild(ndGuideBtn);
    actionsBox.appendChild(tourBtn);
    actionsBox.appendChild(setBtn);
    actionsBox.appendChild(keyBtn);
  }

  function normalizeConsoleToken(tok) {
    if (!tok) return tok;
    if (tok.includes('@')) return tok.toUpperCase();
    let out = tok.replace(/^([0-9]*)([a-z])/, (_, n, c) => n + c.toUpperCase());
    out = out.replace(/\(([a-z]+)\)/i, (_, p) => '(' + p.toUpperCase() + ')');
    return out;
  }
  function expandFaceToken(tok) {
    if (puzzle.dim < 4 || engine.family !== 'hypercube') return tok;
    const m = /^([RLUDFBAK])(['2]?)$/.exec(tok);
    if (!m) return tok;
    const [axis] = FACE_MAP[m[1]];
    if (axis >= engine.dim) return tok;
    const [b, c] = engine.defaultPlaneForFace(axis);
    return m[1] + '(' + axisLetter(b) + axisLetter(c) + ')' + m[2];
  }
  consoleInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      if (!consoleHistory.length) return;
      e.preventDefault();
      if (consoleCursor === consoleHistory.length) consoleDraft = consoleInput.value;
      if (consoleCursor > 0) consoleCursor -= 1;
      consoleInput.value = consoleHistory[consoleCursor];
      return;
    }
    if (e.key === 'ArrowDown') {
      if (!consoleHistory.length) return;
      e.preventDefault();
      if (consoleCursor < consoleHistory.length) consoleCursor += 1;
      consoleInput.value = consoleCursor === consoleHistory.length ? consoleDraft : consoleHistory[consoleCursor];
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = consoleInput.value.trim();
    if (!raw) return;
    // A line copied out of another board's library names that board in a `#`
    // comment. Playing it here would push a plane token into a 3x3 and leave the
    // board half turned, so the console says which board it belongs to instead.
    const wrongTag = boardTagError(raw);
    if (wrongTag) {
      toast(t('play.algWrongBoard', wrongTag), t('play.algWrongBoardSay', wrongTag), 'warn');
      sound.error();
      return;
    }
    consoleInput.value = '';
    if (consoleHistory[consoleHistory.length - 1] !== raw) consoleHistory.push(raw);
    consoleCursor = consoleHistory.length;
    consoleDraft = '';
    let tokens;
    try { tokens = expandConsoleTokens(raw); } catch (err) {
      // notation.js throws a key (NOTATION_ERRORS) rather than a sentence, so a
      // half-typed group answers in the player's own language like the rest of
      // the Play Lab instead of a fixed Indonesian line.
      toast(t('toast.error'), err.code ? t(err.code, err.vars) : (err.message || String(err)), 'error');
      sound.error();
      return;
    }
    const histBefore = history.length;
    for (const tok of tokens) {
      if (/^[xyzXYZ]('|2)?$/.test(tok) && engine.family === 'hypercube') {
        const axis = { x: 0, y: 1, z: 2 }[tok[0].toLowerCase()];
        const dir = tok.includes("'") ? -1 : 1;
        renderer.rotateView(axis, dir);
        if (tok.includes('2')) renderer.rotateView(axis, dir);
        continue;
      }
      if (!doToken(expandFaceToken(normalizeConsoleToken(tok)))) break;
    }
    // What the console entry actually turned into, so "Simpan algoritma" keeps
    // the sequence just played rather than the whole solve it was part of.
    lastConsoleTokens = history.length > histBefore ? history.slice(histBefore).map((x) => x.token) : [];
  });

  // ── Keyboard shortcuts ────────────────────────────────────────────────
  function onKeyDown(e) {
    if (e.defaultPrevented) return;
    const tgt = e.target;
    const typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable);
    if (document.getElementById('modal-root')?.firstChild) return;
    if (tourOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeTour(true); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); nextTour(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (tourIndex > 0) { tourIndex -= 1; renderTour(); } return; }
    }
    if (typing) return;
    const onControl = !!(tgt && (tgt.tagName === 'BUTTON' || tgt.tagName === 'A' || tgt.tagName === 'SUMMARY' || tgt.getAttribute?.('role') === 'button'));
    const key = e.key;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && lower === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && lower === 'y') { e.preventDefault(); redo(); return; }
    if (key === '?' || (lower === 'h' && !mod)) { e.preventDefault(); openShortcutsModal(); return; }
    if (key === ' ') { if (onControl) return; e.preventDefault(); toggleAuto(); return; }
    if (key === 'Enter') { if (onControl) return; e.preventDefault(); consoleInput.focus(); return; }
    if (key === 'Escape') {
      if (cancelInspection()) { e.preventDefault(); return; }
      consoleInput.blur();
      return;
    }
    if (key === 'Home') { e.preventDefault(); if (e.shiftKey) { if (engine.dim >= 4) resetLens(); } else resetCamera(); return; }
    if (key === 'ArrowLeft') { e.preventDefault(); renderer.rotateView(1, -1); return; }
    if (key === 'ArrowRight') { e.preventDefault(); renderer.rotateView(1, 1); return; }
    if (key === 'ArrowUp') { e.preventDefault(); renderer.rotateView(0, -1); return; }
    if (key === 'ArrowDown') { e.preventDefault(); renderer.rotateView(0, 1); return; }
    if (key === '[' || key === ']') { e.preventDefault(); rotateLens(key === '[' ? -0.2 : 0.2); return; }
    if (key === '+' || key === '=') { e.preventDefault(); renderer.zoom(0.9); return; }
    if (key === '-' || key === '_') { e.preventDefault(); renderer.zoom(1.1); return; }
    if (mod) return;
    if (lower === 'n' && mode === 'free') { e.preventDefault(); newSession(); return; }
    if (lower === 'i' && mode !== 'replay') { e.preventDefault(); if (inspectionActive) cancelInspection(); else startInspection(); return; }
    if (lower === '0') { e.preventDefault(); reset(); return; }
    if ((lower === 'x' || lower === 'y' || lower === 'z') && engine.family === 'hypercube') {
      e.preventDefault();
      renderer.rotateView({ x: 0, y: 1, z: 2 }[lower], e.shiftKey ? -1 : 1);
      return;
    }
    if (lower === 'w' && !e.altKey) {
      e.preventDefault();
      widePending = true;
      clearTimeout(wideTimer);
      wideTimer = setTimeout(() => { widePending = false; }, 1800);
      toast(t('play.wideMoveTitle'), t('play.wideMoveBody'), 'info', 1800);
      return;
    }
    if ((lower === 'm' || lower === 'e' || lower === 's') && puzzle.dim === 3 && engine.family === 'hypercube') {
      e.preventDefault();
      doToken(lower.toUpperCase() + (e.shiftKey ? "'" : e.altKey ? '2' : ''));
      return;
    }
    const faces = { r: 'R', l: 'L', u: 'U', d: 'D', f: 'F', b: 'B', a: 'A', k: 'K' };
    if (faces[lower]) {
      e.preventDefault();
      const face = faces[lower];
      const modS = e.shiftKey ? "'" : e.altKey ? '2' : '';
      let tok;
      if (widePending && puzzle.dim === 3 && engine.family === 'hypercube') {
        tok = face + 'w' + modS;
        widePending = false;
        clearTimeout(wideTimer);
      } else if (puzzle.dim === 3) {
        tok = face + modS;
      } else {
        const [axis] = FACE_MAP[face];
        if (axis >= engine.dim) { toast(t('play.faceUnavailable'), t('play.thisPuzzleDim', { dim: engine.dim }), 'error'); return; }
        const [b, c] = engine.defaultPlaneForFace(axis);
        tok = face + '(' + axisLetter(b) + axisLetter(c) + ')' + modS;
      }
      doToken(tok);
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // ── Room live updates ─────────────────────────────────────────────────
  let offRoom = null;
  let offRoomChat = null;
  if (mode === 'room' && room) {
    offRoom = app.on('room', (r) => {
      if (!r || !room || r.id !== room.id) return;
      updateRoom(r);
      if ((r.round || 0) !== lastRound) {
        lastRound = r.round || 0;
        newSession();
      }
      ensureRaceBinding();
      renderRoomLive();
    });
    offRoomChat = app.on('room_chat', (ev) => {
      if (!room || ev.room_id !== room.id) return;
      appendChat(ev.message);
      sound.chat();
    });
  }

  // ── Initial state ─────────────────────────────────────────────────────
  state = applyScramble(engine.solvedState());
  renderer.setState(state);
  stage.dataset.inspection = 'idle';
  buildLens();
  refreshAll();
  renderFirstRun();
  loadSchedule();
  if (mode === 'room' && latestRoom && latestRoom.status === 'racing') {
    const key = roomRaceKey(latestRoom);
    if (sessionRaceKey(session) === key) boundRaceKey = key;
  }
  ensureRaceBinding();
  timerEl.textContent = fmtTime(0);
  if (mode === 'replay') {
    timerEl.textContent = fmtTime(run?.time_ms || 0);
    movesEl.textContent = String(run?.moves || 0);
  }
  if (mode !== 'replay') {
    try {
      if (!localStorage.getItem(TOUR_KEY)) {
        tourTimer = setTimeout(() => { if (!disposed && !finished && !tourOpen) startTour(0); }, 450);
      }
    } catch { /* ignore */ }
  }

  return () => {
    disposed = true;
    stopTimer();
    stopReplay();
    if (roomTimer) clearTimeout(roomTimer);
    if (scheduleTimer) clearInterval(scheduleTimer);
    if (wideTimer) clearTimeout(wideTimer);
    if (announceTimer) clearTimeout(announceTimer);
    if (tourTimer) clearTimeout(tourTimer);
    clearTourFocus();
    if (offRoom) offRoom();
    if (offRoomChat) offRoomChat();
    offSettings();
    window.removeEventListener('keydown', onKeyDown);
    try { renderer.destroy(); } catch { /* noop */ }
  };
}

function renderError(view, e, mode) {
  clear(view);
  const msg = e?.message || String(e);
  const card = h('div', { class: 'card pad fade-up', style: { maxWidth: '560px', margin: '40px auto', textAlign: 'center' } },
    h('div', { class: 'eyebrow', style: { marginBottom: '8px' } }, t('tb.play')),
    h('h2', { style: { margin: '0 0 10px' } }, t('play.sessionOpenFailed')),
    h('p', { class: 'muted', style: { margin: '0 0 18px' } }, msg),
    h('div', { class: 'row', style: { justifyContent: 'center', flexWrap: 'wrap' } },
      h('button', { class: 'btn btn-primary', onClick: () => app.go('#/play') }, t('play.chooseOtherWorld')),
      h('button', { class: 'btn', onClick: () => app.go('#/ladder') }, t('play.openLadder')),
      h('button', { class: 'btn btn-ghost', onClick: () => app.go('#/observatory') }, 'Observatorium'),
    ),
  );
  view.appendChild(card);
}
