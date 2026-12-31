# RUBHYSANT v0.4.15 — footer and Profile show the running server version

Patch release on top of v0.4.14. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Fixed

- **The footer and Profile show the version the server is actually running**:
  the footer translation strings hardcoded `RUBHYSANT v0.4.5` in both languages
  (so once `applyI18nDom()` ran, the fresh `index.html` version was overwritten
  with a version from eight releases ago) and the Profile settings row hardcoded
  `RUBHYSANT v0.1.0`. The footer strings now carry a `{version}` placeholder fed
  by `setAppVersion()` from `GET /api/version` during boot (re-applied on every
  language toggle), and the Profile row prints `RUBHYSANT v<app.version>`. The
  `profile-lang` smoke step requires the Profile row to equal the server's
  `/api/version`, and `shell-lang` requires the English footer to carry a real
  semver and never `v0.4.5`.

## Verification

- `node --check web/js/i18n.js web/js/main.js web/js/pages/profile.js scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1358 keys in `id` and `en`, 944 literal `t()`).
- Downloaded official Linux v0.4.15 binary: `rubhysant 0.4.15`.
- CI run `52906223828` on `b7853df` succeeded; release workflow run
  `52906230190` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.15-linux-x86_64.tar.gz` sha256
  `6226447e656a5663869f880feda8f9198e12af81157af2a95fab44b1d06d8392`,
  `rubhysant-v0.4.15-windows-x86_64.zip` sha256
  `8849327e3c20403c315795383915127e8fce3a7c259bd45ae9b19a099d8f4f47`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.15`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18921 --room-flow` against
  the downloaded official v0.4.15 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness 11 moves · 11 accepted
  flushes` + `play-a11y` + every language step, with
  `profile-lang ... version "Version RUBHYSANT v0.4.15"` and `shell-lang`
  accepting the English footer semver, `smoke-ui: 11 routes ok`.
