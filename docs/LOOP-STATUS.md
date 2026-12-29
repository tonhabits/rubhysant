# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 10:05 UTC (17:05 WIB), by HOME-7 (rubhysant(1) — sementara).

## Loop stack
- Thread: HOME-7 (rubhysant(1) — sementara) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; replaces RUBH-1, the only active
  RUBHYSANT loop thread (rubhysant-loop.service for RUBH-1 stopped).
- Wakes: Captain HOME-2 / app turns; each turn ends with a 1200 s wait.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  e21df79 (headless smoke script + LOOP.md), ee168be (loop log), 3dd7f47
  (simulated racers in ms), 7286383 (loop log), 2e5a674 (room finish time clamp).
- docs/LOOP-LOG.md holds 76 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, /api/catalog HTTP 200, built from 3dd7f47.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Extend scripts/smoke-ui.mjs to Bazaar, Commons, Studio, Codex and Profile, and
  run it in CI where Chromium is available.
- Multiplayer room polish: lobby copy, rematch flow and live chat feedback.
- Keep the loop fed with real consumer feedback.
