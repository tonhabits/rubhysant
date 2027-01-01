# RUBHYSANT v0.4.39 — checked face hints (turn, pair, plan), history chip rewind

Patch release on top of v0.4.38. Rolls up the post-tag main-product Play Lab
work: the next-step hint now names a turn the board has checked, falls back to
a two-move pair and then a three-move plan when no cheap move helps, the hint
is cached once per board state so the biggest board no longer stutters, and
clicking a history chip rewinds the board to that move. Display, hint and
history controls only — no schema or API change, so existing data directories
load unchanged.

## Added

- **History chips rewind the board to that move (main product)**: each chip in
  the Play Lab history is now a button (click, tap, or Enter/Space) that rewinds
  the board to that move, pushes every later move onto the redo stack so Ctrl+Y
  / Ctrl+Shift+Z replays them, keeps room progress and the move-stream log in
  sync, and announces `Kembali ke gerakan N.` / `Rewound to move N.` through
  the polite live region. New bilingual keys `play.rewindAria`,
  `play.say.rewind`.
- **A stuck board answers with two moves instead of silence (main product)**:
  when every single face turn costs something, `PuzzleEngine.bestTurnPair`
  searches one ply further and reports a pair that nets progress
  (`{ first, second, gain }`). The HUD chip, telemetry strip, Panduan ND page
  and spoken board summary all read the pair; the search is budgeted so the 3⁵
  and 2¹⁰ dekeract skip it.
- **A board out of cheap moves answers with three moves (main product)**:
  `PuzzleEngine.bestTurnPlan` searches one ply further again — a plan of up to
  three face turns whose net effect is progress, with no face count going
  backwards, node-budgeted at `PLAN_NODES = 2500` so the 3⁵ and 2¹⁰ dekeract
  skip it. Measured over a 480-board walk it lifts 51–62 % of the positions
  that used to go silent.

## Fixed

- **The face hint no longer costs the biggest board a pause on every move
  (main product)**: `PuzzleEngine.metrics` and `faceProgress` keep the last
  answer keyed on the state array, so the telemetry strip and spoken board
  summary share one computation per move instead of two (~48 ms → ~14 ms per
  move on the 2¹⁰ dekeract, ~1.2 → ~0.5 ms on the 3⁶).
- **The next-step hint names a turn the board has checked (main product)**:
  the hint used to name the first unfinished face and that face's own turn,
  which cannot help; `PuzzleEngine.bestTurn` now tries every face turn in both
  directions and keeps the one that adds the most finished work, never one that
  takes a count backwards. The B face on a 4D board now parses as `B(XY)` in
  the console instead of being sent to the mosaic block reader.

## Verification

- Local gates on merged main: `node scripts/test-notation.mjs` ok;
  `node scripts/test-hint.mjs` ok (480-board walk, pair/plan/cache checks);
  `node scripts/check-i18n.mjs` (1472 keys in `id` and `en`, 1024 literal
  `t()` keys resolve); `node --check` on the changed client modules.
- Server tests recorded in the merged commits: `cargo test -p rubhysant-core`
  23 passed; `cargo test -p rubhysant-server` 82 passed.
- Merged main passed full `smoke-ui --room-flow` against the official v0.4.38
  binary serving the worktree web (`smoke-ui: 11 routes ok`, `EXIT=0`;
  `play-a11y ... history chip rewind → 1 move + spoken + Ctrl+Y`).
- The full main `smoke-ui --room-flow` and the archive smoke run on the
  downloaded v0.4.39 artifacts in the proof turn. CI and release workflow on
  tag `v0.4.39` were pending at bump time.
