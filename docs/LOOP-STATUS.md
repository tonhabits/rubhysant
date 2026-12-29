# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 10:52 UTC (17:52 WIB), by HOME-7 / rubhysant(1).

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread.
- Wakes: Captain HOME-2 / app turns; each turn ends with a 1200 s wait.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  5db11f7 (smoke all ten routes), 9fd38f4 (loop log), e21df79 (headless smoke
  script), ee168be (loop log), 3dd7f47 (simulated racers in ms).
- docs/LOOP-LOG.md holds 77 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, /api/catalog HTTP 200, built from 3dd7f47.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Run scripts/smoke-ui.mjs in CI where Chromium is available, and add route-specific
  assertions beyond shell + text.
- Multiplayer room polish: lobby copy, rematch flow and live chat feedback.
- Keep the loop fed with real consumer feedback.
