# RUBHYSANT v0.4.38 — the 4D board names the next face, finished-face counts, console view tokens

Patch release on top of v0.4.37. Rolls up the post-tag main-product Play Lab
learnability and view work: the board now names the cell to work on next,
counts the faces that are really finished beside the monochrome ones, explains
that one colour is progress rather than a solve, and turns the view from the
move console on every hypercube. Display and hint only — no schema or API
change, so existing data directories load unchanged.

## Added

- **The board names the cell to work on next (main product)**: two face counts
  told a 4D learner how far along they were but not where to go. 
  `PuzzleEngine.faceProgress(state)` now returns `next` (`{label, turn, mono,
  away}`: the first face that is not even one colour, or, when every face is
  one colour, the first whose stickers are still swapped) plus the turn that
  works it — `D(XZ)` on the 2⁴ tesseract, plain `D` on a 3×3. The Panduan ND
  page prints it (`Langkah berikutnya: wajah D — 4 stikernya belum pulang ke
  tempatnya. Coba D(XZ).`), the Play HUD carries a `Berikutnya D — putar
  D(XZ) · 4 stiker` chip, the telemetry strip gains **Wajah berikutnya** /
  **Next face**, and the spoken board summary reads the hint out for a blind
  player. `play-a11y` smoke requires the guide sentence, the strip item and
  the HUD chip on `hyper-24`.
- **Move console turns the board view on every hypercube (main product)**: on
  4D–10D boards the view buttons and `X` / `Y` / `Z` keys rolled the
  projection, but typing `z` or `X` in the move console did not. The console
  now turns the board view with `x` / `y` / `z` on every hypercube
  (optionally `'` for the opposite turn or `2` for a double turn, any case)
  and leaves the move history untouched. `play-a11y` smoke types `z` and
  `Z` in the 4D console and requires the roll to advance by 0.35 each without
  adding a history chip.
- **The telemetry strip says which faces are really finished (main product)**:
  the strip carried only the monochrome count, so after one `R(YZ)` on the 2⁴
  tesseract it read `Wajah sewarna 4/8`, the number the guide had just called
  `1/8` finished. The strip now shows **Wajah selesai** / **Finished faces**
  (`1/8`) right after **Wajah sewarna** (`4/8`), and the spoken board summary
  reads both out, so a blind player hears the same truth.
- **One colour is progress, not a solve (main product)**: a monochrome face can
  still have its stickers swapped inside it. `PuzzleEngine.faceProgress(state)`
  now also returns `settled`, the faces where every sticker is back in its own
  home position (after one `R(YZ)` on the 2⁴ tesseract: `4/8` one colour,
  `1/8` finished), and the Panduan ND page states both numbers and says in
  words that one colour is not a solve.
- **A face that is already one colour is now a visible step (main product)**:
  the board only ever reported stickers in their exact home position — a number
  that stays at 0 until the very last move — so a learner turning a tesseract
  had no way to see whether a move helped. `PuzzleEngine.faceProgress(state)`
  counts the faces whose stickers all belong to the same face of the solved
  board (8 on the 2⁴ tesseract, 6 on a 3×3; plain mosaics report nothing), the
  telemetry panel shows **Wajah sewarna** / **Monochrome faces**, the spoken
  board summary reads it out, and the Panduan ND page opens with the current
  count. The solved check is unchanged — still sticker-exact.

## Verification

- Local gates on merged main: `node --check` on the changed client modules
  (`engine.js`, `settings-ui.js`, `i18n.js`, `pages/play.js`,
  `scripts/smoke-ui.mjs`); `node scripts/test-notation.mjs` ok;
  `node scripts/check-i18n.mjs` (1458 keys in `id` and `en`, 1010 literal
  `t()` keys resolve).
- Server tests recorded in the merged commits: `cargo test -p rubhysant-core`
  23 passed; `cargo test -p rubhysant-server` 82 passed.
- Full `smoke-ui --room-flow` against the official v0.4.37 binary serving the
  merged worktree web on a fresh data dir passed (`smoke-ui: 11 routes ok`,
  `EXIT=0`; `play-a11y ... faces 0/8 · finished 0/8 (one colour ≠ solved) ·
  console z/Z turns 4D view 0.700→1.400` and the next-face hint checks).
- The full main `smoke-ui --room-flow` and the archive smoke run on the
  downloaded v0.4.38 artifacts in the proof turn. CI and release workflow on
  tag `v0.4.38` were pending at bump time.
