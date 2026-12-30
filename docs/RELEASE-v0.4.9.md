# RUBHYSANT v0.4.9 — The LiveOps schedule remembers the last ended board

Patch release on top of v0.4.8. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Added

- **Last ended board in the Play LiveOps schedule**: the **Jadwal LiveOps** /
  **LiveOps schedule** card on Play now lists the most recent event that already
  ended (`GET /api/events`, sorted by `ends_at`), with its localized title and
  end date. The row uses the existing `play.history` label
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
- CI run `52833188861` on `23995e2` succeeded (Ubuntu tests + UI smoke,
  Windows tests).
- GitHub release workflow run `52833195305` succeeded: Linux desktop smoke green
  before upload, Windows archive contents + `rubhysant.exe --version` green,
  attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.9-linux-x86_64.tar.gz` sha256
  `7b67cd669dc57b75cd112bbd0699d80800ec0dee802715cba0a207265c8b573a`,
  `rubhysant-v0.4.9-windows-x86_64.zip` sha256
  `3271d4c792966cd3cba08865b17356c5028b65c4717fc303bcbc3f215392fa1e`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.9`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --room-flow` against the downloaded official
  v0.4.9 Linux binary: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y + every language step including `title-lang`, `smoke-ui: 11 routes ok`.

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
