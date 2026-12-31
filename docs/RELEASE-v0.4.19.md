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
- CI and release workflow on `v0.4.19`: pending publication.
