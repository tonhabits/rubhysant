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
- CI and release workflow on `v0.4.22`: pending publication.
