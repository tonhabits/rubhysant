# RUBHYSANT v0.4.37 — 4D+ guide, console repeats and lowercase tokens, history copy, race record

Patch release on top of v0.4.36. Rolls up the post-tag main-product Play Lab
work — a Panduan ND guide that names the board's goal, repeat groups and
lowercase tokens in the move console, and copy history — plus the secondary
server fix that writes the record a proven race finish earned. Additive room
finish response fields; existing data directories load unchanged.

## Added

- **A guide for 4D+ boards (main product)**: a first-time hypercube player had
  no way in — the solver does not cover these worlds and the shortcuts list
  named keys without saying what a lens plane or an `A` face is. Every 4D+
  Play Lab page now carries a **Panduan ND** / **ND guide** button that opens
  one page explaining faces and planes (`A` / `K`, `R(YZ)`), the lens and
  projection (Shift + drag, **Reset lensa**), turning the view (arrows,
  `X` / `Y` / `Z`, `Home`) and the console repeat syntax. Bilingual and
  reachable by its accessible name `Panduan dimensi N`; `play-a11y` smoke
  opens it on `hyper-24` and requires four groups of ten rows.
- **The 4D guide names the goal (main product)**: the Panduan ND page now opens
  with the goal of *this* board — `{stickers} stiker kembali rapi menjadi satu
  warna per sel`, read from the puzzle the page is showing (`64` on
  `hyper-24`) — and how to start when every cell looks scrambled at once: fix
  one cell, then move to the next. Bilingual `ndguide.goal`, and
  `play-a11y` smoke requires the goal line on `hyper-24`.
- **The move console repeats an algorithm (main product)**: a group in brackets
  now takes a repeat count — `(R U R' U')*6`, `(R U)6`, `(R(YZ) U(XZ))*120`,
  with `*`, `×`, `x` or `^` before the number — and `(R U)'` plays the
  group backwards. Groups nest, one command is capped at 512 moves, and a
  malformed form (unclosed bracket, stray `)`, empty group, `*0`, a missing
  count) is refused with a toast instead of being half-played. The expansion
  lives in `web/js/notation.js` (`expandConsoleTokens`, `invertToken`) so it
  is testable without a browser: `node scripts/test-notation.mjs`.
- **Lowercase move console tokens (main product)**: the console rejected
  lowercase notation (`r`, `r(yz)'`, `rw`, `xy@z=2-`) even though players
  type moves by hand on mobile keyboards that start lowercase. Typed tokens are
  now normalized before parsing: a lowercase leading face/axis letter becomes
  uppercase, plane letters inside `(...)` and canonical tokens containing
  `@` become uppercase, while the 3D wide suffix `w` stays lowercase.
  `play-a11y` smoke types `r` and `r(yz)` in the 4D console and requires
  each to add an `R(YZ)` move to the history.
- **Copy the played move history (main product)**: a **Salin riwayat** /
  **Copy history** button beside the history heading (`play.historyCopy`),
  disabled until the session has moves; clicking it copies the space-separated
  canonical tokens and confirms through a toast (`play.historyCopied`,
  reusing `play.copyFailed` / `play.manualCopy`). `play-a11y` smoke requires
  the named button to be enabled after the first clean run with its move chips
  rendered.
- **A proven race finish writes the record it earned (secondary — rooms and
  multiplayer)**: `POST /api/rooms/{id}/finish` now stores the run under the
  same clean, paced, watched, board-at-catalog-length rule as a session
  completion, counts the solve, evaluates achievements and answers with
  `run`, `recorded`, `witnessed`, `achievements`, `personal_best` and
  `leaderboard_place`. A proven but unwatched finish still records nothing
  (`recorded: false`, no board row); both doors share the daily race allowance
  and the one finish per round, so a race cannot pay twice.

## Verification

- Local gates on merged main: `node --check web/js/pages/play.js
  web/js/settings-ui.js web/js/i18n.js web/js/notation.js scripts/smoke-ui.mjs`;
  `node scripts/test-notation.mjs` ok; `node scripts/check-i18n.mjs` (1451
  keys in `id` and `en`, 1003 literal `t()` keys resolve).
- Full `smoke-ui --room-flow` against the official v0.4.36 binary serving this
  worktree's web on a fresh data dir passed twice (`smoke-ui: 11 routes ok`,
  `EXIT=0`; pre-merge ~198 s, merged tree ~147 s) with `play-a11y ... ND guide
  4 groups / 10 rows · goal states 64 stickers · 4D console hint + bare
  R→R(YZ) · console ↑ recalls command + keeps draft · console (R U)*2 → 4
  moves · lowercase console r / r(yz)→R(YZ)`.
- Server tests recorded in the merged freepi commits: `cargo test -p
  rubhysant-core` 23 passed; `cargo test -p rubhysant-server` 82 passed.
- CI run `53122417747` on `3377db7` succeeded (ubuntu, windows, macOS: core and
  server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke); release
  workflow run `53122421572` succeeded and attached the Linux and Windows
  archives, their per-archive `.sha256` files and `SHA256SUMS-packages`.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `b28313599951cf1a86487ce8b429eacd469722a3f026790294418835766dac84`, windows
  `903c20514a591be8412e0454cb067cef4fc622a0b8a419ee3fce24fd54a3562f`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 38 web files, `rubhysant 0.4.37`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8997 --room-flow` (script
  from tag `v0.4.37`) against the downloaded official v0.4.37 binary on a fresh
  data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`): `play-a11y` history
  copy `button + 11 chips` · ND guide `4 groups / 10 rows · goal states 64
  stickers` · console `(R U)*2 → 4 moves` · `lowercase console r / r(yz)→R(YZ)`
  · `4D view roll 0.350→0.700` · missed record `"Rekor tetap 4.09s — terpaut
  2.70s."` · scramble sequence `11 tokens + copy`; and `profile-lang` version
  `"Version RUBHYSANT v0.4.37"`.
