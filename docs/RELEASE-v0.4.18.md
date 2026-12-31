# RUBHYSANT v0.4.18 — each route names its page

Patch release on top of v0.4.17. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **Each route names its page in the browser tab and for screen readers**:
  `document.title` stayed the static `RUBHYSANT — Semesta Rubik yang Hidup`
  after navigation. `renderRoute` now sets `document.title` to
  `<route heading> — RUBHYSANT` in the current language on every navigation and
  language toggle; the `profile-lang` smoke step requires the English Profile
  title (`Explorer Profile — RUBHYSANT`).

## Verification

- `node --check web/js/main.js scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs`
  (1358 keys in `id` and `en`, 944 literal `t()`).
- CI and release workflow on `v0.4.18`: pending publication.
