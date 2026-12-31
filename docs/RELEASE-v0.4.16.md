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
- Downloaded official Linux v0.4.16 binary: `rubhysant 0.4.16`.
- Release workflow run `52910142889` on `8a4746f` succeeded (Linux desktop
  smoke before upload, Windows archive contents + `rubhysant.exe --version`,
  attach job uploaded archives, per-archive `.sha256` and
  `SHA256SUMS-packages`). CI run `52910137588` on `8a4746f` failed only on the
  new `shell-lang` focus-ring assertion: the smoke read `outlineStyle` from a
  `var()` shorthand, which CSSOM leaves empty; the shipped CSS itself was
  correct. Fixed in `1423127` (read `cssText`), CI run `52910678586` on
  `1423127` succeeded.
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.16-linux-x86_64.tar.gz` sha256
  `8ae236edcb3aea0a8c6d50fbbe7972e06b7709d8eb011adcc91ae968dc9f804f`,
  `rubhysant-v0.4.16-windows-x86_64.zip` sha256
  `b5e1d82239b6c7f34343dfa51a05e553597902a393886e0d4fbc00072a341247`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.16`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18925 --room-flow` (with the
  `1423127` smoke fix) against the downloaded official v0.4.16 Linux binary
  serving a fresh data dir: 11 routes + room-flow + room-duo + `solo-witness 11
  moves · 11 accepted flushes` + `play-a11y` + every language step, with
  `shell-lang ... focus ring button:focus-visible, a:focus-visible,
  [role="button"]:focus-visible, [role="tab` and `smoke-ui: 11 routes ok`.
