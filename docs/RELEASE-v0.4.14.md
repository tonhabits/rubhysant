# RUBHYSANT v0.4.14 — settings toggles announce their state

Patch release on top of v0.4.13. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **Settings toggles announce their state, not just their label** (insight
  cycle #6, Blind Gaming catalog 2026-12-31): the Profile settings buttons for
  sound and auto-rotate changed their text between on and off but exposed no
  pressed state to a screen reader, and the Settings modal checkboxes had no
  switch role. Both Profile toggles now carry `aria-pressed` and update it on
  click; every Settings modal toggle is a `role="switch"` checkbox with
  `aria-checked` kept in sync. The `profile-lang` smoke step requires the
  `aria-pressed` attributes and records their values, and `shell-lang` requires
  the switches inside the Settings modal.

## Verification

- `node --check web/js/pages/profile.js web/js/settings-ui.js scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1358 keys in `id` and `en`, 944 literal `t()`).
- Downloaded official Linux v0.4.14 binary: `rubhysant 0.4.14`.
- CI run `52903359445` on `0e5edae` succeeded; release workflow run
  `52903366394` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.14-linux-x86_64.tar.gz` sha256
  `7f3266842e49aba969f17c0b9c4be2b33a8763d2893aa84bd4248ca754fcf4fa`,
  `rubhysant-v0.4.14-windows-x86_64.zip` sha256
  `b6bf0dfc082f6d120d329631cb103c43607541faef1bbf229eac68e6d9bdd135`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.14`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18917 --room-flow` against
  the downloaded official v0.4.14 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness 11 moves · 11 accepted
  flushes` + `play-a11y` + every language step, with
  `profile-lang page 2537 chars · replay buttons 2 · pressed ["true","true"]`
  and `shell-lang ... settings 648 chars · switches 1`, `smoke-ui: 11 routes
  ok`.
