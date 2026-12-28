# RUBHYSANT loop log

One line per cycle: consumer/head-of-dev request → developer result → proof.
Newest entries first.

| Date | Role | Request | Shipped | Proof |
| --- | --- | --- | --- | --- |
| 2026-12-28 | Head of dev | Know whether each feedback item's webhook delivery succeeded | Persisted webhook delivery log on feedback (pending/delivered/failed/skipped, attempts, HTTP status, timestamps), owner-only view field, inbox badge and manage-modal detail (0204702) | cargo test -p rubhysant-server (4 passed, incl. 500/500/204 retry + persisted delivery); cargo test -p rubhysant-core (22 passed); cargo build --release -p rubhysant-cli; node --check web/js/pages/feedback.js |
| 2026-12-28 | Consumer + Head of dev | Triage many inbox items at once without opening each one | Bulk selection + status/priority bar, POST /api/feedback/bulk, public broadcast privacy fix | cargo test -p rubhysant-server (2 passed); headless Chromium E2E: 2 selected, triaged/high applied, unselected unchanged, history recorded, zero console/page errors |
| 2026-12-28 | Consumer | Avoid duplicate feedback by seeing similar existing items while typing a title | Token-overlap suggestion list in the feedback modal, click to jump to the board | node --check feedback.js; headless Chromium E2E: suggestion shows existing item and votes, click closes modal, zero console/page errors |
| 2026-12-28 | Head of dev | Clear the owner inbox unread badge in one action after triage | POST /api/feedback/seen + Tandai Semua Dibaca button in the owner inbox | cargo test -p rubhysant-server (2 passed); API test: changed 1 then 0, non-owner forbidden; node --check feedback.js |
| 2026-12-28 | Consumer | Find feedback quickly on the board and filter the owner inbox by kind/status | q search + kind/status filters on /api/feedback, search box and inbox filter bar in the UI | cargo test -p rubhysant-server (2 passed); headless Chromium E2E: board search, inbox search, inbox status filter, zero console/page errors |
| 2026-12-28 | Head of dev | Make the feedback webhook reliable when the endpoint is briefly down | HTTP status check + 3 attempts with backoff in deliver_feedback_webhook (b6cffbf) | cargo test -p rubhysant-server (2 passed); local endpoint returning 500, 500, 200 received 3 requests |
| 2026-12-28 | Consumer | Show the history of status, priority and owner-note changes on each feedback item | FeedbackEvent history in model/API + timeline in board card and manage modal (3ee4fb2) | cargo test -p rubhysant-server; headless Chromium E2E: 2 history entries, planned note visible, zero console/page errors |
| 2026-12-28 | Head of dev | Make feedback issue creation safe to run repeatedly | Idempotent --create-issues via existing issue body Feedback id (8709a68) | node --check; fake gh test: existing issue skipped, new issue created |
| 2026-12-28 | Consumer | Keep the universe alive on instabox and make the loop durable | Persistent server with data/, SHA-256 CI checkout, broken-pipe-safe CLI, docs/LOOP.md | CI green on Ubuntu/Windows/macOS (52291394716); restart persistence test found the feedback item after restart |
