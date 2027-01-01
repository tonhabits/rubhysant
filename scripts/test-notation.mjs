// Unit checks for the move console's repeat groups (web/js/notation.js).
// Run with: node scripts/test-notation.mjs
import { expandConsoleTokens, invertToken, MAX_CONSOLE_MOVES } from '../web/js/notation.js';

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

if (failed) { console.error('test-notation: ' + failed + ' failure(s)'); process.exit(1); }
console.log('test-notation: ok');
