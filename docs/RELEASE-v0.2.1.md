# RUBHYSANT v0.2.1 — Room trust fixes

Patch release on top of v0.2.0 (Manager & launcher). No schema or API breaking
changes; the Manager picks it up like any other release.

## Fixes

- **Room chat requires membership.** `POST /api/rooms/{id}/chat` previously let
  any signed-in account post into a room it had not joined. It now returns
  `403 Kamu bukan anggota room ini.`, consistent with ready/progress/finish, and
  an unknown room id still answers `404 Room tidak ditemukan.`.
- **Room session finish respects the server clock.** Completing a race through
  `POST /api/sessions/{id}/complete` now caps the stored `time_ms` at the
  server-side elapsed time since the room started (same rule as
  `POST /api/rooms/{id}/finish`), so a client cannot post an inflated podium
  time through the session path.
- **Solo runs respect the same clock.** Every non-room completion (free, daily,
  trial, event, expedition) now caps the reported `elapsed_ms` at the seconds
  the server has seen since the session was created. A crafted request could
  previously post `elapsed_ms: 1` into a personal best, a trial record and the
  weekly leaderboard. The cap truncates to whole seconds, so a real run keeps
  its time to the second.

## Tests

- `room_chat_requires_membership` — outsider chat is `403`, member chat works.
- `room_chat_unknown_room_is_not_found` — chat on a missing room is `404`.
- `room_session_complete_clamps_time_to_server_elapsed` — a backdated race with
  a huge reported `elapsed_ms` is stored at the server elapsed time.
- `session_complete_clamps_solo_time_to_server_elapsed` — a free session
  backdated ten seconds with `elapsed_ms: 999999` stores about ten seconds.
- Full server suite: 19 passed; core: 23 passed; `scripts/smoke-ui.mjs` 11 routes
  plus the room flow.

## Assets

- `rubhysant-v0.2.1-linux-x86_64.tar.gz` — Linux application archive (binary,
  `web/` bundle, README, `SHA256SUMS.txt`).
- `rubhysant-v0.2.1-windows-x86_64.zip` — Windows application archive.
- `rubhysant-linux-x86_64`, `rubhysant_core.wasm`, `rubhysant-web-v0.2.1.tar.gz`,
  `SHA256SUMS`, `SHA256SUMS-packages`.

Upgrade from the Manager page (`#/manager`) or:

```bash
rubhysant manager install v0.2.1
```

User data stays in the stable data directory and is not touched by the switch.
