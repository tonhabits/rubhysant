# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 14:46 UTC (21:46 WIB), by rubhysant(1) (HOME-7).

## Release
- **v0.1.0** tagged and published: https://github.com/tonhabits/rubhysant/releases/tag/v0.1.0
- Tag v0.1.0 at 8a7844d; assets: rubhysant-linux-x86_64, rubhysant_core.wasm,
  rubhysant-web-v0.1.0.tar.gz, SHA256SUMS. Notes in docs/RELEASE-v0.1.0.md.

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread.
- Wakes: Captain HOME-2 / app turns; each turn ends with a wait (max 900 s) and a
  summary email via owner-mail.py.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  9a7b524 (ready count in rooms UI), 88ea711 (release loop log), 8a7844d (release
  notes + README), 66e63a8 (loop log), 1183c7f (room flow smoke).
- docs/LOOP-LOG.md holds 84 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, restarted on 9a7b524, /api/catalog HTTP 200.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Extend the room flow in scripts/smoke-ui.mjs through ready, finish and rematch.
- More multiplayer room polish: lobby copy, live chat feedback.
- Keep the loop fed with real consumer feedback.
