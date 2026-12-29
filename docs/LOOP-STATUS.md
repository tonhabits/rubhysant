# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 15:40 UTC (22:40 WIB), by rubhysant(1) (HOME-7).

## Release
- **v0.1.0**: https://github.com/tonhabits/rubhysant/releases/tag/v0.1.0 — 7 assets
  including rubhysant-v0.1.0-linux-x86_64.tar.gz and rubhysant-v0.1.0-windows-x86_64.zip
  built by .github/workflows/release.yml (run 52549394382 green).

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread
  (second freepi CLI loop planned alongside in ~2-3 h).
- Wakes: Captain HOME-2 / app turns; each turn ends with a wait (max 900 s) and a
  summary email via owner-mail.py.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  7fdcca2 (room finish + rematch smoke), 94dedfb (loop log), 4c3670e (release
  workflow fix), 0d81673 (release workflow), e2a89b4 (loop log).
- docs/LOOP-LOG.md holds 86 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, running build from 9a7b524, /api/catalog HTTP 200.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Cover two-user room ready/join/leave and chat in smoke, and audit room result
  edge cases for real bugs.
- Keep the loop fed with real consumer feedback.
