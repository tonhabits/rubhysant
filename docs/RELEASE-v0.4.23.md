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
- Downloaded official Linux v0.4.23 binary: `rubhysant 0.4.23`.
- Release workflow run `52936585523` on `4c8e458` succeeded (Linux desktop
  smoke before upload, Windows archive contents + `rubhysant.exe --version`,
  attach job uploaded archives, per-archive `.sha256` and
  `SHA256SUMS-packages`). CI run `52936577109` on `4c8e458`: ubuntu (including
  headless UI smoke with the new `arena-lang` tab wiring check) and windows
  passed, macOS was cancelled by the runner queue; the rerun of the failed job
  succeeded.
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.23-linux-x86_64.tar.gz` sha256
  `36e504b0aaae6638ef8e0b80f98099836904710fc8ad3806c31201d2b1565c8d`,
  `rubhysant-v0.4.23-windows-x86_64.zip` sha256
  `35f64b5547dd7d56cd494ce9e96a16e2325bafdc405019fcd8e88ef22fbc019e`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.23`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18945 --room-flow` against
  the downloaded official v0.4.23 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + solo-witness + `play-a11y` + every language
  step, with `arena-lang` accepting the new tablist/tabpanel wiring on all
  three tabs and `smoke-ui: 11 routes ok`.
