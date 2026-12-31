# RUBHYSANT v0.4.22 — Manager no longer calls GitHub from the browser

Patch release on top of v0.4.21 (which is superseded: its release workflow
succeeded, but CI run `52929898317` failed only on a transient `403` from
`api.github.com` in the Manager smoke page). No schema or API breaking changes;
user data in the stable data directory is untouched.

## Fixed

- **The Manager page no longer calls GitHub from the browser on load**: the
  version picker fetched `https://api.github.com/repos/tonhabits/rubhysant/releases`
  on every visit, so an unauthenticated rate limit (HTTP 403) surfaced as a page
  error — it failed the headless UI smoke twice in CI (runs `52919598871` and
  `52929898317`) while every check passed — and every visit leaked a third-party
  request. The picker now builds its list from the bundled `web/releases.json`
  manifest, which is updated with hashes in each release's proof commit; the
  GitHub merge path stays dormant for a future opt-in refresh.

## Verification

- `node --check web/js/pages/manager.js`; `node scripts/check-i18n.mjs` (1362
  keys in `id` and `en`, 946 literal `t()`).
- Downloaded official Linux v0.4.22 binary: `rubhysant 0.4.22`.
- CI run `52931457938` on `4e45a70` succeeded; release workflow run
  `52931466214` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.22-linux-x86_64.tar.gz` sha256
  `2f5005e5d59b86a055dfb76629be6410c9304ddef9f67f761af876fcb0d8eafb`,
  `rubhysant-v0.4.22-windows-x86_64.zip` sha256
  `9a42f006231c39028461541fc817b2e5e8a08ed8673a23b2699b86faf7956cff`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.22`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18941 --room-flow` against
  the downloaded official v0.4.22 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness live stream chip ok · 11 moves
  · 11 accepted flushes` + `play-a11y` + every language step with no page
  error, `smoke-ui: 11 routes ok`.
