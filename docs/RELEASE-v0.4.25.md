# RUBHYSANT v0.4.25 — a wall-clock board cannot be written after its window

Patch release on top of v0.4.24. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Added

- **The Studio tabs are wired as a tablist/tabpanel with roving tabindex**: the
  five Studio tabs had `role="tab"` and arrow-key support but every tab stayed
  in the Tab order, the tabs had no `id`/`aria-controls`, and the workspace was
  not a `role="tabpanel"`. Each tab now owns `id`/`aria-controls` and roving
  `tabindex` (0 selected, -1 others) and the workspace grid is a
  `role="tabpanel"` labelled by the selected tab; `studio-lang` smoke requires
  the `0|true|true` wiring on every tab.

## Fixed

- **A daily board dealt yesterday cannot write yesterday's record**: a daily
  session carries the UTC day its board was dealt on. A page left open past
  midnight was judged against that older day — it wrote `user.daily[<yesterday>]`,
  took a place on yesterday's daily board with a time set today, and stamped the
  stale date into the per-day consolation budget, so alternating a stale session
  with a fresh one reset `User.consolation_count` and the 10-a-day cap never
  applied. `daily_progress` now reports `stale_day`, the clear pays only today's
  consolation, writes no record and takes no row on the older day's board.

- **A session finished after its event closed cannot claim that event**:
  `POST /api/sessions` refuses a non-live event, but the completion had no time
  check, so a session opened before the close could be finished afterwards and
  still complete the challenge, add to the event clock, claim the event bonus and
  take rank #1 on the closed board (the official weekly board's champion with
  it). `event_progress` now reports `stale_event`; such a clear pays only the
  once-a-day consolation and records nothing.

## Verification

- `cargo test -p rubhysant-server` 73 passed (new
  `a_daily_board_from_another_day_cannot_write_that_day` and
  `an_event_board_from_a_closed_event_cannot_write_that_board`),
  `cargo test -p rubhysant-core` 23 passed, release build 0.4.25,
  `node scripts/check-i18n.mjs`, `node --check` on `web/js/pages/play.js` and
  `web/js/i18n.js`, `node scripts/smoke-ui.mjs` (11 routes + room-flow +
  room-duo + solo-witness + play-a11y + language steps), and a live probe
  against the release binary: the closed event's board went from 216 XP / 148
  credits with `counted: true` on v0.4.23 to the consolation only, challenge
  open, no bonus and no board row.
