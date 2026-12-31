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
- CI and release workflow on `v0.4.17`: pending publication.
