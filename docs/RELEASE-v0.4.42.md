# RUBHYSANT v0.4.42 — direct hover and drag-to-turn on 4D–10D hypercubes

Release roll-up on top of v0.4.41. No schema or API break: existing data
directories load unchanged. This release brings the 4D–10D direct-manipulation
increment into the official Linux and Windows archives.

## Added

- **Direct hover and drag turns on 4D–10D hypercubes (QUALITY D5, main
  product)** (`5027bbf`): hover and drag-to-turn used to be locked to 3D
  (`_pickSticker`, `_hoverAt` and `_turnInfo` returned early for `dim !== 3`),
  so a 4D–10D player could only press palette buttons or type the console.
  Now hovering a sticker on any hypercube lights its whole cell layer and the
  turn arrow badge names the rotation plane (`U(XW)`, `Y+(XW)`, …); dragging
  rotates that layer live and snaps one 90° turn. Because a 4D face has
  several valid rotation planes (24 orientations vs 4 in 3D), the drag
  direction selects the plane whose projected tangent best matches the
  pointer (near-edge-on planes with tiny tangents are skipped, alignment is
  primary among the remaining planes), the drag angle is clamped to 90° so one
  drag is one quarter turn, and hover/live preview work in both the quads
  (3D–6D) and billboards (7D–10D) renderers. Release streams the canonical
  token the server already accepts. `docs/QUALITY.md` D5 added and checked;
  `docs/INSIGHTS-Q3.md` section 8 cites MagicCube4D, CubeSimulator 4D and
  Hyperspeedcube (2 Jan 2027); `docs/PLAYING.md` documents the 4D+ controls.

## Verification

- Local gates on `5027bbf`: `node --check web/js/renderer.js
  scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs` 1541 keys in `id` and
  `en`, 1089 literal `t()` keys resolve; `node scripts/test-notation.mjs` ok
  (51 checks); `git diff --check` clean.
- Headless probes against the official v0.4.41 binary serving the worktree
  web: 4D hover `U(XW)` + drag `U(XW)` one history chip, perpendicular drag
  `U(ZW)'`, 5D `Y+(XW)`, 7D billboards `Y+(XW)`.
- Full `node scripts/smoke-ui.mjs --url http://127.0.0.1:8998 --room-flow`
  against the official v0.4.41 binary serving the worktree web passed
  `smoke-ui: 11 routes ok`, `EXIT=0` (~209 s), including
  `4D hover layer 1:1 (U(XW)) + arrow` and
  `4D drag turn → U(XW) + TPS 2.37` (an earlier run ~185 s also passed with
  `L(YZ)`).
- CI run `53241290867` on `5027bbf` succeeded on ubuntu, windows and macOS
  (core/server tests, WASM build, JS syntax, i18n, headless UI smoke, engine
  fixture cross-check, CLI smoke).
- CI run `53243870734` (ubuntu, windows, macOS) and release workflow run
  `53243876336` on tag `v0.4.42` (`cf06fff`) succeeded; the release workflow
  packaged and attached the Linux and Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `e61f8ffb36d09783f63359e51d76a1f990663594fad820d9519c49445f978179`, windows
  `f3d2ac417b6d37655faff9130581eac76940b58c49367ee8636b685b3285681e`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: `archive files ok: 46 web files + desktop entry + app
  icons`, `rubhysant 0.4.42`, `windows archive files ok`, noargs + desktop
  window on `:99` alive ≥ 8 s with internal servers ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8998 --room-flow` (script
  from tag `v0.4.42`) against the downloaded official v0.4.42 Linux binary on
  a fresh data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`, ~260 s):
  `4D hover layer 1:1 (U(XW)) + arrow`, `4D drag turn → U(XW) + TPS 2.50`,
  `practice 2 boards · cube-2 2.37 TPS · 3 bars`, and `profile-lang` version
  `"Version RUBHYSANT v0.4.42"`.
