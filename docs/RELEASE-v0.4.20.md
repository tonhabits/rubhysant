# RUBHYSANT v0.4.20 — Settings tabs are a real tablist/tabpanel

Patch release on top of v0.4.19. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **The Settings modal tabs are a real tablist/tabpanel**: the four tabs had
  `role="tab"` and `aria-selected` but the list had no accessible name, the
  panel had no `role="tabpanel"`/`id`/`aria-labelledby`, and every tab stayed in
  the Tab order. The list is now labelled by `settings.title`, each tab owns
  `id`/`aria-controls` and roving `tabindex` (0 for the selected tab, -1 for the
  rest, so arrow keys move and Tab exits), and the body is a
  `role="tabpanel"` wired back to the selected tab. `shell-lang` smoke requires
  the tablist label, matching `aria-controls`/`aria-labelledby` ids and
  `tabIndex 0` on the selected tab.

## Verification

- `node --check web/js/settings-ui.js scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1358 keys in `id` and `en`, 945 literal `t()`).
- Downloaded official Linux v0.4.20 binary: `rubhysant 0.4.20`.
- CI run `52921872712` on `7914322` succeeded; release workflow run
  `52921877570` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`). CI on the v0.4.19 proof
  commit `e207ea5` failed only on a transient `403` from `api.github.com` while
  the Manager smoke page fetched releases (unrelated to the release).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.20-linux-x86_64.tar.gz` sha256
  `9920bbf4aa9ab9786766989e5fa903e50d0d6816f1f7cf5fdfa6e9d8e29039b7`,
  `rubhysant-v0.4.20-windows-x86_64.zip` sha256
  `02a2f89677c161952c3838e12f4708a87b396529897b2a13ce110d45358d2975`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.20`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18937 --room-flow` against
  the downloaded official v0.4.20 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness 11 moves · 11 accepted
  flushes` + `play-a11y` + every language step, with `shell-lang ... tabs
  Experience Settings|true|true|0` and `smoke-ui: 11 routes ok`.
