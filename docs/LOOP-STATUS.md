# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 04:45 UTC (11:45 WIB), by RUBH-1.

## Loop stack
- Thread: RUBH-1 on model particle/particle-1 (reasoning high).
- Waker: instabox systemd user service rubhysant-loop.service, scripts/loop-wake-capy.sh.
  Active since 2026-12-28 16:23 UTC, NRestarts=0, wakes the thread every 900 s.
- data/loop.log tail: wake HTTP 200 state=waiting at 04:24:32 and 04:39:33 UTC.
- Fallbacks: OpenCode runner scripts/loop-outside-capy.sh (DeepSeek); Capy automation
  RUBHYSANT perpetual loop (Capy) is disabled while the org has no Capy credits.

## Repository
- Branch main, worktree clean. Latest commits: 2a7fc7b (loop log) and 7fcb5f0
  (reduced-motion default), after 79bdf99, 7f484c9, cbda520.
- docs/LOOP-LOG.md holds 59 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.
- CI: 2a7fc7b and 70a4067 success; dc93aa7 failed only because the macOS job was
  cancelled (Ubuntu and Windows green).

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  (pid 1392479), /api/catalog HTTP 200, WASM asset served.
- Loop service: active, enabled, linger on.

## Next
- Keep waking every 900 s and shipping one verified commit per cycle.
- Next candidates: see docs/LOOP.md (multiplayer room polish, accessibility pass,
  keep the loop fed with real feedback).
