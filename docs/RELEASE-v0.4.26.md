# RUBHYSANT v0.4.26 — the sign-in gate and Studio tabs are wired tablists

Patch release on top of v0.4.25. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Fixed

- **The sign-in gate is a real ARIA tablist**: the three entry tabs (`Masuk` /
  `Daftar` / `Tamu`) sat in a `role="tablist"` with `role="tab"`, but that was
  all — every tab stayed in the Tab order, none of them said which one was
  selected, they had no `id`/`aria-controls`, the form below was not a
  `role="tabpanel"` and the tab bar had no arrow-key handling. Each tab now
  carries `aria-selected`, `id`/`aria-controls` and a roving `tabindex` (0 for
  the selected one, -1 for the rest), the card body is a `role="tabpanel"`
  labelled by the selected tab, `setAuthTab` keeps all of it in sync on click
  and on ArrowLeft/ArrowRight, and the tablist itself is labelled
  (`auth.tabsAria`, a new bilingual key).

- **The Studio tabs wiring shipped in v0.4.25 is now enforced by smoke**: each
  Studio tab owns `id`/`aria-controls` and a roving `tabindex`, and the
  workspace grid is the `role="tabpanel"` labelled by the selected tab; the
  `studio-lang` smoke step now requires `0|true|true` on every Studio tab. This
  completes the tab wiring for the Settings (v0.4.20), Arena (v0.4.23),
  Masukan (v0.4.24) and Studio (v0.4.25) bars, plus the sign-in gate.

## Verification

- `node --check` on `web/js/pages/studio.js`, `web/js/main.js`,
  `web/js/i18n.js`, `scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs`
  (1369 keys in `id` and `en`, 948 literal `t()`, every server notification,
  activity, rank and API error key resolves).
- `node scripts/smoke-ui.mjs --room-flow`: 11 routes + room-flow + room-duo +
  solo-witness + play-a11y + the language steps. `studio-lang` now requires
  `0|true|true` (selected tab in the tab order, `aria-controls` matching the
  panel id, panel `aria-labelledby` matching the tab id) on every Studio tab,
  and `shell-lang` requires the sign-in gate wiring
  `1|0|2|true|true|true|true` after clicking the register tab — one selected
  tab, tabIndex 0, the other two at -1, matching ids in both directions, and
  `tablist` / `tabpanel` roles.
- `cargo test -p rubhysant-server` and `cargo test -p rubhysant-core`,
  `cargo build --release -p rubhysant-cli` 0.4.26.

## Published release verification

- CI run `52957751604` on `0fd6b30` succeeded; release workflow run
  `52957756101` succeeded and attached the Linux and Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `9ef25cbaa3a7601af0a65f0d1ac2a67307cddcb44f3a798e0f24cafe7777b709`,
  windows
  `a783c0777c84ad486b8ed8b5e3584cab450e6ca80a7d98e14aa2000513b42e86`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.26`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18957 --room-flow` against
  the downloaded official v0.4.26 binary on a fresh data dir reported
  `smoke-ui: 11 routes ok` (room-flow, room-duo, solo-witness, play-a11y and
  all language steps, including `shell-lang` auth wiring and `studio-lang`
  Studio tab wiring, `err-lang` en/id). A first pass hit a transient
  `err-lang` id miss from the harness's page-load race; the rerun passed both
  languages.
