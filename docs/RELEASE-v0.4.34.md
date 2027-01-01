# RUBHYSANT v0.4.34 — move-console command history, active lens plane marker, record board place and caller standing

Patch release on top of v0.4.33. Main-product Play Lab controls plus additive
leaderboard fields on two responses; no schema or API breaking change, so
existing data directories load unchanged.

## Added

- **Move-console command history (main product)**: the Play Lab move console
  now remembers commands typed in the session. `↑` recalls the previous command
  (skipping an immediate repeat), `↓` walks forward and restores the partial
  draft that was in the box when recall started. The shortcuts overlay lists
  `↑ / ↓` (`shortcuts.nav.10`, `shortcuts.keys.consoleHistory`) and
  `docs/PLAYING.md` documents both. `play-a11y` smoke types `R` in 4D,
  requires `↑` to recall `R`, stay at the oldest entry, `↓` to return to the
  draft, and a fresh draft to survive recall.
- **Active lens plane marker (main product)**: after the lens panel learned to
  rotate the plane whose slider was focused or moved, the active `.lens-row`
  now carries the `active` class (cyan label and output) and
  `aria-current="true"`; `syncLensActive()` runs on build, focus and input so
  the marker follows the chosen plane while `[` / `]` keep rotating it.
  `play-a11y` smoke requires exactly the second lens row to be marked
  active/current after it is focused and rotated.
- **The result card names the row a record just took**: `POST
  /api/sessions/{id}/complete` now returns `leaderboard_place { scope,
  puzzle_id, rank, total }`, read after the run is stored from the same
  per-user best-run rule (`leaderboard_rows`) that `GET /api/leaderboards`
  serves. A run that may not record (assisted, unpaced, unwitnessed, custom
  board, stale board, repeat-prize practice lap) holds no place and reports
  `null`. The Play card prints `Peringkat #3 dari 6 di papan Kubus 2×2.` /
  `Rank #3 of 6 on the Cube 2×2 board.` under the record line
  (`data-board="place"`) and the polite live region speaks it. New keys
  `play.boardPlace`, `play.say.boardPlace`.
- **The board answers with your own standing, not just the top rows**: `GET
  /api/leaderboards` now returns `me { rank, total }` for the signed-in caller
  (null when signed out or when the caller holds no row on that board), read
  from the same full list the rows are cut from, plus `total` for every scope.
  The Arena board prints `Peringkatmu #n dari m di papan ini.` / `You are rank
  #n of m on this board.` whenever the caller's row is not among the visible
  ones. New key `arena.myPlace`.

## Verification

- `node --check` on the changed client modules and `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1421 keys in `id` and `en`, 990 literal `t()`
  keys resolve).
- The client increments were each verified on the official v0.4.33 binary
  serving the tag `web/` copy with the increment applied: `play-a11y ... lens
  ] rotates active 0.7 + marker` and `play-a11y ... console ↑ recalls command +
  keeps draft`, `smoke-ui: 11 routes ok`.
- The full main `smoke-ui --room-flow` and the archive smoke run on the
  downloaded v0.4.34 artifacts because the post-v0.4.33 server fields
  (`leaderboard_place`, board `me` / `total`, `personal_best.gap_ms`) are
  required by the main web client and are first present in this release's
  binary. CI and release workflow on tag `v0.4.34` were pending at bump time.
