# RUBHYSANT v0.4.16 — keyboard focus is always visible

Patch release on top of v0.4.15. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Added

- **Keyboard focus is always visible**: only `.ladder-node` and
  `.puzzle-pick-item` had an explicit `:focus-visible` outline, so a keyboard or
  switch user tabbing through buttons, links, tabs, inputs, selects or textareas
  relied on the browser's default ring on a dark theme (and range inputs had
  `outline: none` with no replacement). The stylesheet now gives every button,
  link, `role="button"`, `role="tab"`, input, select and textarea a 2px cyan
  `:focus-visible` outline with 2px offset; the `shell-lang` smoke step requires
  the button `:focus-visible` outline rule to be present in the shipped
  stylesheet.

## Verification

- `node --check scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs` (1358 keys
  in `id` and `en`, 944 literal `t()`).
- CI and release workflow on `v0.4.16`: pending publication.
