# RUBHYSANT v0.3.0 — Manager in-app switch & cleaner Arena

Minor release on top of v0.2.1. No schema or API breaking changes; the Manager
picks it up like any other release.

## Added

- **Manager state API.** `GET /api/manager` reports the running app version,
  manager home, stable data directory, versions directory, installed tags and
  the active tag (`data_safe: true`). `POST /api/manager/use` with
  `{ "tag": "v0.3.0" }` switches `current.json` to an installed version for the
  next launch. It is owner-only (`403` for other accounts), rejects unsafe tags
  such as `..` or paths with separators (`400`), answers `404` for a tag that
  is not installed on the machine, writes the pointer atomically and never
  touches the user data directory.
- **Live Manager page.** `#/manager` now reads `/api/manager` and shows the
  active manager version, how many versions are installed, and a per-release
  status chip (berjalan / aktif di manager / terpasang / tersedia). Installed
  versions that are not active get a one-click **Jadikan aktif** button that
  calls `POST /api/manager/use` and refreshes the page state.
- **One source of truth.** The manager helpers (home, data dir, versions dir,
  `current.json` read/write, safe tag check, installed list) moved into
  `rubhysant_server::manager` and are shared by the CLI and the HTTP API.

## Fixed

- **Ghost rooms pruned from the Arena.** Rooms with no human member left,
  waiting/finished rooms idle past 2 hours and races abandoned past 6 hours are
  removed from `GET /api/rooms` and from `universe.json` on room listing,
  creation, quick match and joins, so an abandoned lobby can no longer swallow
  a quick match or a code join.

## Tests

- `manager_endpoints_report_state_and_guard_switches` — public status, guest
  refusal, traversal tags, missing tag and an owner switch that leaves user
  data untouched.
- `stale_and_ghost_rooms_are_pruned_from_arena` and
  `room_with_only_simulated_members_is_pruned`.
- `manager::tests::tag_must_be_a_safe_path_component` — `.`, `..`, separators,
  blank and over-long tags are rejected.
- Full server suite: 23 passed; core: 23 passed; `scripts/smoke-ui.mjs` 11
  routes plus the room flow (including the Manager route with live manager
  status).

## Assets

- `rubhysant-v0.3.0-linux-x86_64.tar.gz` — Linux application archive (binary,
  `web/` bundle, README, `SHA256SUMS.txt`).
- `rubhysant-v0.3.0-windows-x86_64.zip` — Windows application archive.
- `rubhysant-linux-x86_64`, `rubhysant_core.wasm`, `rubhysant-web-v0.3.0.tar.gz`,
  `SHA256SUMS`, `SHA256SUMS-packages`.

Upgrade from the Manager page (`#/manager`) or:

```bash
rubhysant manager install v0.3.0
rubhysant manager use v0.3.0
```

User data stays in the stable data directory and is not touched by the switch.
