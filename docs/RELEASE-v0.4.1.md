# RUBHYSANT v0.4.1 — Watched pace, bounded rewards

Patch release on top of v0.4.0. No schema or API breaking changes; the Manager
picks it up like any other release. Every addition is opt-in or additive, so an
older client keeps working against this server.

## Added

- **Per-move submission (`POST /api/sessions/{id}/move`).** The Play page
  streams the board's move history to the server as moves land (150 ms debounce,
  full history so an undo shortens the log, flushed before `/complete`). The
  server stamps each new token with its own arrival clock (`Session.move_log`,
  `MoveStamp`) and a completion reports `witnessed: true` only when the streamed
  log matches the submitted `moves` token-for-token. A witnessed run's `paced`
  is the span the server watched, not the number in the finish body; `recorded`
  now requires `witnessed`, so a run solved offline and posted at the end still
  pays its XP and credits but cannot write `stats.best`, a daily best, trial
  stars or a leaderboard row. The endpoint validates every token (`400`), refuses
  another account (`403`), closes at the finish (`409`) and caps a board at
  4 000 moves.
- **One stream flush on the wire at a time (client).** `flushStream` chains its
  posts and `submitRun` awaits that chain, so a slow flush carrying an older
  history can never land after a newer one and truncate the server's log.
- **Solver audit on the room result card.** `RoomView.round_solver_names`
  carries the display names behind the round's solver mark and the result card
  prints `Solver dipakai oleh: <names> · Ronde <round>`; the names survive
  leave + rejoin and are cleared by a rematch.
- **Manager location & data card.** `#/manager` renders **Lokasi & Data** from
  `GET /api/manager`: active manager version, manager home, versions folder, the
  stable user data directory, the active version folder and a copyable launch
  command, refreshed after every install or switch.

## Fixed — the reward economy is bounded on every board

- **A free board pays its prize once per puzzle per UTC day.** Same-day repeats,
  assisted and impossibly fast clears pay a tenth of the XP and no credits (with
  a 1 XP floor so a fair practice lap never reads `+0 XP`).
- **The daily challenge pays its prize once per day.** A clean repeat improves
  the best time/moves but pays the consolation; `daily_progress` reports it.
- **A hand-drawn practice board is not a prize.** A free session that picks its
  own `seed`/`scramble_len` is a practice lap (a tenth of the XP, no credits).
- **An event or expedition author cannot farm their own board.** An own-event
  session is `custom_board`, pays a tenth of the XP, no credits, no completion,
  no event clock and no bonus; a published expedition pays in full only for the
  first clean, paced clear of someone else's board.
- **Practice consolations have a daily budget.** `MAX_CONSOLATIONS_PER_DAY`
  (10) tenth-prizes per UTC day; past the budget a practice lap pays 0 XP and 0
  credits. An assisted or unpaced trial clear pays the consolation instead of
  the first-clear prize and leaves the trial uncleared.
- **A room race prize is a daily allowance.** `MAX_ROOM_PRIZES_PER_DAY` (8)
  full clean, paced race prizes per UTC day; later races and assisted/unpaced
  finishes pay only the consolation and no credits.
- **The time clamp reads one clock.** `elapsed_since_ms` mixes no second- and
  millisecond-granular readings, so a state file whose two clocks disagreed (or
  a start/finish pair straddling a second boundary) can no longer hand a run a
  stall window it never had.

## Compatibility

`schema_version` stays `2`, `api_version` stays `1`, protocol
`rubhysant-http-v1+ws-v1`. New response fields (`witnessed`,
`free_progress`, `daily_progress`, `room_progress`, `round_solver_names`) are
additive; user data in the stable data directory is untouched by install/switch.

## Verification

- `cargo test -p rubhysant-server`: 48 passed, including
  `a_pace_the_server_watched_is_what_makes_a_record`,
  `a_free_board_pays_its_prize_once_per_puzzle_per_day`,
  `practice_consolations_stop_after_the_daily_budget`,
  `a_room_race_prize_is_a_daily_allowance`,
  `room_view_lists_who_used_the_solver_this_round`.
- `cargo test -p rubhysant-core`: 23 passed.
- Release build `0.4.1`, `node --input-type=module --check` on
  `web/js/pages/play.js` and `web/js/pages/manager.js`,
  `scripts/smoke-ui.mjs`: 11 routes + room-flow + room-duo.
- Live release probe (fresh data dir): a 21-move cube-3 run whose stream
  matched its submission came back `witnessed: true`, `paced: true`; replaying
  an out-of-order flush (an older, shorter history landing last) made the same
  completion return `witnessed: false`, `recorded: false`.

## Assets

- `rubhysant-v0.4.1-linux-x86_64.tar.gz` — Linux application archive (binary,
  `web/` bundle, README, `SHA256SUMS.txt`).
- `rubhysant-v0.4.1-windows-x86_64.zip` — Windows application archive.
- `rubhysant-linux-x86_64`, `rubhysant_core.wasm`, `rubhysant-web-v0.4.1.tar.gz`,
  `SHA256SUMS`, `SHA256SUMS-packages`.

Upgrade from the Manager page (`#/manager`, **Pasang** / **Pasang ulang**) or:

```bash
rubhysant manager install v0.4.1
rubhysant manager use v0.4.1
```
