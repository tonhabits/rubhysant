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

// ── A pair is not always enough either ──────────────────────────────────────
// Following the hint walks a learner into a dead end on nearly every board: on
// the 3×3 the guide went quiet on 476 of 480 scrambled boards in the fixed walk
// below, 475 of 480 on the 3⁴ and 473 of 480 on the 2⁴. The plan is the answer
// to that, and it makes the same promise: every token parses and plays, the net
// effect over the board as it stands is progress, and no face count goes
// backwards. It is only ever offered when a single turn and a pair are both
// missing, and it is never offered together with them.
const followKey = (st) => st.join(',');
for (const [name, dims] of BOARDS) {
  const e = new PuzzleEngine({ family: 'hypercube', dims });
  let stats = { plans: 0, bad: 0, both: 0, stalls: 0, states: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    for (const len of [8, 16, 24, 40]) {
      let s = walk(e, seed * 7919, len).state;
      const seen = new Set([followKey(s)]);
      let n = 0;
      while (n < 400) {
        const fp = e.faceProgress(s);
        if (!fp || !fp.next) break;
        const nx = fp.next;
        stats.states++;
        if (nx.plan && (nx.turn || nx.pair)) stats.both++;
        const pl = nx.plan;
        if (pl) {
          stats.plans++;
          let cur = s;
          let played = true;
          try { for (const tok of pl.tokens) cur = e.applyToken(cur, tok).state; } catch { played = false; stats.bad++; }
          if (played) {
            const f2 = e._faceCounts(cur);
            const net = [f2.done - fp.done, f2.settled - fp.settled, awayTotal(s) - awayTotal(cur)];
            if (net[0] !== pl.gain.faces || net[1] !== pl.gain.settled || net[2] !== pl.gain.away) stats.bad++;
            else if (net[0] < 0 || net[1] < 0) stats.bad++;
            else if (net[0] === 0 && net[1] === 0 && net[2] <= 0) stats.bad++;
            else if (pl.tokens.length < 2 || pl.tokens.length > 3) stats.bad++;
          }
        } else if (!nx.turn && !nx.pair) stats.stalls++;
        const toks = nx.turn ? [nx.turn] : nx.pair ? [nx.pair.first, nx.pair.second] : pl ? pl.tokens : [];
        if (!toks.length) break;
        for (const tok of toks) s = e.applyToken(s, tok).state;
        n++;
        if (e.isSolved(s)) break;
        if (seen.has(followKey(s))) break;
        seen.add(followKey(s));
      }
    }
  }
  ok(name + ': a plan really nets progress (no count goes backwards)', stats.bad === 0, stats.bad);
  ok(name + ': a plan never sits beside a turn or a pair', stats.both === 0, stats.both);
  // The plan is worth having only if it lifts most of the positions the pair
  // could not answer: `plans / (plans + silent)` is the rate measured above.
  const lifted = stats.plans / Math.max(1, stats.plans + stats.stalls);
  ok(name + ': the plan lifts more than half of the silent states', lifted >= 0.5, { plans: stats.plans, silent: stats.stalls });
  console.log('     ' + name + ': ' + stats.plans + ' plans in ' + stats.states + ' hinted states, ' + stats.stalls + ' still silent (' + Math.round(lifted * 100) + '% lifted)');
}

// A learner who follows the hint move after move is the real measure, not one
// position: on a fixed walk of 480 scrambled boards the old hint gave up after
// 3.5 moves on the 3×3, 3.9 on the 2⁴ and 5.1 on the 3⁴. The plan adds a move
// or two to every one of those walks, which is what this baseline guards.
for (const [name, dims, baseline] of [['2x2x2x2', [2, 2, 2, 2], 3.9], ['3x3x3', [3, 3, 3], 3.5], ['3x3x3x3', [3, 3, 3, 3], 5.1]]) {
  const e = new PuzzleEngine({ family: 'hypercube', dims });
  const key = (st) => st.join(',');
  let hints = 0, boards = 0;
  for (let seed = 1; seed <= 120; seed++) {
    for (const len of [8, 16, 24, 40]) {
      boards++;
      let s = walk(e, seed * 97 + len, len).state;
      const seen = new Set([key(s)]);
      let n = 0;
      while (n < 400) {
        const fp = e.faceProgress(s);
        if (!fp || !fp.next) break;
        const nx = fp.next;
        const toks = nx.turn ? [nx.turn] : nx.pair ? [nx.pair.first, nx.pair.second] : nx.plan ? nx.plan.tokens : [];
        if (!toks.length) break;
        hints++;
        for (const tok of toks) s = e.applyToken(s, tok).state;
        n++;
        if (e.isSolved(s)) break;
        if (seen.has(key(s))) break;
        seen.add(key(s));
      }
    }
  }
  const perBoard = hints / boards;
  ok(name + ': the hint carries a follower further than it used to', perBoard > baseline + 1, { perBoard, baseline });
  console.log('     ' + name + ': ' + perBoard.toFixed(1) + ' hinted moves per board (was ' + baseline + ')');
}

// The plan is the last resort and it is budgeted, so it has to return at once
// on a board too big to search: the dekeract skips it outright.
{
  const e = new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2] });
  const s = walk(e, 7919, 20).state;
  const t0 = process.hrtime.bigint();
  const pl = e.bestTurnPlan(s);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  ok('2x2x2x2x2x2x2x2x2x2: the plan search is skipped on a 10 240-sticker board', pl === null, pl);
  ok('2x2x2x2x2x2x2x2x2x2: the plan skip is immediate', ms < 5, ms);
  // The tesseract is far inside the budget and answers inside a frame.
  const small = new PuzzleEngine({ family: 'hypercube', dims: [3, 3, 3, 3] });
  const sp = walk(small, 7919, 20).state;
  const t1 = process.hrtime.bigint();
  small.bestTurnPlan(sp);
  const ms2 = Number(process.hrtime.bigint() - t1) / 1e6;
  ok('3x3x3x3: the plan search answers inside a frame', ms2 < 60, ms2);
  console.log('     plan search: 2\u00b9\u2070 skipped in ' + ms.toFixed(2) + ' ms, 3\u2074 answered in ' + ms2.toFixed(1) + ' ms');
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
  // Warm the search up first: the first call pays JIT and GC, which is not what
  // this check is about.
  for (let i = 0; i < 3; i++) small.bestTurnPair(sp);
  let ms2 = Infinity;
  for (let i = 0; i < 3; i++) {
    const t1 = process.hrtime.bigint();
    small.bestTurnPair(sp);
    ms2 = Math.min(ms2, Number(process.hrtime.bigint() - t1) / 1e6);
  }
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

// The guide goes quiet on every board family (12/12 walks measured), so the
// panel offers a deeper search the learner asks for. It has to keep the hint's
// promise - the plan lands, no face count goes backwards, the counts move - and
// it has to stay cheap enough to run from a button.
{
  const quietBoards = (dims, seeds) => {
    const e = new PuzzleEngine({ family: 'hypercube', dims });
    const out = [];
    for (let seed = 1; seed <= seeds; seed++) {
      let s = walk(e, seed * 7919, 25).state;
      for (let n = 0; n < 80; n++) {
        if (e.isSolved(s)) break;
        const nx = e.faceProgress(s).next;
        const toks = !nx ? [] : nx.turn ? [nx.turn] : nx.pair ? [nx.pair.first, nx.pair.second] : nx.plan ? nx.plan.tokens : [];
        if (!toks.length) { out.push(s); break; }
        for (const tk of toks) s = e.applyToken(s, tk).state;
      }
    }
    return { e, states: out };
  };
  for (const [name, dims] of [['2x2x2x2', [2, 2, 2, 2]], ['3x3x3', [3, 3, 3]]]) {
    const { e, states } = quietBoards(dims, 12);
    ok(name + ': the guided walk really does go quiet', states.length >= 8, states.length);
    let answered = 0, bad = 0;
    for (const s of states) {
      const base = e._faceCounts(s);
      const plan = e.deepTurnPlan(s, base);
      if (!plan) continue;
      answered += 1;
      let away0 = 0;
      for (let f = 0; f < base.faces; f++) away0 += base.away[f];
      let st = s;
      for (const tk of plan.tokens) st = e.applyToken(st, tk).state;
      const after = e._faceCounts(st);
      let away = 0;
      for (let f = 0; f < after.faces; f++) away += after.away[f];
      // The promise the chip and the panel make: the plan as a whole pays, and
      // no face count is taken backwards.
      if (after.done < base.done || after.settled < base.settled) bad += 1;
      else if (!(after.done > base.done || after.settled > base.settled || away < away0)) bad += 1;
      if (plan.tokens.length > 4) bad += 1;
    }
    // Measured: 9/12 on the 3×3, 5/12 on the 2⁴, 9/12 on the 3⁴, 8/12 on the 2⁵.
    ok(name + ': the deeper search answers quiet boards', answered >= 4, answered);
    ok(name + ': every deep plan keeps the hint\'s promise', bad === 0, bad);
    // And it has to fit in a button press, not a coffee break. The first call
    // pays JIT and GC, which is not what this check is about, so every state is
    // warmed once and the best of three passes is the number reported.
    for (const s of states) e.deepTurnPlan(s);
    const worstOf = () => {
      let worst = 0;
      for (const s of states) {
        const t0 = process.hrtime.bigint();
        e.deepTurnPlan(s);
        worst = Math.max(worst, Number(process.hrtime.bigint() - t0) / 1e6);
      }
      return worst;
    };
    const worst = Math.min(worstOf(), worstOf(), worstOf());
    ok(name + ': the deeper search answers inside half a second', worst < 500, worst);
    console.log('     deep search ' + name + ': ' + answered + '/' + states.length + ' quiet boards answered, worst ' + worst.toFixed(0) + ' ms');
  }
  // The bottom of the guide: a board that is quiet after a walk and empty at
  // four plies too. The panel offers the named face's own turn as a plain
  // practice turn, so the one thing it has to do is reopen the guide - and it
  // must be a token the console can actually play.
  for (const [name, dims] of [['2x2x2x2', [2, 2, 2, 2]], ['3x3x3', [3, 3, 3]], ['3x3x3x3', [3, 3, 3, 3]], ['2x2x2x2x2', [2, 2, 2, 2, 2]]]) {
    const { e, states } = quietBoards(dims, 24);
    let stuck = 0, reopened = 0, unplayable = 0, noTurn = 0;
    for (const s of states) {
      if (e.deepTurnPlan(s, e._faceCounts(s))) continue;
      stuck += 1;
      const nx = e.faceProgress(s).next;
      if (!nx || !nx.ownTurn) { noTurn += 1; continue; }
      let after;
      try { after = e.applyToken(s, nx.ownTurn).state; } catch { unplayable += 1; continue; }
      if (e.isSolved(after)) { reopened += 1; continue; }
      const nx2 = e.faceProgress(after).next;
      const tks = !nx2 ? [] : nx2.turn ? [nx2.turn] : nx2.pair ? [nx2.pair.first, nx2.pair.second] : nx2.plan ? nx2.plan.tokens : [];
      if (tks.length) reopened += 1;
    }
    ok(name + ': the named face has a playable own turn', noTurn === 0 && unplayable === 0, { noTurn, unplayable });
    // Measured: 14/14 on the 2^4, 9/9 on the 3x3, 6/6 on the 3^4, 9/9 on the 2^5.
    ok(name + ': the practice turn reopens the guide on a stuck board', stuck > 0 && reopened === stuck, { stuck, reopened });
    console.log('     practice turn ' + name + ': ' + reopened + '/' + stuck + ' stuck boards reopened');
  }
  // The practice turn is the one thing on the panel that does not promise a
  // gain, so it has to be honest about what it costs. It reopens the guide (the
  // check above) and it must never look like the guide's own promise: on a
  // board that is quiet *and* empty at four plies, measured over the same 24
  // boards per family, no face turn at all avoids making the board worse, and
  // the turn the panel names always costs at least one misplaced sticker. The
  // guide may not credit it as a step.
  const awayOf = (e, st) => { const c = e._faceCounts(st); let n = 0; for (let f = 0; f < c.faces; f++) n += c.away[f]; return n; };
  for (const [name, dims] of [['2x2x2x2', [2, 2, 2, 2]], ['3x3x3', [3, 3, 3]], ['3x3x3x3', [3, 3, 3, 3]], ['2x2x2x2x2', [2, 2, 2, 2, 2]]]) {
    const { e, states } = quietBoards(dims, 24);
    let stuck = 0, cheaper = 0, betterDone = 0;
    for (const s of states) {
      if (e.deepTurnPlan(s, e._faceCounts(s))) continue;
      stuck += 1;
      const before = e._faceCounts(s);
      const nx = e.faceProgress(s).next;
      if (!nx || !nx.ownTurn) continue;
      const after = e._faceCounts(e.applyToken(s, nx.ownTurn).state);
      if (awayOf(e, s) === awayOf(e, e.applyToken(s, nx.ownTurn).state)) cheaper += 1;
      if (after.done > before.done) betterDone += 1;
    }
    // Measured: 0 of 38 stuck boards had a non-worsening face turn open to them.
    ok(name + ': the practice turn never claims a gain it does not have', betterDone === 0, { stuck, betterDone });
    ok(name + ': the practice turn’s cost is a misplaced sticker', cheaper === 0, { stuck, cheaper });
    console.log('     practice turn ' + name + ': ' + stuck + ' stuck boards, ' + betterDone + ' gain a one-colour face, ' + cheaper + ' cost nothing');
  }
  // Why the guided walk stops on the first plateau instead of breaking out of
  // it: measured over 12 scrambled boards per family, a walk that took the
  // panel's way out itself (one ply deeper, then the practice turn, six
  // plateaus per walk) played 4.2-5.4 practice turns more and ended on exactly
  // the same board on the 2⁴, 3³, 3⁴ and 2⁵ - same one-colour faces, same
  // settled faces, same misplaced stickers. The walk therefore stops and the
  // panel offers the way out to the learner.
  const hintToks = (nx) => (!nx ? [] : nx.turn ? [nx.turn] : nx.pair ? [nx.pair.first, nx.pair.second] : nx.plan ? nx.plan.tokens : []);
  for (const [name, dims] of [['2x2x2x2', [2, 2, 2, 2]], ['3x3x3', [3, 3, 3]]]) {
    const e = new PuzzleEngine({ family: 'hypercube', dims });
    let boards = 0, quiet = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let st = walk(e, seed * 7919, 25).state;
      boards += 1;
      for (let i = 0; i < 80; i++) {
        const toks = hintToks(e.faceProgress(st).next);
        if (!toks.length) break;
        for (const tk of toks) st = e.applyToken(st, tk).state;
        if (e.isSolved(st)) break;
      }
      if (!e.isSolved(st) && !hintToks(e.faceProgress(st).next).length) quiet += 1;
    }
    ok(name + ': the guided walk still ends on a quiet board', quiet === boards, { boards, quiet });
    console.log('     walk end ' + name + ': ' + quiet + '/' + boards + ' boards stop quiet');
  }
  // A board too big to search says so at once instead of freezing the page.
  const big = new PuzzleEngine({ family: 'hypercube', dims: [3, 3, 3, 3, 3] });
  const bigS = walk(big, 7919, 20).state;
  const t0 = process.hrtime.bigint();
  const none = big.deepTurnPlan(bigS);
  const bigMs = Number(process.hrtime.bigint() - t0) / 1e6;
  ok('3x3x3x3x3: the deeper search is skipped on a 243-sticker board', none === null, none);
  ok('3x3x3x3x3: the skip is immediate', bigMs < 5, bigMs);
  const mosaic = new PuzzleEngine({ family: 'mosaic', size: 3, topology: 'plane' });
  ok('mosaic: the deeper search has nothing to offer', mosaic.deepTurnPlan(mosaic.solvedState()) === null);
}

if (failed) { console.error('test-hint: ' + failed + ' failure(s)'); process.exit(1); }
console.log('test-hint: ok');
