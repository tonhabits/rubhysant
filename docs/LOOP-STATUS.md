# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 18:30 UTC (01:30 WIB, 30 Dec), by rubhysant(1) (HOME-7).

## Release
- **v0.2.1** published: https://github.com/tonhabits/rubhysant/releases/tag/v0.2.1
  (tag v0.2.1 → 9e13765). 7 assets: Linux .tar.gz + Windows .zip archives,
  standalone binary, pinned WASM core, web bundle, SHA256SUMS, SHA256SUMS-packages.
  Workflow run 52580218884 green; archives verified with sha256sum -c.
- **v0.2.0** (Manager & launcher) and **v0.1.0** still available; web/releases.json
  lists all three versions with archive sha256.
- Fixes in v0.2.1: room chat requires membership (unknown room still 404); room
  session finish and every solo completion clamp elapsed_ms to server time.
- Note: a second RUBHYSANT loop committed 9e13765 concurrently (author RUBHYSANT
  Loop) on top of HOME-7's working changes; verified 19 server + 23 core tests pass
  and released from that commit.

## Manager / launcher (v0.2.0+)
- In-app page #/manager: version picker (manifest + GitHub API), sha256, copyable
  install/use commands, live WebGL preview, route gallery, embedded docs reader.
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
- Branch main, worktree clean. Latest commits: 9e13765 (v0.2.1 fixes) + manifest/log
  update in this commit; docs/LOOP-LOG.md holds 89 cycle rows.
- CHANGELOG.md, docs/MANAGER.md, docs/RELEASE-v0.2.1.md, docs/RELEASE-v0.2.0.md.
- Unreleased fix: stale/ghost rooms are pruned from the Arena list and
  universe.json (`ROOM_IDLE_TTL` 2 h, `ROOM_RACING_TTL` 6 h, no-human rooms
  immediately); the live 30-hour-old `room_daily` lobby was removed.

## Services
- Persistent server: /data/home/capy/tonhabits/rubhysant/target/release/rubhysant
  serve --addr 127.0.0.1:8787 --data-dir data, restarted on v0.2.1 build.

## Next
- Cover two-user room ready/join/leave and chat in smoke, audit room result edges.
- Prune also on a timer (server-wide sweep) once rooms carry a last-activity field.
- More manager polish (in-app install status, data-dir picker).
- Keep the loop fed with real consumer feedback.
