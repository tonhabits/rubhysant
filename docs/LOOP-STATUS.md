# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 13:32 UTC (20:32 WIB), by rubhysant(1) (HOME-7).

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread.
- Wakes: Captain HOME-2 / app turns; each turn ends with a 1200 s wait and a
  summary email via owner-mail.py.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  1183c7f (room create/start flow in smoke), 9c30aae (loop log), 80f8d0e (route
  marker assertions), 965d1ad (loop log), 22eed89 (CI UI smoke).
- docs/LOOP-LOG.md holds 82 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, running build from 327841a, /api/catalog HTTP 200.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## CI
- Latest verified run 52518649235: Ubuntu (Headless UI smoke 10 routes ok) and
  Windows green; macOS cancelled (infra flake). New commits will run again.

## Next
- Extend the room flow in scripts/smoke-ui.mjs through ready, finish and rematch.
- More multiplayer room polish: lobby copy, ready state feedback, live chat.
- Keep the loop fed with real consumer feedback.
