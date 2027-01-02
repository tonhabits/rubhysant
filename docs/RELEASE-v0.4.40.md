# RUBHYSANT v0.4.40 — play-quality sprint, onboarding, true desktop app and app icon

Release roll-up on top of v0.4.39 covering the Q3 play-quality sprint and the
true-desktop work on main. No schema or API break: existing data directories
load unchanged.

## Added

- **Hover highlight, pointer-following drag-to-turn and layer-only animations
  (main product)** (`439205e`): hovering a sticker highlights its whole layer
  with a face badge and arrow; dragging a sticker turns the layer under the
  pointer and snaps a perfect 90° with 150 ms easing while queuing moves;
  layer-only animation, bevel/lighting polish and colour correction make the
  board read like a real cube. Play HUD gains a 15-second inspection timer with
  +2 s penalty and live TPS, plus a `Putar N` hint button that plays the turn,
  pair or plan it names and says whether the board kept the promise.
- **Interactive "How to play" tour, 44 px touch targets and 4D B-face streaming
  fix (main product)** (`a6ab371`): a 4-step `Cara bermain / How to play` tour
  (`tour.*`, flag `rubhysant_play_tour_v1`) opens once and highlights board,
  camera, console and inspection with Next/Arrows/Esc/Skip, and reopens from
  actions. Coarse-pointer CSS now keeps action/HUD/move/group/filter/history/
  skin/lens controls at 44×44 px. 4D B-face turns stream as `Z-(XY)` so the
  server no longer rejects the history with 400 while labels/history chips stay
  `B(XY)`.
- **Belajar walks a 4D+ board and the ND guide starts the walk (main product)**
  (`356c573`): the Learn panel follows the board's checked hint on every
  hypercube with step progress and announcements; the `Panduan ND` dialog adds
  `Mulai panduan langkah demi langkah` / `Start the step-by-step guide` and opens
  the coach already on the hinted step.
- **First-run guided flow (QUALITY C4, main product)** (`c3ff068`): free Play
  Lab sessions carry a persistent 4-step `Panduan pertama / First-run guide`
  (`firstrun.*`, flag `rubhysant_first_run_v1`): pick a puzzle (with **Coba
  2×2**), scramble, turn a sticker, solve, with live `n/4` progress, aria-live
  progress, screen-reader step labels, completion line and persisted Hide.
- **Visual documentation and play-quality bar (PENCAPAIAN ISTIMEWA)**:
  README embeds screenshot, WebM/MP4 clip and GIF/APNG/SVG animation from
  `docs/assets/` (GIF ≤5 MB, no external deps); `docs/QUALITY.md` checklist and
  `docs/INSIGHTS-Q3.md` record the quality bar and close items with evidence.
- **App icon set + true desktop packaging (QUALITY E5, E3 source)** (`2a98f56`):
  new vector RUBHYSANT icon rendered to 512/256 PNG, multi-size 16–256 `.ico`,
  `.icns` and embedded 64×64 RGBA window icon via `with_window_icon`; web
  `icon.svg`/`icon-192`/`icon-512`/`apple-touch-icon`/`favicon.ico`/`manifest.json`
  linked from `index.html` and README. Windows release builds use the GUI
  subsystem (`windows_subsystem = "windows"`) so double-clicking opens no
  console while CLI subcommands call `AttachConsole`; the Linux archive ships
  `rubhysant.desktop` (`Terminal=false`, `Icon=rubhysant`) with `rubhysant.png`
  and `rubhysant.ico`, and the Windows archive carries the same icons.
  `scripts/test-desktop.mjs` verifies every asset, dimension, manifest link,
  desktop entry, Rust wiring and packaging step; `smoke-desktop.sh` checks the
  archive contents.

## Fixed

- **4D B-face turns stream to the server again (main product)**: the client maps
  `B(XY)` to the server-safe `Z-(XY)` token when streaming while labels and
  history chips stay `B(XY)`; the Rust parser fix for typed `B(XY)` tokens is
  queued with the 3×3 wide/slice parity work.

## Verification

- Local gates on merged main: `node scripts/test-desktop.mjs` ok;
  `node scripts/check-i18n.mjs` 1523 keys in `id` and `en`, 1073 literal `t()`
  keys resolve; `node scripts/test-notation.mjs` ok; `node scripts/test-hint.mjs`
  ok; `rustfmt --edition 2021 --emit stdout` parses the changed Rust files;
  `bash -n scripts/smoke-desktop.sh`.
- Locally assembled Linux archive + Windows zip with the new web/icons/desktop
  entry passed `smoke-desktop.sh` (46 web files + desktop entry + app icons,
  Windows archive files ok, noargs + desktop windows alive ≥ 8 s).
- Merged main passed full `smoke-ui --room-flow` against the official v0.4.39
  binary serving the worktree web (`smoke-ui: 11 routes ok`, `EXIT=0`):
  `first-run guide 4 steps + progress + hide/persist`, `how-to-play guide 4
  steps + targets + reopen/Esc`, `ND guide starts the walk`, `inspection 15s +
  penalty`, `TPS`, `hinted turn B(XY)' improves`, `4D console b → B(XY) label +
  server-safe stream token`.
- CI run `53223604365` (ubuntu, windows, macOS: core/server tests, CLI build,
  JS syntax, `check-i18n`, headless UI smoke) and release workflow run
  `53223604694` on tag `v0.4.40` (`822b45b`) succeeded, building the Windows
  GUI-subsystem binary and the Linux/Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `65ab67dead570edf0c872c767ad7d7a2bcedb387ccdff7ab2bdbead910277ba7`, windows
  `bd221bfcc668544ea36041545a21c4a4538b5daa1ca8f9f5febc85f3e28a2680`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: `archive files ok: 46 web files + desktop entry + app
  icons`, `rubhysant 0.4.40`, `windows archive files ok`, `noargs: window
  present on :99` + `alive >= 8s, server ok`, `desktop: window present on :99`
  + `alive >= 8s, server ok`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8998 --room-flow` (script
  from tag `v0.4.40`) against the downloaded official v0.4.40 Linux binary on
  a fresh data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`, ~254 s):
  `first-run guide 4 steps + progress + hide/persist`, `how-to-play guide 4
  steps + targets + reopen/Esc`, `ND guide starts the walk · Berikutnya L —
  putar L(YZ)' · 8 stiker`, `inspection 15s + penalty 2.10s`, `TPS 0.48`,
  `hover layer 0:2 (R) + arrow`, `drag turn follows pointer → 1 move + TPS
  2.03`, `move queue drained → 3 moves`, `4D console b → B(XY) label +
  server-safe stream token`, `hinted turn U(XZ) improves`, `history chip
  rewind → 1 move + spoken + Ctrl+Y`, and `profile-lang` version
  `"Version RUBHYSANT v0.4.40"`.
