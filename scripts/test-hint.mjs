// Unit checks for the "next step" hint (web/js/engine.js faceProgress/bestTurn).
//
// The hint makes one promise: the turn it names measurably improves the board.
// The face it names is not enough — turning a face only shuffles that face's
// own stickers, so a face that is not one colour stays that way. This gate
// pins that down on every board family: the suggested token parses, the console
// can play it, and playing it never lowers a face count.
//
// Run with: node scripts/test-hint.mjs
import { PuzzleEngine } from '../web/js/engine.js';

let failed = 0;
function ok(label, cond, got) {
  if (cond) { console.log('ok   ' + label); return; }
  failed += 1;
  console.error('FAIL ' + label + (got === undefined ? '' : '\n  got  ' + JSON.stringify(got)));
}

const BOARDS = [
  ['2x2x2x2', [2, 2, 2, 2]],
  ['3x3x3x3', [3, 3, 3, 3]],
  ['2x2x2x2x2', [2, 2, 2, 2, 2]],
  ['3x3x3', [3, 3, 3]],
];
// A fixed pseudo-random walk per board, so a failure is reproducible.
function walk(engine, seed, len) {
  let x = seed;
  const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  let s = engine.solvedState();
  const toks = [];
  for (let k = 0; k < len; k++) {
    const a = Math.floor(rnd() * engine.dim);
    const side = rnd() < 0.5 ? 0 : 1;
    const mv = engine.faceMove(a, side);
    const use = rnd() < 0.5 ? mv : engine.inverseMove(mv);
    s = engine.applyMove(s, use);
    toks.push(engine.labelForMove(use));
  }
  return { state: s, toks };
}
const awayTotal = (st) => { let n = 0; for (let i = 0; i < st.length; i++) if (st[i] !== i) n++; return n; };
const score = (fp, st) => [fp.done, fp.settled, -awayTotal(st)];

for (const [name, dims] of BOARDS) {
  const e = new PuzzleEngine({ family: 'hypercube', dims });
  // Every face turn the engine names has to survive a round trip through the
  // console parser — including `B(XY)` on 4D, whose letter is also the mosaic
  // block letter.
  let roundTrip = 0;
  for (let a = 0; a < e.dim; a++) for (const side of [0, 1]) {
    for (const mv of [e.faceMove(a, side), e.inverseMove(e.faceMove(a, side))]) {
      const tok = e.labelForMove(mv);
      let parsed;
      try { parsed = e.parseToken(tok); } catch { roundTrip++; continue; }
      if (e.canonicalToken(parsed[0]) !== e.canonicalToken(mv)) roundTrip++;
    }
  }
  ok(name + ': every face turn token parses back', roundTrip === 0, roundTrip);

  let bad = 0, hintless = 0, seen = 0;
  for (let seed = 1; seed <= 12; seed++) {
    for (const len of [1, 3, 6]) {
      const { state } = walk(e, seed * 7919, len);
      const fp = e.faceProgress(state);
      if (!fp || !fp.next) { if (!e.isSolved(state)) bad++; continue; }
      if (!fp.next.turn) { hintless++; continue; }
      seen++;
      // The suggested token must be playable by the console itself.
      let after;
      try { after = e.applyToken(state, fp.next.turn).state; } catch { bad++; continue; }
      const fp2 = e.faceProgress(after);
      const before_ = score(fp, state), after_ = score(fp2, after);
      if (after_[0] < before_[0] || after_[1] < before_[1]) bad++;
      else if (after_[0] === before_[0] && after_[1] === before_[1] && after_[2] <= before_[2]) bad++;
      else if (fp.next.gain.faces !== after_[0] - before_[0] || fp.next.gain.settled !== after_[1] - before_[1]) bad++;
    }
  }
  ok(name + ': the hint never takes a face count backwards', bad === 0, bad);
  ok(name + ': the hint is offered on scrambled boards', seen > 0, seen);
  console.log('     ' + name + ': ' + seen + ' verified hints, ' + hintless + ' boards with no single-turn gain');
}

// ── One ply is not always enough ────────────────────────────────────────────
// When no single turn adds anything the board may still have an answer one ply
// deeper: a setup turn and the turn that pays. The pair makes the same promise
// the single turn makes, so it is checked the same way: both tokens parse and
// play, and the pair nets progress over the board as it stands (a face often
// has to be broken first, so the middle of the pair may cost something).
for (const [name, dims] of BOARDS) {
  const e = new PuzzleEngine({ family: 'hypercube', dims });
  let stats = { boards: 0, pairs: 0, both: 0, bad: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    for (const len of [8, 16, 24, 40]) {
      const { state } = walk(e, seed * 7919, len);
      const fp = e.faceProgress(state);
      if (!fp || !fp.next) continue;
      if (fp.next.turn && fp.next.pair) stats.both++;
      if (fp.next.turn) continue;
      stats.boards++;
      const pr = fp.next.pair;
      if (!pr) continue;
      stats.pairs++;
      let mid, fin;
      try {
        mid = e.applyToken(state, pr.first).state;
        fin = e.applyToken(mid, pr.second).state;
      } catch { stats.bad++; continue; }
      const f2 = e._faceCounts(fin);
      const net = [f2.done - fp.done, f2.settled - fp.settled, awayTotal(state) - awayTotal(fin)];
      if (net[0] !== pr.gain.faces || net[1] !== pr.gain.settled || net[2] !== pr.gain.away) stats.bad++;
      else if (net[0] < 0 || net[1] < 0) stats.bad++;
      else if (net[0] === 0 && net[1] === 0 && net[2] <= 0) stats.bad++;
    }
  }
  ok(name + ': a two-move plan really nets progress', stats.bad === 0, stats.bad);
  ok(name + ': a single turn and a pair are never offered together', stats.both === 0, stats.both);
  // A board stuck past every single turn has to get a plan, not silence: the
  // gate above is only worth its salt if the fallback actually fires.
  ok(name + ': a stuck board still gets a plan', stats.boards === 0 || stats.pairs > 0, stats);
  console.log('     ' + name + ': ' + stats.boards + ' boards with no single-turn gain, ' + stats.pairs + ' answered with a pair');
}

// The pair search costs (4·dim)² board scans, so it is skipped on a board too
// big to answer inside a frame: the dekeract must return in one breath, not
// half a second later, and it keeps the plain "no single turn helps" line.
{
  const e = new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2] });
  const s = walk(e, 7919, 20).state;
  const t0 = process.hrtime.bigint();
  const pr = e.bestTurnPair(s);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  ok('2x2x2x2x2x2x2x2x2x2: the pair search is skipped on a 10 240-sticker board', pr === null, pr);
  ok('2x2x2x2x2x2x2x2x2x2: the skip is immediate', ms < 5, ms);
  // The tesseract is far inside the budget, so it does get a pair.
  const small = new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2, 2, 2] });
  const sp = walk(small, 7919, 20).state;
  const t1 = process.hrtime.bigint();
  small.bestTurnPair(sp);
  const ms2 = Number(process.hrtime.bigint() - t1) / 1e6;
  ok('2x2x2x2x2: the pair search answers inside a frame', ms2 < 60, ms2);
  console.log('     pair search: 2\u00b9\u2070 skipped in ' + ms.toFixed(2) + ' ms, 2\u2075 answered in ' + ms2.toFixed(1) + ' ms');
}

// The measured case from the cycle note: on 2⁴ after R(YZ) the named face's own
// turn drops the monochrome count 4 → 2. The hint must not suggest it.
{
  const e = new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2, 2] });
  let s = e.applyToken(e.solvedState(), 'R(YZ)').state;
  const fp = e.faceProgress(s);
  const own = e.faceTurn(fp.next.axis, fp.next.side);
  ok('2x2x2x2: the hint is not the named face\'s own turn', fp.next.turn !== own, { hint: fp.next.turn, own });
  const afterOwn = e.faceProgress(e.applyToken(s, own).state);
  ok('2x2x2x2: the own turn really is worse', afterOwn.done < fp.done, { before: fp.done, after: afterOwn.done });
  const afterHint = e.faceProgress(e.applyToken(s, fp.next.turn).state);
  ok('2x2x2x2: the hinted turn is better', afterHint.done >= fp.done && afterHint.settled >= fp.settled, { before: fp.done, after: afterHint.done });
}

// A solved board asks for nothing.
{
  const e = new PuzzleEngine({ family: 'hypercube', dims: [3, 3, 3] });
  const fp = e.faceProgress(e.solvedState());
  ok('solved board: next is null', fp.next === null, fp);
}

// Mosaics have no faces at all.
{
  const e = new PuzzleEngine({ family: 'mosaic', size: 3, topology: 'plane' });
  ok('mosaic: faceProgress is null', e.faceProgress(e.solvedState()) === null);
}

// The hint is the most expensive read the page makes and the Play Lab asks for
// it twice per move on the same state, so the engine keeps the last answer.
// The gate pins both halves of that: the same state is answered once, and a new
// state is never answered from the old cache.
{
  const e = new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2, 2] });
  const s1 = e.applyToken(e.solvedState(), 'R(YZ)').state;
  const a = e.faceProgress(s1);
  const b = e.faceProgress(s1);
  ok('same state: the hint is computed once', a === b);
  const s2 = e.applyToken(s1, a.next.turn).state;
  const c = e.faceProgress(s2);
  ok('new state: the hint is recomputed', c !== a && c.done !== a.done && c.done > a.done, { before: a.done, after: c.done });
  const m1 = e.metrics(s1);
  ok('same state: the metrics are computed once', m1 === e.metrics(s1));
  ok('new state: the metrics are recomputed', e.metrics(s2).in_place !== m1.in_place, { before: m1.in_place, after: e.metrics(s2).in_place });
}

if (failed) { console.error('test-hint: ' + failed + ' failure(s)'); process.exit(1); }
console.log('test-hint: ok');
