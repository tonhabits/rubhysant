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
- CI and release workflow on `v0.4.14`: pending publication.
