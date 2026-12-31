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
- Downloaded official Linux v0.4.24 binary: `rubhysant 0.4.24`.
- Release workflow run `52943298918` on `2dae61b` succeeded (Linux desktop
  smoke before upload, Windows archive contents + `rubhysant.exe --version`,
  attach job uploaded archives, per-archive `.sha256` and
  `SHA256SUMS-packages`). CI run `52943292429` on `2dae61b`: ubuntu (with the
  new `feedback-lang` tab wiring check) and windows passed; macOS was cancelled
  by the runner queue and the rerun succeeded.
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.24-linux-x86_64.tar.gz` sha256
  `e9e53b131bc9af03cb1707906dd2acc115bd08481018fb79ef9519d134fa8987`,
  `rubhysant-v0.4.24-windows-x86_64.zip` sha256
  `dd3320cfe76a856fd65bd9fb1f640cd469733414a0681544e954c326733a52b4`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.24`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18949 --room-flow` against
  the downloaded official v0.4.24 Linux binary serving a fresh data dir: first
  run hit one transient `chat-lang` race (read the Commons chat before the
  language switch painted); rerun passed 11 routes + room-flow + room-duo +
  solo-witness + `play-a11y` + every language step, with `feedback-lang ...
  tabs 0|true|true` and `smoke-ui: 11 routes ok`.
