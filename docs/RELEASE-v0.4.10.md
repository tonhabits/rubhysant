# RUBHYSANT v0.4.10 — The LiveOps schedule moves with the clock

Patch release on top of v0.4.9. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Fixed

- **The Play LiveOps schedule no longer freezes at page load**: the card
  captured the running/next/ended event once when `/api/events` returned, so an
  event that ended while the page was open kept counting down to `00:00:00`
  under `Berakhir dalam` and never moved into the `Riwayat` / `History` row.
  Event selection now lives in the pure module `web/js/liveops.js`
  (`pickLiveops(events, nowAt)`) and is re-evaluated on every one-second tick,
  so the active row hands over to the next upcoming event and the ended board
  moves into history at the boundary without a reload. No new i18n keys
  (dictionaries stay at 1311).
- **Published-release audit**: new `docs/RELEASE-AUDIT.md` records the audit of
  all tags in `web/releases.json` against the live GitHub assets — every
  manifest hash matches `SHA256SUMS-packages`, and per-archive `.sha256` plus
  archive-smoke proof are present from v0.4.3 onward.

## Verification

- Node transition assertions on `pickLiveops`: before/after boundaries,
  overlapping events, upcoming + last selection — `liveops transition ok`.
- `node --check web/js/pages/play.js`; `node scripts/check-i18n.mjs` (1311 keys
  in id and en, 921 literal `t()` keys resolve).
- CI run `52844455753` on `b1359e6` succeeded (Ubuntu tests + UI smoke,
  Windows tests).
- GitHub release workflow run `52844463141` succeeded: Linux desktop smoke green
  before upload, Windows archive contents + `rubhysant.exe --version` green,
  attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.10-linux-x86_64.tar.gz` sha256
  `c70e1877d58c507e52ead83ed67e3b97c5f0f5bf74c6e4ca07a243e45d39e356`,
  `rubhysant-v0.4.10-windows-x86_64.zip` sha256
  `51846c41a37b73fb4e05e42a6737d98cb846eb8e8d3b0084e9b126922d59eff9`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 37 web files`, `rubhysant 0.4.10`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --room-flow` against the downloaded official
  v0.4.10 Linux binary: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y + every language step including `title-lang`, `smoke-ui: 11 routes ok`.

## Assets

- `rubhysant-v0.4.10-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.10-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.10
rubhysant manager use v0.4.10
```
