# RUBHYSANT v0.4.17 — modals keep keyboard focus inside the dialog

Patch release on top of v0.4.16. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **Modals keep keyboard focus inside the dialog**: `openModal` moved focus into
  the dialog and closed on Escape, but Tab walked straight out of it into the
  page behind the backdrop. Every modal (Settings, Shortcuts, Notifications,
  Command Palette, confirm dialogs, page forms) now wraps Tab and Shift+Tab
  between its first and last visible focusable controls, and pulls focus back
  inside if it was outside; the `shell-lang` smoke step tabs off the last
  control of the open Settings modal and requires focus to land on the first.

## Verification

- `node --check web/js/ui.js scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs`
  (1358 keys in `id` and `en`, 944 literal `t()`).
- Downloaded official Linux v0.4.17 binary: `rubhysant 0.4.17`.
- CI run `52912930666` on `8dbd5ed` succeeded; release workflow run
  `52912937267` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.17-linux-x86_64.tar.gz` sha256
  `fbf14d68170697c689ef1334447c412805e9a75072f3b8025633b773f86a7499`,
  `rubhysant-v0.4.17-windows-x86_64.zip` sha256
  `ec51b4272f6ee3010ef896bc5f2b6d45ee00efdabbe444e17d7d4005d7368768`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.17`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18929 --room-flow` against
  the downloaded official v0.4.17 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness 11 moves · 11 accepted
  flushes` + `play-a11y` + every language step, with `shell-lang ... focus trap
  wrapped 12` and `smoke-ui: 11 routes ok`.
