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
- CI and release workflow on `v0.4.15`: pending publication.
