# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 07:25 UTC (14:25 WIB), by HOME-7 (rubhysant(1) — sementara).

## Loop stack
- Thread: HOME-7 (rubhysant(1) — sementara) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; replaces RUBH-1 while RUBH-1 stays active.
- Waker: instabox systemd user service rubhysant-loop.service, scripts/loop-wake-capy.sh.
  Active, wakes RUBH-1 every 900 s; HOME-7 cycles are driven by Captain HOME-2 / app turns.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  4e4715b (Arena event modal label associations), 5839d61 (loop log), e685794
  (feedback dialog and profile input labels), 5d7dbc0 (Bazaar publish labels),
  9a5dba2 (loop log), 4863fda (Studio label associations).
- docs/LOOP-LOG.md holds 73 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, /api/catalog HTTP 200, served arena.js
  includes the new event modal ids.
- Loop service: active, enabled, linger on.

## Next
- Keep waking every 900 s and shipping one verified commit per cycle.
- Next candidates: see docs/LOOP.md (room result trust, headless-browser smoke
  script, keep the loop fed with real feedback).
