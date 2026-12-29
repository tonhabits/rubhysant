# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 19:00 UTC (02:00 WIB, 30 Dec), by rubhysant(1) (HOME-7).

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
- **v0.3.0 pending**: version bumped in Cargo.toml/web/index.html, notes in
  docs/RELEASE-v0.3.0.md; needs a web/releases.json manifest entry (archive
  sha256) and a tag once CI builds the archives.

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
- Branch main, worktree clean. Latest commit ca578ac (manager API + owner/tag
  guards, v0.3.0 bump) on top of 48568cf (ghost-room pruning); docs/LOOP-LOG.md
  holds the cycle rows.
- CHANGELOG.md, docs/MANAGER.md, docs/RELEASE-v0.2.1.md, docs/RELEASE-v0.2.0.md.
- Ghost-room pruning shipped in 48568cf: stale/ghost rooms are dropped from the
  Arena list and universe.json (`ROOM_IDLE_TTL` 2 h, `ROOM_RACING_TTL` 6 h,
  no-human rooms immediately).
- Manager API: GET /api/manager (state) and POST /api/manager/use (owner-only
  switch, tag validated as a safe path component) now committed and tested.

## Services
- Persistent server: /data/home/capy/tonhabits/rubhysant/target/release/rubhysant
  serve --addr 127.0.0.1:8787 --data-dir data, restarted on v0.2.1 build.

## Next
- Publish the v0.3.0 manifest entry (archive sha256) and tag the release.
- Cover two-user room ready/join/leave and chat in smoke, audit room result edges.
- More manager polish (in-app install button, data-dir picker).
- Keep the loop fed with real consumer feedback.
