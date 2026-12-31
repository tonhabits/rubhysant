# RUBHYSANT v0.4.23 — Arena tabs are a wired tablist/tabpanel

Patch release on top of v0.4.22. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **The Arena tabs are wired as a tablist/tabpanel with roving tabindex**: the
  main Arena tabs and the leaderboard scope tabs had `role="tab"` and arrow-key
  support but every tab stayed in the Tab order, the tabs had no
  `id`/`aria-controls`, and the content area was not a `role="tabpanel"`. Each
  main tab now owns `id`/`aria-controls` and roving `tabindex` (0 selected, -1
  others), the content area is `role="tabpanel"` labelled by the selected tab,
  and the scope tabs also use roving `tabindex`; `arena-lang` smoke requires
  `tabIndex 0` and matching `aria-controls`/`aria-labelledby` ids on all three
  tabs.

## Verification

- `node --check web/js/pages/arena.js scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1362 keys in `id` and `en`, 946 literal `t()`).
- CI and release workflow on `v0.4.23`: pending publication.
