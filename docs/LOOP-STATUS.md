# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 17:15 UTC (00:15 WIB, 30 Dec), by rubhysant(1) (HOME-7).

## Release
- **v0.2.0** published: https://github.com/tonhabits/rubhysant/releases/tag/v0.2.0
  (tag v0.2.0 → 017a903). 7 assets: Linux .tar.gz + Windows .zip archives,
  standalone binary, pinned WASM core, web bundle, SHA256SUMS, SHA256SUMS-packages.
  Workflow run 52567045434 green; archives verified with sha256sum -c.
- **v0.1.0** still available; web/releases.json lists both versions with archive sha256.

## Manager / launcher (v0.2.0)
- In-app page #/manager: version picker (manifest + GitHub API), sha256, copyable
  install/use commands, live WebGL preview, route gallery, embedded docs reader.
- CLI: rubhysant manager status|versions|install <tag>|use <tag>; stable data dir
  (~/.local/share/rubhysant/data or RUBHYSANT_DATA_DIR) separate from versions.
- Server: GET /api/version (api_version 1, protocol rubhysant-http-v1+ws-v1,
  schema_version 2, min_client 0.1.0), GET /api/docs, GET /api/docs/{name};
  legacy universe.json backed up to universe.json.bak-v<old> before migration.

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci.
- Wakes: Captain HOME-2 / app turns; each turn ends with wait 780 s (HOME-7 stagger)
  and a summary email via owner-mail.py.

## Repository
- Branch main, worktree clean. Latest commits: 017a903 (v0.2.0 manager feature),
  plus manifest/docs update in this commit; docs/LOOP-LOG.md holds 87 cycle rows.
- CHANGELOG.md, docs/MANAGER.md, docs/RELEASE-v0.2.0.md, docs/RELEASE-v0.1.0.md.

## Services
- Persistent server: /data/home/capy/tonhabits/rubhysant/target/release/rubhysant
  serve --addr 127.0.0.1:8787 --data-dir data, restarted on v0.2.0 build.

## Next
- Cover two-user room ready/join/leave and chat in smoke, audit room result edges.
- More manager polish (in-app install status, data-dir picker).
- Keep the loop fed with real consumer feedback.
