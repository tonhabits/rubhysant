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
- CI run `53151313739` on `9134a1b` succeeded (ubuntu, windows, macOS: core and
  server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke); release
  workflow run `53151319516` succeeded and attached the Linux and Windows
  archives, their per-archive `.sha256` files and `SHA256SUMS-packages`.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `3463cd25d56c595c40e45305a29cd38596f5c26b9611c0afeae984fef9916257`, windows
  `8e19929dc460ba69f4f383e43d2411fc3b50e57312fada332cd2d032372a6b94`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 38 web files, `rubhysant 0.4.39`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8997 --room-flow` (script
  from tag `v0.4.39`) against the downloaded official v0.4.39 binary on a fresh
  data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`): `play-a11y` `hinted
  turn L(YZ) improves` · `history chip rewind → 1 move + spoken + Ctrl+Y` ·
  `faces 0/8 · finished 0/8 (one colour ≠ solved)` · `console z/Z turns 4D view
  0.700→1.400` · `ND guide 4 groups / 10 rows · goal states 64 stickers` ·
  missed record `"Rekor tetap 3.00s — terpaut 2.21s."` · scramble sequence `11
  tokens + copy` · `4D view roll 0.350→0.700`; and `profile-lang` version
  `"Version RUBHYSANT v0.4.39"`.
