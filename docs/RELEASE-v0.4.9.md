# RUBHYSANT v0.4.9 — The LiveOps schedule remembers the last ended board

Patch release on top of v0.4.8. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Added

- **Last ended board in the Play LiveOps schedule**: the **Jadwal LiveOps** /
  **LiveOps schedule** card on Play now lists the most recent event that already
  ended (`GET /api/events`, sorted by `ends_at`), with its localized title and
  end date. The row uses the existing `play.history` / `play.history` label
  (`Riwayat` / `History`), so both dictionaries stay at 1311 keys, and it
  follows the language toggle with the rest of the card. No new endpoint or
  schema field was needed.

## Verification

- `node --check web/js/pages/play.js`; `node scripts/check-i18n.mjs` (1311 keys
  in id and en, 921 literal `t()` keys resolve).
- Temporary smoke copy against a server started on a copy of the stable
  universe (which has the ended `evt-klein` event) asserts `Riwayat` and the
  Indonesian title in Indonesian mode, then `History` + `Klein Knot` after
  switching to English: `play-a11y` green, `smoke-ui: 11 routes ok`.
- CI and release workflow on `v0.4.9`: pending publication.

## Assets

- `rubhysant-v0.4.9-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.9-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.9
rubhysant manager use v0.4.9
```
