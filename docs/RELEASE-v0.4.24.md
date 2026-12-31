# RUBHYSANT v0.4.24 — Masukan board tabs are a wired tablist/tabpanel

Patch release on top of v0.4.23. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **The Masukan board tabs are wired as a tablist/tabpanel with roving
  tabindex**: the Feedback tabs had `role="tab"` and arrow-key support but every
  tab stayed in the Tab order, the tabs had no `id`/`aria-controls`, and the
  content area was not a `role="tabpanel"`. Each tab now owns
  `id`/`aria-controls` and roving `tabindex` (0 selected, -1 others) and the
  content area is `role="tabpanel"` labelled by the selected tab; the
  `feedback-lang` smoke step requires the `0|true|true` wiring.

## Verification

- `node --check web/js/pages/feedback.js scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1362 keys in `id` and `en`, 946 literal `t()`).
- CI and release workflow on `v0.4.24`: pending publication.
