# RUBHYSANT v0.4.5 — A missing translation no longer ships as its own key

Patch release on top of v0.4.4, shipping the i18n fix (`d67362f`) that was on
`main` after the v0.4.4 tag. No schema or API breaking changes; user data in the
stable data directory is untouched.

## Root cause

`t()` falls back to the key it was handed, so a string that never made it into
`web/js/i18n.js` renders itself. The Studio's Replay Theatre card was shipping
the literal heading `studio.replay` in Indonesian and English alike
(`studio.js:349`; 219 keys per dictionary, one literal `t()` key missing).

## Fixed

- **Translation key added**: `studio.replay` exists in both dictionaries
  (`Teater Replay` / `Replay Theatre`).
- **Dictionary gate**: `scripts/check-i18n.mjs` fails when the `id` and `en`
  dictionaries drift apart, when an entry is empty or duplicated, or when a
  literal `t('key')` anywhere in `web/js` has no string in either language
  (dynamic calls such as `t('auth.submit.' + tab)` are skipped). CI runs it next
  to `node --check`.
- **UI smoke catches leaked keys**: `scripts/smoke-ui.mjs` rejects any route
  whose rendered text contains a namespace-shaped undefined key token, proved
  by deleting a rendered key on purpose (`rendered an undefined i18n key:
  obs.rules`).
- **Screen-reader smoke waits for speech**: the `play-a11y` step polled the live
  region after a fixed 200–250 ms sleep and flaked once on a loaded machine
  (`the English board summary was not English: ""`); it now waits up to 2 s for
  the announcement after **Baca papan** / **Read board** instead of racing the
  timer.

## Verification

- `node scripts/check-i18n.mjs`: `i18n ok: 220 keys in id and 220 in en, 138
  literal t() keys all resolve` (fails pre-fix with `FAIL missing id string for
  t('studio.replay')`).
- `cargo test -p rubhysant-core`: 23 passed; `cargo test -p rubhysant-server`:
  52 passed.
- `cargo build --release -p rubhysant-cli` clean.
- `node scripts/smoke-ui.mjs --room-flow`: 11 routes + room-flow + room-duo +
  solo-witness + play-a11y; two consecutive runs green after the wait fix.
- GitHub release workflow run `52706844394` succeeded: Linux desktop smoke
  green before upload, Windows archive contents + `rubhysant.exe --version`
  green, attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.5-linux-x86_64.tar.gz` sha256
  `f74789dfd34a5efb0ef02396e0b2ce6e9536a45176c35ab9b2ce0bbfbd0a5566`,
  `rubhysant-v0.4.5-windows-x86_64.zip` sha256
  `7fe275b6e3a89526da463deec54c7e083beb4a59f309c4a0affd98eb706f5aea`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.5`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.

## Assets

- `rubhysant-v0.4.5-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.5-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.5
rubhysant manager use v0.4.5
```
