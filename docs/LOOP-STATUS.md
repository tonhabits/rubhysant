# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 14:20 UTC (21:20 WIB), by rubhysant(1) (HOME-7).

## Release
- **v0.1.0** tagged and published: https://github.com/tonhabits/rubhysant/releases/tag/v0.1.0
- Tag v0.1.0 points at 8a7844d; assets: rubhysant-linux-x86_64 (12.5 MB),
  rubhysant_core.wasm (206,613 bytes, pinned), rubhysant-web-v0.1.0.tar.gz
  (468 KB), SHA256SUMS. Notes in docs/RELEASE-v0.1.0.md; README has a Releases section.
- Verified: core 23 passed, server 13 passed, release build OK, smoke 10 routes +
  room-flow ok, CLI catalog/scramble OK, sha256sum -c SHA256SUMS OK.

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread.
- Wakes: Captain HOME-2 / app turns; each turn ends with a wait (max 900 s) and a
  summary email via owner-mail.py.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  release docs 8a7844d, 66e63a8 (loop log), 1183c7f (room flow smoke), 9c30aae
  (loop log), 80f8d0e (route markers).
- docs/LOOP-LOG.md holds 83 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, running build from 327841a, /api/catalog HTTP 200.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Extend the room flow in scripts/smoke-ui.mjs through ready, finish and rematch.
- More multiplayer room polish: lobby copy, ready state feedback, live chat.
- Keep the loop fed with real consumer feedback.
