# RUBHYSANT v0.4.19 — route title keeps the RUBHYSANT tagline

Patch release on top of v0.4.18. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Fixed

- **The per-route title keeps the RUBHYSANT tagline**: v0.4.18 replaced
  `document.title` with `<route heading> — RUBHYSANT`, which dropped the
  `A Living Rubik Universe` / `Semesta Rubik yang Hidup` tagline the shell
  smoke step already required (CI run `52917104888` failed on `shell-lang`).
  `renderRoute` now sets `<route heading> — <shell.docTitle>` (for example
  `Explorer Profile — RUBHYSANT — A Living Rubik Universe`), so the route name
  and the tagline are both present in either language; `profile-lang` still
  requires `Explorer Profile` and `RUBHYSANT` in the title.

## Verification

- `node --check web/js/main.js scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs`
  (1358 keys in `id` and `en`, 944 literal `t()`).
- Downloaded official Linux v0.4.19 binary: `rubhysant 0.4.19`.
- CI run `52917934544` on `eb629f8` succeeded; release workflow run
  `52917939735` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.19-linux-x86_64.tar.gz` sha256
  `bc66119ab787a989f00ecbebf4b82d4876b0b0b0fec1f3100f7755e3f99f8dbf`,
  `rubhysant-v0.4.19-windows-x86_64.zip` sha256
  `c974ced18523b5a66b70cbf7b13ce7d0c5a434ecdde71438dbcd76b37d81caa2`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.19`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18933 --room-flow` against
  the downloaded official v0.4.19 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness 11 moves · 11 accepted
  flushes` + `play-a11y` + every language step, with `profile-lang ... title
  "Explorer Profile — RUBHYSANT — A Living Rubik Universe"`, `shell-lang` title
  requirement satisfied, `smoke-ui: 11 routes ok`.
