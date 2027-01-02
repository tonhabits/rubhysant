// Unit checks for the move console's repeat groups (web/js/notation.js).
// Run with: node scripts/test-notation.mjs
import { expandConsoleTokens, invertToken, MAX_CONSOLE_MOVES } from '../web/js/notation.js';
import { PuzzleEngine } from '../web/js/engine.js';

let failed = 0;
function eq(got, want, label) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) { console.log('ok   ' + label); return; }
  failed += 1;
  console.error('FAIL ' + label + '\n  got  ' + g + '\n  want ' + w);
}
function throws(fn, label) {
  try { fn(); } catch { console.log('ok   ' + label); return; }
  failed += 1;
  console.error('FAIL ' + label + ' (no error thrown)');
}

eq(invertToken('R'), "R'", 'invertToken R');
eq(invertToken("R'"), 'R', "invertToken R'");
eq(invertToken('R2'), 'R2', 'invertToken R2');
eq(invertToken("R(YZ)'"), 'R(YZ)', 'invertToken plane token');

eq(expandConsoleTokens("R U R' U'"), ['R', 'U', "R'", "U'"], 'plain sequence');
eq(expandConsoleTokens('(R U)*2'), ['R', 'U', 'R', 'U'], 'star count');
eq(expandConsoleTokens('(R U)6'), ['R', 'U', 'R', 'U', 'R', 'U', 'R', 'U', 'R', 'U', 'R', 'U'], 'bare count');
eq(expandConsoleTokens('(R U)x3'), ['R', 'U', 'R', 'U', 'R', 'U'], 'x count');
eq(expandConsoleTokens('(R U L)×2'), ['R', 'U', 'L', 'R', 'U', 'L'], 'times sign count');
eq(expandConsoleTokens("(R U R' U')'"), ['U', 'R', "U'", "R'"], 'inverse group');
eq(expandConsoleTokens("(R(YZ) U(XZ))*2"), ['R(YZ)', 'U(XZ)', 'R(YZ)', 'U(XZ)'], '4D plane tokens repeat');
eq(expandConsoleTokens("(R(YZ) U(XZ))'"), ["U(XZ)'", "R(YZ)'"], '4D plane tokens invert');
eq(expandConsoleTokens('R (U D)*2 F'), ['R', 'U', 'D', 'U', 'D', 'F'], 'repeat inside a sequence');
eq(expandConsoleTokens('((R U)*2 F)'), ['R', 'U', 'R', 'U', 'F'], 'nested group');
eq(expandConsoleTokens('((R U)*2 F)*2'), ['R', 'U', 'R', 'U', 'F', 'R', 'U', 'R', 'U', 'F'], 'nested group repeated');
eq(expandConsoleTokens('  R   U  '), ['R', 'U'], 'extra whitespace');

throws(() => expandConsoleTokens('(R U'), 'unclosed group throws');
throws(() => expandConsoleTokens('R U)'), 'stray closing bracket throws');
throws(() => expandConsoleTokens('()*2'), 'empty group throws');
throws(() => expandConsoleTokens('(R U)*0'), 'zero repeat throws');
throws(() => expandConsoleTokens('(R U)*'), 'missing count throws');
throws(() => expandConsoleTokens('(R U)*100000'), 'over-long expansion throws');

const big = expandConsoleTokens('(R U)*' + (MAX_CONSOLE_MOVES / 2));
eq(big.length, MAX_CONSOLE_MOVES, 'the cap itself is allowed');

// 3x3 wide/slice parity: WCA-style Rw/M/E/S work on 3x3 while centers stay
// fixed, and the 4D B-face accepts the typed `B(XY)` / `B(XY)2` spelling.
const cube3 = new PuzzleEngine({ family: 'hypercube', dims: [3, 3, 3] });
const solved3 = cube3.solvedState();
const sameState = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const applyTokens = (engine, state, toks) => {
  let s = state;
  for (const tok of toks) for (const mv of engine.parseToken(tok)) s = engine.applyMove(s, mv);
  return s;
};
const centerSticker = (engine, i) => {
  const ax = engine.axis[i];
  return engine.coords[i].every((v, j) => j === ax || v === 1);
};

eq(cube3.parseToken('Rw').length, 2, '3x3 Rw is two layer moves');
eq(cube3.parseToken('M').length, 1, '3x3 M is one middle slice');
eq(cube3.labelForMove(cube3.parseToken('M')[0]), 'M', '3x3 middle slice label M');
eq(cube3.labelForMove(cube3.parseToken("M'")[0]), "M'", "3x3 middle slice label M'");
eq(cube3.labelForMove(cube3.parseToken('E')[0]), 'E', '3x3 middle slice label E');
eq(cube3.labelForMove(cube3.parseToken('S')[0]), 'S', '3x3 middle slice label S');

for (const tok of ['Rw', 'M', 'E', 'S']) {
  const once = applyTokens(cube3, solved3, [tok]);
  eq(sameState(applyTokens(cube3, once, [tok + "'"]), solved3), true, '3x3 ' + tok + " + inverse solves");
  const half = applyTokens(cube3, solved3, [tok + '2']);
  eq(sameState(applyTokens(cube3, half, [tok + '2']), solved3), true, '3x3 ' + tok + '2 twice solves');
  eq(sameState(once, solved3), false, '3x3 ' + tok + ' changes the board');
}
const afterM = applyTokens(cube3, solved3, ['M']);
eq(Array.from(afterM).every((v, i) => !centerSticker(cube3, i) || v === i), true, '3x3 M keeps centers fixed');
const afterRw = applyTokens(cube3, solved3, ['Rw']);
eq(Array.from(afterRw).every((v, i) => !centerSticker(cube3, i) || v === i), true, '3x3 Rw keeps centers fixed');
throws(() => cube3.parseToken('2R'), '3x3 2R stays rejected');
throws(() => new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2] }).parseToken('Rw'), '2x2 Rw rejected');
throws(() => new PuzzleEngine({ family: 'hypercube', dims: [2, 2, 2] }).parseToken('M'), '2x2 M rejected');
throws(() => new PuzzleEngine({ family: 'hypercube', dims: [4, 4, 4] }).parseToken('M'), '4x4 M rejected');
eq(new PuzzleEngine({ family: 'hypercube', dims: [4, 4, 4] }).parseToken('Rw').length, 2, '4x4 Rw still parses');

const cube4 = new PuzzleEngine({ family: 'hypercube', dims: [3, 3, 3, 3] });
eq(cube4.parseToken('B(XY)').length, 1, '4D B(XY) parses as the B face');
eq(cube4.parseToken('B(XY)2').length, 2, '4D B(XY)2 parses as a half turn');
eq(cube4.labelForMove(cube4.parseToken('B(XY)')[0]), 'B(XY)', '4D B(XY) round-trips its label');
throws(() => cube4.parseToken('B(0,1)+'), '4D B(0,1)+ is still a mosaic block');

if (failed) { console.error('test-notation: ' + failed + ' failure(s)'); process.exit(1); }
console.log('test-notation: ok');
