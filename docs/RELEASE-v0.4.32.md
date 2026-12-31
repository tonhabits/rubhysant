# RUBHYSANT v0.4.32 — weekly rollover in the rules card, Commons channel tablist, accessible Feedback/Bazaar/Commons controls

Patch release on top of v0.4.31. Client-only plus one server test addition; no
schema or API breaking change, so existing data directories load unchanged.

## Added

- **The Observatory rules card names the weekly rollover**: `GET /api/rules`
  publishes `weekly_event_reset_day` (`monday`) and
  `weekly_event_reset_utc_hour` (0), but the *Aturan & Keadilan* / *Rules &
  Fair Play* card omitted them. The card now prints `obs.rules.weekly` with the
  weekday rendered from the machine value in the player's language
  (`weekdayName()` in `observatory.js`), and the free-board line takes its
  allowance from the same payload. The `/api/rules` test pins both weekly
  fields beside the community allowances.

## Fixed

- **The Commons channel strip is a real tablist**: the channel row was bare
  buttons whose state lived in a CSS class, with no labelled owner for the
  board below and no arrow-key navigation. The strip is now a labelled
  `role="tablist"` (`commons.channelAria`) whose channels are `role="tab"`
  with `aria-selected`, `aria-controls` and a roving tabindex, with the posts
  panel as a matching `role="tabpanel"`. The Play move filter (Semua /
  Sederhana / Kompleks) and the Manager documentation chips carry
  `aria-pressed`; `wireTablist()` moved into `web/js/ui.js` so Arena no longer
  keeps a private copy. `commons-lang` smoke requires the labelled tablist with
  one selected tab and matching panel; `play-a11y` requires all three move
  filters to report `aria-pressed`.

- **The Masukan board filters have accessible names and pressed state**: the
  status select, sort select and search input had no `aria-label`, and kind
  filter chips plus form kind buttons only showed active state via CSS. They
  now carry `aria-label` (`fb.filter.statusAria`, `fb.filter.sortAria`,
  `fb.search`) and `aria-pressed`; `feedback-lang` smoke checks the names and
  that exactly one kind chip reports pressed.

- **The Bazaar filters and publish colour pickers have accessible names**:
  category tabs and the My Collection toggle report `aria-pressed`, the search
  input and sort select are named (`common.search`, `bazaar.sortAria`), and
  every skin/skyline colour picker in the publish modal carries a bilingual
  label (`bazaar.f.colorAria`, `bazaar.f.accentAria`); `bazaar-lang` smoke
  checks the names/pressed state and that every colour input is labelled.

- **The Commons forms give every field its own accessible name**: the comment
  input relied on its placeholder alone and the Write Transmission / New Crew
  modals only had sibling `<label>` text. Every field now carries an
  `aria-label` reusing the existing bilingual keys; a new `commons-a11y` smoke
  step opens both modals and requires every field labelled.

- **The Play a11y smoke survives the result announcement**: `announce()` clears
  the live region and writes the next text 40 ms later, so `play-a11y` could
  read the region during that gap; it now waits for solved/result text.

## Verification

- `node --check` on `web/js/ui.js`, `web/js/pages/commons.js`,
  `web/js/pages/arena.js`, `web/js/pages/play.js`, `web/js/pages/manager.js`,
  `web/js/pages/observatory.js`, `web/js/pages/feedback.js`,
  `web/js/pages/bazaar.js`, `web/js/i18n.js`, `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1391 keys in `id` and `en`, 967 literal `t()`
  keys resolve).
- CI run `53027423352` on `66b0561` succeeded (ubuntu, windows, macOS: core and
  server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke); release
  workflow run `53027429031` succeeded and attached the Linux and Windows
  archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `3be709de6382b3434f4a260b30a1a179ff599697544a5245863d5ca5b8f68a54`,
  windows
  `093c03101cc79452bc73ac4a2e58c1832061d5647459c25e05eb919363a5ce22`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.32`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18969 --room-flow` against
  the downloaded official v0.4.32 binary on a fresh data dir reported
  `smoke-ui: 11 routes ok` (room-flow, room-duo, solo-witness, play-a11y and
  all language steps; `play-a11y ... filters 3/3`, `commons-a11y comment input
  + new post + new crew fields labelled`, `feedback-lang ... filters 2 · kinds
  5/5`, `bazaar-lang ... filters 6/6 · pressed 1 · publish modal 135 chars ·
  colours 6/6`, `observatory-lang observatory 3123 chars`, `commons-lang
  commons 6642 chars · channels 7 · selected 1 · Transmission channels`).
