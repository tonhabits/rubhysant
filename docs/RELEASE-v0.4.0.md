# RUBHYSANT v0.4.0 — Fair records everywhere & in-app install

Minor release on top of v0.3.0. No schema or API breaking changes; the Manager
picks it up like any other release.

## Added

- **Install and reinstall releases from the Manager page.** `POST /api/manager/install`
  (`{ "tag": "v0.4.0" }`) is owner-only, validates the tag before any network
  access, then runs the same shared installer as the CLI: downloads the
  platform archive and `SHA256SUMS-packages`, verifies the sha256, extracts
  into `<home>/versions/<tag>/` atomically (replacing an existing copy of the
  same tag) and rewrites `current.json`. A download, checksum or extraction
  failure answers `502` with the reason and leaves installed versions and user
  data untouched. `#/manager` now shows **Pasang** / **Pasang ulang** /
  **Jadikan aktif** buttons with a `Memasang …` chip while the download runs.
- The installer moved from the CLI into `rubhysant_server::manager`, so
  `rubhysant manager install|use` and the HTTP API share one implementation.

## Fixed — one fair record rule for every board

- **Solver use is recorded server-side.** `POST /api/sessions/{id}/solve` marks
  the session (and the room round) assisted; submitting `assisted: false` no
  longer launders a leaderboard place, full reward or clean finish.
- **Solver-assisted runs write no personal record.** `stats.best`, the daily
  best, trial stars and record achievements stay untouched; the result card
  shows `Tidak masuk rekor`.
- **A personal record needs a board the player did not draw.** A custom
  `seed`/`scramble_len` or a short user-built expedition is marked
  `custom_board` and can never record; plain free runs still do.
- **A personal record needs a pace a player could hold.** A completion is
  `paced` only when its span is at least `moves × 80 ms`; an unpaced run pays
  but writes no record and the result card shows `Waktu tidak wajar`.
- **A room race is drawn at the start gun.** The scramble is fresh at
  `POST /api/rooms/{id}/start` and empty while waiting, so a lobby board can
  no longer be pre-solved; the solver mark belongs to the round and survives
  leave + rejoin.
- **A room finish must prove the solve.** `POST /api/rooms/{id}/finish` replays
  the submitted tokens against the race scramble and refuses an empty or wrong
  move list with `422`.
- **The room podium respects the same rules.** `RoomView.ranking` puts clean
  finishes before solver-assisted and unpaced ones; the Arena, live-watch modal
  and result card share one `orderRoomMembers` helper.
- **An impossible pace cannot win a room race or claim an event challenge.**
  Event challenges complete, add to the event clock and unlock the bonus only
  on a clean, paced clear; `event_leaderboard` filters on `recorded`.
- **A community expedition cannot be farmed.** Only the first clean, paced
  clear of someone else's expedition pays the full reward and counts as a
  completion; repeats, assisted/unpaced clears and your own board pay a tenth
  of the XP, no credits and no completion.
- **Fast legit solves keep their real time.** Sessions and rooms record
  `started_at_ms`; the server-clock clamp works in milliseconds instead of
  rounding a sub-second solve down to 1 ms.

## Compatibility

`schema_version` stays `2`, `api_version` stays `1`, protocol
`rubhysant-http-v1+ws-v1`; new fields (`paced`, `recorded`,
`event_progress.counted`, `expedition_progress`, `started_at_ms`) are additive.
User data in the stable data directory is untouched by install/switch.

## Verification

- `cargo test -p rubhysant-server`: 40 passed, including
  `install_verifies_checksum_and_switches_pointer`,
  `manager_endpoints_report_state_and_guard_switches`, and the fairness tests
  for records, rooms, events and expeditions.
- `cargo test -p rubhysant-core`: 23 passed.
- Release build `0.4.0`, `node --input-type=module --check web/js/pages/manager.js`,
  `scripts/smoke-ui.mjs`: 11 routes + room-flow + room-duo.
- Live release probe: `POST /api/manager/install` installed the published
  v0.3.0 archive into a temporary manager home (sha256 verified, `current.json`
  switched, binary extracted) while all users in the separate data directory
  stayed intact.

## Assets

- `rubhysant-v0.4.0-linux-x86_64.tar.gz` — Linux application archive (binary,
  `web/` bundle, README, `SHA256SUMS.txt`).
- `rubhysant-v0.4.0-windows-x86_64.zip` — Windows application archive.
- `rubhysant-linux-x86_64`, `rubhysant_core.wasm`, `rubhysant-web-v0.4.0.tar.gz`,
  `SHA256SUMS`, `SHA256SUMS-packages`.

Upgrade from the Manager page (`#/manager`, **Pasang** / **Pasang ulang**) or:

```bash
rubhysant manager install v0.4.0
rubhysant manager use v0.4.0
```
