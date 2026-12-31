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
- CI and release workflow on `v0.4.20`: pending publication.
