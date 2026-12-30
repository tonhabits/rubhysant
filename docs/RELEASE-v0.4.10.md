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
- CI and release workflow on `v0.4.10`: pending publication.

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
