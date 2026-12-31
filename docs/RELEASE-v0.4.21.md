# RUBHYSANT v0.4.21 — live pace, watched time floors and a room series score

Patch release on top of v0.4.20. No schema or API breaking changes; user data in
the stable data directory is untouched. Old state files keep their rooms and
memberships (`Room.round_wins` and `RoomMember.witnessed` are serde-defaulted).

## Added

- **The move stream reports the pace while the board is still open**:
  `POST /api/sessions/{id}/move` now answers with `paced` (the `paced_span_ok`
  verdict for the log it now holds) and `min_ms_per_move` beside the existing
  `logged` / `witnessed_ms`, and the Play panel prints it in the
  `Hadiah & keadilan` / `Prizes & fair play` block while the run is live:
  `Langkah terekam di server (n)`, `Langkah terekam, tapi temponya terlalu cepat
  untuk rekor`, or `Langkah belum terkirim - masih dicoba lagi` after a failed
  flush. The open-prize line states the pace it always required (`minimal {ms}
  ms`, read from `prize_state.min_ms_per_move`).
- **A room race keeps its series score across rematches**:
  `POST /api/rooms/{id}/rematch` closes the round it clears — `Room.round_wins`
  records `{round, winner_id, winner_name, time_ms}` (the last 32 kept) and
  `RoomView.series` publishes the tally (`[{user_id, name, wins}]`, most wins
  first). A point follows the race prize rule: the first clean, paced finisher
  in `ranking` order takes it, so an assisted or impossibly fast finish can win
  a round on the board and never a point. The Play room panel and now the Arena
  room card and live-watch modal print `Skor seri: <name> <wins> · …`.
- **`RoomView.series` is visible where a room is chosen**: the Arena room card
  and the live-watch modal render the tally from the same `play.series` key the
  Play page already used, so "who is ahead 2-1" reads from the Arena list.

## Fixed

- **A record's time is the time the server watched, not the number typed at the
  end**: `run.time_ms` is at least `last_move_at_ms - first_move_at_ms` whenever
  the session's move log matches the submitted solution, so a paced stream
  finished with `elapsed_ms: 1` can no longer take the board record, the speed
  achievements and rank #1 with a time the server watched it spend longer than.
- **A race time cannot be shorter than the stream it was made of**:
  `POST /api/rooms/{id}/finish` only capped the claim against the race clock, so
  a racer who streamed a real, human-paced solve could hand in `time_ms: 1` and
  keep 1 ms on the podium, in the live-watch modal and in every result card. The
  watched span is now a floor under the stored race time as well.

- **The Manager page no longer falls back to a version from 2025**: when
  `GET /api/version` failed, the Manager page showed `0.2.0`; it now falls back
  to the version already loaded at boot (`app.version`) or `?`, so the chip
  never claims a version the running server is not.

## Verification

- `cargo test -p rubhysant-server` 71 passed (new
  `the_move_stream_reports_the_pace_it_just_measured`,
  `a_record_time_cannot_be_shorter_than_the_watched_stream`,
  `a_race_time_cannot_be_shorter_than_the_watched_stream` and
  `a_series_point_goes_to_the_clean_paced_round_winner`), `cargo test -p
  rubhysant-core` 23 passed, `cargo build --release -p rubhysant-cli` 0.4.21.
- `node --check` on `web/js/pages/arena.js`, `web/js/pages/play.js`,
  `web/js/i18n.js` and `scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs`
  (1362 keys in `id` and `en`, 946 literal `t()` keys resolve).
- Live probe against the release binary on a fresh data dir: a room race
  streamed move by move at 110 ms per move, finished with `time_ms: 1`, stored
  the watched span instead of 1 ms, `POST /api/rooms/{id}/rematch` recorded the
  round in `RoomView.series`, and the Arena page printed `Skor seri: …`.
- CI and release workflow on `v0.4.21`: pending publication.
