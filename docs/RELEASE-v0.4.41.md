# RUBHYSANT v0.4.41 — 4D guide auto-walk, 3×3 wide/slice notation, Rust B(XY) parser, practice stats

Release roll-up on top of v0.4.40. No schema or API break: existing data
directories load unchanged. This release closes the last open item in
`docs/QUALITY.md` (C5) and brings the main-product work merged since v0.4.40
into the official Linux and Windows archives.

## Added

- **4D+ Belajar guide walks itself (main product)** (`18a0aae`): the guided
  walk on hypercubes now has **Ikuti sampai selesai / Walk it to the end**,
  which asks the board for its checked hint again on every pass, plays it
  through the same move path as the console, announces each step's counts and
  stops on a solved board, a quiet board, a manual move/undo/rewind/reset, or
  at 80 steps. Nothing is pre-computed and no solver is marked.
- **A way out of a quiet 4D+ board (main product)** (`c732d79`): when no
  single turn, pair or three-move plan adds a face count, the coach panel
  offers **Cari langkah lebih dalam / Search deeper** — a budgeted four-move
  search (`PuzzleEngine.deepTurnPlan`) that announces the plan it found (or
  that there is none) and names every move it will play (`play.hintFacePlanN`).
  On the 3⁵ and 2¹⁰ dekeract the answer is immediate; scoring, the paced rule
  and records are untouched.
- **3×3 wide and middle-slice notation (main product)** (`5754eef`, `871bdd4`,
  `6ade9ec`, `2bd7fd9`): standard WCA-style `Rw`/`Lw`/`Uw`/`Dw`/`Fw`/`Bw`
  (with `'`/`2`) and `M`/`E`/`S` (with `'`/`2`) now parse, play and label on
  the 3×3 cube. Middle-slice turns keep the six centers fixed like a real
  cube while the outer layer of a wide turn moves normally. The Play palette
  gains **Lebar/Wide** and **Irisan/Slices** groups on 3×3; `W`+face and
  `M`/`E`/`S` keyboard shortcuts work there; `labelForMove` returns
  `M`/`E`/`S`. Rust `permutation`/`parse_friendly`/`parse_token`/
  `label_for_move` implement the same semantics for server and CLI, and
  `scripts/test-notation.mjs` pins center preservation, inverse/half-turn
  identities, labels and rejected `2R`/2×2/4×4 cases. The pinned WASM core is
  unchanged; the JS engine bypasses its middle-slice path so the client stays
  correct until the core WASM is rebuilt.
- **Practice stats across sessions (QUALITY C5, main product)** (`db27301`):
  Explorer Profile reads the last 50 attempts (`/me/runs?limit=50`) and groups
  them by puzzle in a **Statistik Latihan / Practice Stats** card: sessions
  count, best time, rolling average of the last five, live TPS (moves per
  second of solve time), faster/slower trend against the previous five, and a
  sparkline of the last 12 attempts with an accessible `role="img"` label.
  Practice laps count too, so the card describes training rather than only
  records; the History card keeps its eight most recent attempts. This closes
  C5 — all `docs/QUALITY.md` checklist items are now checked.

## Fixed

- **Typed `B(XY)` / `B(XY)2` tokens reach the B face in the Rust parser**
  (`5754eef`): Rust `parse_token` sent every token starting with `B(` to the
  mosaic block reader, so typed or replayed 4D B-face turns were rejected by
  the server/CLI. It now treats `B(...)` as a block only when the parentheses
  hold two numeric coordinates, so `B(XY)`, `B(XY)'` and `B(XY)2` parse as 4D
  B-face plane turns (matching the JS engine) while `B(0,1)+` stays a mosaic
  block.

## Verification

- Local gates on merged main: `node scripts/test-notation.mjs` ok (51 checks);
  `node scripts/check-i18n.mjs` 1541 keys in `id` and `en`, 1089 literal `t()`
  keys resolve; `node --check` on changed client modules and
  `scripts/smoke-ui.mjs`; `rustfmt --edition 2021 --emit stdout` parses
  `crates/rubhysant-core/src/notation.rs` and `puzzle.rs`.
- Merged main passed full `smoke-ui --url http://127.0.0.1:8998 --room-flow`
  against the official v0.4.40 binary serving the worktree web
  (`smoke-ui: 11 routes ok`, `EXIT=0`, ~247 s) with
  `3×3 wide/slice palette Rw/Rw' + M/M'`,
  `profile-lang ... practice 2 boards · cube-2 3.21 TPS · 3 bars` and the
  deeper-search check.
- CI run `53230744583` on `2bd7fd9` and CI run `53233157493` on `db27301`
  both succeeded on ubuntu, windows and macOS (core/server tests, WASM build,
  JS syntax, i18n, headless UI smoke, engine fixture cross-check, CLI smoke).
- CI run `53235161221` (ubuntu, windows, macOS) and release workflow run
  `53235161897` on tag `v0.4.41` (`6ce5c47`) succeeded.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `1d076c925c35db26f7cb92958605e0d99e24e33733457611250f5280ec970b9a`, windows
  `03a3dab4e1291c4023e83142041962478a19f92de44f7efa00c682e44d956949`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: `archive files ok: 46 web files + desktop entry + app
  icons`, `rubhysant 0.4.41`, `windows archive files ok`, noargs + desktop
  window on `:99` alive ≥ 8 s with internal servers ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8998 --room-flow` (script
  from tag `v0.4.41`) against the downloaded official v0.4.41 Linux binary on
  a fresh data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`, ~232 s):
  `3×3 wide/slice palette Rw/Rw' + M/M'`, `profile-lang ... practice 2 boards
  · cube-2 3.21 TPS · 3 bars`, `deep search plan 4 moves: L(YZ) B(XY) K(XY)'
  D(XZ)`, `first-run guide 4 steps + progress + hide/persist`, and
  `profile-lang` version `"Version RUBHYSANT v0.4.41"`.
