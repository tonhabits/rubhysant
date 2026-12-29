# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 11:52 UTC (18:52 WIB), by rubhysant(1) (HOME-7).

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread.
- Wakes: Captain HOME-2 / app turns; each turn ends with a 1200 s wait.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  327841a (host rematch button in Play Lab), 16279ba (loop log), 5764a50 (smoke
  route assertions + profile rail active), 38c58be (loop log), 5db11f7 (ten-route smoke).
- docs/LOOP-LOG.md holds 79 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, restarted on 327841a, /api/catalog HTTP 200.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Run scripts/smoke-ui.mjs in CI where Chromium is available.
- More multiplayer room polish: lobby copy, ready state feedback, live chat.
- Keep the loop fed with real consumer feedback.
