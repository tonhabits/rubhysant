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
- CI and the release workflow on `v0.4.32` (pending proof commit); CI runs
  `cargo test -p rubhysant-core`, `cargo test -p rubhysant-server`, the CLI
  build, JS syntax, `check-i18n` and the headless UI smoke (`commons-lang`
  channel tablist, `commons-a11y` form labels, `feedback-lang` filter names,
  `bazaar-lang` filters/colours, `observatory-lang` weekly rule, `play-a11y`
  filters/timer/result).
