# RUBHYSANT v0.4.36 — Home and bracket keys on focused lens sliders, spoken lens resets

Patch release on top of v0.4.35. Main-product keyboard and screen-reader
controls for the Play Lab dimensional lens; no schema or API change, so
existing data directories load unchanged.

## Added

- **`[` / `]` rotate the active lens plane while its slider is focused (main
  product)**: a focused 4D+ lens slider now handles `[` / `]` itself, rotating
  that plane by ±0.2 rad and force-syncing its value, output and
  `aria-valuetext` even while focused; outside inputs the keys behave as
  before. `docs/PLAYING.md` notes the keys work while a slider is focused, and
  `play-a11y` smoke sets two planes, focuses the second slider, presses `[`,
  and requires the second at about 0.5 rad (`29°`) while the first keeps
  `0.4`.
- **`Home` resets the focused lens plane (main product)**: on 4D+ lens
  sliders, `Home` zeroes that slider's plane (updating its value, output and
  `aria-valuetext` even while focused) and `Shift+Home` resets every lens plane
  from inside the slider; outside inputs `Home` / `Shift+Home` keep resetting
  the camera / all lens planes. `docs/PLAYING.md` documents both keys, and
  `play-a11y` smoke sets two planes, focuses the second slider, presses
  `Home`, and requires the second at `0°` while the first keeps `0.4`.

## Fixed

- **Lens resets are announced through the live region**: `resetLens()` now
  announces `Semua lensa dimensi direset.` / `All dimensional lenses reset.`
  and `resetLensPlane()` announces `Lensa XW direset.` / `Lens XW reset.` with
  the plane name (`play.say.lensReset`, `play.say.lensResetPlane`) for the
  global button, a lens row's `↺` button and `Home` on a focused lens slider.
  `docs/PLAYING.md` notes the resets are spoken, and `play-a11y` smoke requires
  the live region to name the global reset, the button's plane reset, and the
  focused-slider `Home` plane reset.

## Verification

- `node --check` on the changed client modules and `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1427 keys in `id` and `en`, 996 literal `t()`
  keys resolve).
- Each increment passed full `smoke-ui --room-flow` against the official
  v0.4.35 binary serving this worktree's web on a fresh data dir:
  `smoke-ui: 11 routes ok`, `EXIT=0` (`play-a11y ... lens reset 3/3 + spoken` ·
  `per-plane reset Reset lensa XW → 0, other kept + Home/[ on slider +
  spoken`).
- The full main `smoke-ui --room-flow` and the archive smoke run on the
  downloaded v0.4.36 artifacts in the proof turn. CI and release workflow on
  tag `v0.4.36` were pending at bump time.
- CI run `53114053762` on `44b0368` succeeded (ubuntu, windows, macOS: core and
  server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke); release
  workflow run `53114059521` succeeded and attached the Linux and Windows
  archives, their per-archive `.sha256` files and `SHA256SUMS-packages`.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `1a9323c5988e0a647ae2917c97c0d7d29540b6d2736b5fd4c1a4d55a1955346b`, windows
  `842cdb7abc2c5f77e733a716fb617fd040bd132c7e66839f162c3c0e1e7c2545`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.36`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8997 --room-flow` (script
  from tag `v0.4.36`) against the downloaded official v0.4.36 binary on a fresh
  data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`): `play-a11y` lens reset
  `3/3 + spoken` · per-plane reset `Reset lensa XW → 0, other kept + Home/[ on
  slider + spoken` · missed record `"Rekor tetap 2.68s — terpaut 2.22s."` ·
  scramble sequence `11 tokens + copy` · `4D view roll 0.350→0.700` · console
  ↑ recall; and `profile-lang` version `"Version RUBHYSANT v0.4.36"`.
