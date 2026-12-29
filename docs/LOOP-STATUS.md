# RUBHYSANT loop status

Self-check snapshot: 2026-12-29 15:16 UTC (22:16 WIB), by rubhysant(1) (HOME-7).

## Release
- **v0.1.0** tagged and published: https://github.com/tonhabits/rubhysant/releases/tag/v0.1.0
- Tag v0.1.0 at 8a7844d; release notes updated with Linux/Windows archives.
- Assets (7): rubhysant-linux-x86_64, rubhysant_core.wasm, rubhysant-web-v0.1.0.tar.gz,
  rubhysant-v0.1.0-linux-x86_64.tar.gz (5.3 MB), rubhysant-v0.1.0-windows-x86_64.zip
  (5.2 MB), SHA256SUMS, SHA256SUMS-packages.
- .github/workflows/release.yml: matrix ubuntu-latest + windows-latest on v* tags or
  workflow_dispatch(tag); run 52549394382 green; downloaded archives pass
  sha256sum -c SHA256SUMS-packages and contain binary + web/ + README + SHA256SUMS.txt.

## Loop stack
- Thread: rubhysant(1) (HOME-7) on model deepseek/deepseek-v4.1-flash-1214-ads
  (reasoning high), device instabox-tesoci; the only active RUBHYSANT loop thread
  (a second freepi CLI loop is planned to run alongside in ~2-3 h).
- Wakes: Captain HOME-2 / app turns; each turn ends with a wait (max 900 s) and a
  summary email via owner-mail.py.

## Repository
- Branch main (worktree detached at origin/main), worktree clean. Latest commits:
  4c3670e (release workflow fix), 0d81673 (release workflow + archive docs),
  e2a89b4 (loop log), 9a7b524 (ready count in rooms UI), 88ea711 (release loop log).
- docs/LOOP-LOG.md holds 85 cycle rows; docs/LOOP.md holds the loop protocol and
  the next candidates. Feedback digest: 0 items.

## Services
- Persistent server: ./target/release/rubhysant serve --addr 127.0.0.1:8787 --data-dir data
  in /data/home/capy/tonhabits/rubhysant, running build from 9a7b524, /api/catalog HTTP 200.
- Loop service rubhysant-loop.service (RUBH-1) stopped per Captain.

## Next
- Higher-impact improvements: room flow smoke through ready/finish/rematch, stronger
  multiplayer checks, and consumer-facing gaps backed by evidence.
- Keep the loop fed with real consumer feedback.
