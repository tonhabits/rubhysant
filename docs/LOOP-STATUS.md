# RUBHYSANT loop status

Self-check snapshot: 2026-12-30 00:10 UTC (07:10 WIB, 30 Dec), by rubhysant(1) (HOME-7).

## Release
- **v0.4.0** published: https://github.com/tonhabits/rubhysant/releases/tag/v0.4.0
  (tag v0.4.0 → 864ffe9). 7 assets: Linux .tar.gz + Windows .zip archives,
  standalone binary, pinned WASM core, web bundle, SHA256SUMS, SHA256SUMS-packages.
  Workflow run 52631369391 green; archives verified with sha256sum -c; live
  `POST /api/manager/install` probe installed v0.3.0 with sha256 verified.
- **v0.4.0 archive sha256 (manifest)**: linux
  1847c21cadbb332b94cd85c5ec90f08ad4cfb898bd7416aefa365dc7cd124bb6, windows
  f53a90346c11d65a5289b2289bebb27fdb26f50f2052ab740ede101179989602.
- v0.4.0 collects the fairness work since v0.3.0 (server-side solver mark,
  assisted/custom-board/unpaced runs excluded from records, race board at the
  start gun, proven room finishes, event/expedition reward rules, ms clock) plus
  in-app Manager install/reinstall (`POST /api/manager/install`, Pasang buttons).
- **v0.3.0** published: https://github.com/tonhabits/rubhysant/releases/tag/v0.3.0
  (tag v0.3.0 → 7f0c0ed). 7 assets: Linux .tar.gz + Windows .zip archives,
  standalone binary, pinned WASM core, web bundle, SHA256SUMS, SHA256SUMS-packages.
  Workflow run 52593585774 green; archives verified with sha256sum -c and
  `rubhysant manager install v0.3.0` verified sha256 against the live release.
- **v0.2.1** published: https://github.com/tonhabits/rubhysant/releases/tag/v0.2.1
  (tag v0.2.1 → 9e13765). 7 assets: Linux .tar.gz + Windows .zip archives,
  standalone binary, pinned WASM core, web bundle, SHA256SUMS, SHA256SUMS-packages.
  Workflow run 52580218884 green; archives verified with sha256sum -c.
- **v0.2.1**, **v0.2.0** (Manager & launcher) and **v0.1.0** still available;
  web/releases.json lists all four versions with archive sha256.
- Fixes in v0.2.1: room chat requires membership (unknown room still 404); room
  session finish and every solo completion clamp elapsed_ms to server time.
- Note: a second RUBHYSANT loop committed 9e13765 concurrently (author RUBHYSANT
  Loop) on top of HOME-7's working changes; verified 19 server + 23 core tests pass
  and released from that commit.
- v0.3.0 archive sha256 (manifest): linux
  34360f9fbce9f54ad92b837d47301f0cfce042b7e48356219279805e9611eb88, windows
  299c29a5615e897b41ea0dc79f8da9177f71fe74fd391213f5a40650646579d9.

## Manager / launcher (v0.2.0+)
- In-app page #/manager: version picker (manifest + GitHub API), sha256,
  **Pasang** / **Pasang ulang** / **Jadikan aktif** buttons calling
  `POST /api/manager/install` and `POST /api/manager/use`, live WebGL preview,
  route gallery, embedded docs reader.
- CLI: rubhysant manager status|versions|install <tag>|use <tag>; stable data dir
  (~/.local/share/rubhysant/data or RUBHYSANT_DATA_DIR) separate from versions.
- Server: GET /api/version (api_version 1, protocol rubhysant-http-v1+ws-v1,
  schema_version 2, min_client 0.1.0), GET /api/docs, GET /api/docs/{name};
  legacy universe.json backed up to universe.json.bak-v<old> before migration.

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; a second freepi CLI loop runs alongside.
- Wakes: Captain HOME-2 / app turns; each turn ends with wait 780 s (HOME-7 stagger)
  and a summary email via owner-mail.py.

## Repository
- Branch main. Latest release commit 864ffe9 (in-app Manager install + v0.4.0
  bump); since then the unreleased fairness work: daily prize once per day
  (0d7cdda) and the free-board prize once per puzzle per UTC day (cd2e3f8).
  docs/LOOP-LOG.md holds the cycle rows.
- CHANGELOG.md, docs/MANAGER.md, docs/RELEASE-v0.4.0.md, docs/RELEASE-v0.3.0.md.
- Ghost-room pruning shipped in 48568cf: stale/ghost rooms are dropped from the
  Arena list and universe.json (`ROOM_IDLE_TTL` 2 h, `ROOM_RACING_TTL` 6 h,
  no-human rooms immediately).
- Manager API: GET /api/manager (state) and POST /api/manager/use (owner-only
  switch, tag validated as a safe path component) now committed and tested.

## Services
- Persistent server: /data/home/capy/tonhabits/rubhysant/target/release/rubhysant
  serve --addr 127.0.0.1:8787 --data-dir data, restarted on v0.4.0 build.

## Next
- Result-card review of an assisted finish (who used the solver, on which
  round).
- Server-verified pacing for solo runs: the `started_at_ms` clamp bounds a time
  by real seconds since session creation, but the board is client-side.
- Cap the *count* of practice consolations (a free repeat still pays 2 XP per
  clear, other modes a tenth) so a board cannot be looped at a few XP a second.
- More manager polish (in-app install button, data-dir picker).
- Keep the loop fed with real consumer feedback.

## Room race proof (unreleased, after v0.3.0)
- `POST /api/rooms/{id}/finish` requires a proof: `tokens` replays against the
  room scramble and an empty/wrong list is refused with `422` (9de6afa).
- The solver mark lives on the round (`Room.round_solver`), `solver_used` per
  member is derived from it, and leave + rejoin cannot clear it; a rematch or
  the start gun's fresh board clears it.
- The race board is drawn at the gun: `POST /api/rooms/{id}/start` re-seeds the
  room and regenerates the scramble, and `RoomView.scramble` is empty while the
  room is `waiting`, so the lobby cannot be pre-solved.
- Server tests: 33 passed (incl. `room_finish_requires_a_proven_solve`,
  `solver_mark_survives_leaving_and_rejoining_the_room`,
  `room_scramble_is_drawn_at_the_start_gun`); core 23 passed; release build;
  smoke-ui manager route + room-flow + two-user `room-duo` step; live release
  probe: waiting scramble empty, race board differs from the lobby board,
  `solver_used: false` after the gun, pre-solve finish `422`.

## Room fairness (unreleased, after v0.3.0)
- `RoomMember.assisted` + `RoomView.ranking`: a solver-assisted room finish is
  flagged and ranked behind every clean finish; start and rematch clear the
  flag. Client uses one `orderRoomMembers` helper and shows a `solver` tag.
- The solver flag is now server-side: `Session.solver_used` is set by
  `POST /api/sessions/{id}/solve`, `RoomMember.solver_used` marks the round, and
  `session_complete` ignores a client `assisted: false` after solver use — so a
  solve response really cannot launder a leaderboard place. Start/rematch clear
  the member mark.
- Server tests: 29 passed (incl. `room_assisted_finish_is_marked_and_ranked_last`,
  `room_ranking_puts_clean_finishes_before_assisted`,
  `solver_help_forces_assisted_even_when_client_reports_clean`,
  `room_member_solver_use_sticks_across_sessions_in_the_round`); core 23 passed;
  release build; smoke-ui 11 routes + room flow; live run confirmed the flag,
  the ranking and the leaderboard exclusion.
