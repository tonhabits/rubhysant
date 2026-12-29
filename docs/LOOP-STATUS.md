# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 06:25 UTC (13:25 WIB), by HOME-7 (rubhysant(1) — sementara).

## Loop stack
- Thread: HOME-7 (rubhysant(1) — sementara) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; replaces RUBH-1 while RUBH-1 stays active.
- Waker: instabox systemd user service rubhysant-loop.service, scripts/loop-wake-capy.sh.
  Active, wakes RUBH-1 every 900 s; HOME-7 cycles are driven by Captain HOME-2 / app turns.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  b6f30dc (Play Lab replay/HUD aria-labels), 166d50a (loop log), e3d5566 (settings
  slider/select labels), 481afa4 (loop log), dbd4a7b (Arena control labels).
- docs/LOOP-LOG.md holds 67 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, /api/catalog HTTP 200, served play.js
  includes the new aria-labels.
- Loop service: active, enabled, linger on.

## Next
- Keep waking every 900 s and shipping one verified commit per cycle.
- Next candidates: see docs/LOOP.md (multiplayer room polish, accessibility pass
  across studio/codex, keep the loop fed with real feedback).
