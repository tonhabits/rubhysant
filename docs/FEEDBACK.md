# Community feedback & the living development loop

RUBHYSANT is not a finished product — it is a **perpetual consumer ↔ developer loop**. Consumers play, hit friction, ask for features and report bugs; the developer triages, plans, builds, verifies and ships; the shipped change creates new consumers and new feedback. The loop never ends while the universe lives.

This document explains how feedback travels from a player to the owner's inbox, into the repository, and back into the app.

## Two roles

| Role | What they do | Where they work |
| --- | --- | --- |
| **Consumer / explorer** | Plays puzzles, races in rooms, explores community features, reports bugs, requests features, votes on ideas, follows status. | In-app **Masukan** page (`#/feedback`), GitHub issue templates, or the API. |
| **Developer / owner** | Reads the inbox, triages priority and status, writes owner notes, links GitHub issues, builds fixes/features, ships releases, replies to submitters. | In-app **Kotak Masuk** tab (owner only), GitHub repo, server/CLI. |

The first non-guest, non-simulated account that registers becomes the **universe owner** (`is_owner: true`). To pin a specific username instead, start the server with:

```bash
RUBHYSANT_OWNER=your_username rubhysant serve --addr 127.0.0.1:8787 --data-dir data
```

## Sending feedback from the app

1. Open **Masukan** in the left rail (or the topbar feedback button, or the **Laporkan** button inside the Play Lab).
2. Choose a kind: `feature`, `bug`, `idea`, or `other`.
3. Write a title and description. The form automatically attaches the current page, puzzle id (when in the Play Lab), and source (`app`).
4. Optionally add a contact (email / handle) so the owner can follow up.
5. Submit. The feedback is stored in `universe.json`, appears on the public board, notifies the owner, and is pushed to any configured webhook.

Explorers can:

- **Vote** on any item (one vote per account, click again to remove).
- See similar existing feedback while typing a title, so duplicates can be merged into votes instead of splitting the community.
- Search, filter by kind/status, and sort by newest or most voted.
- Open **Masukan Saya** to see their own submissions and the owner's status/notes.
- Copy a ready-made **Markdown** summary or open a **prefilled GitHub issue** (`github_url`) with one click.

## Owner inbox & triage

The owner sees an extra **Kotak Masuk** tab and a badge in the topbar. For every item the owner can:

- Set **status**: `new` → `triaged` → `planned` → `in_progress` → `fixed` / `closed` / `declined`.
- Set **priority**: `low`, `normal`, `high`, `critical`.
- **Bulk triage**: tick several inbox items and apply a status, priority and/or a shared owner note to all of them at once; submitters of changed items are notified.
- **Archive**: tick inbox items and choose **Arsipkan** to hide resolved or stale items from the board, the inbox and the counts without deleting them or their history. Toggle **Tampilkan arsip** in the inbox to see them again and restore them with **Pulihkan**.
- Write an **owner note** (visible to the submitter and on the board).
- Mark items **seen** (clears the unread count).
- Open the **GitHub issue** link to move the item into the repository's issue tracker.

Every status, priority or owner-note change is recorded in the feedback history timeline. Status changes notify the submitter in their notification bell. Every mutation is broadcast over WebSocket (`{"type":"feedback", ...}`) so open boards update live.

### Status meanings

| Status | Meaning |
| --- | --- |
| `new` | Fresh from a consumer; not yet read. |
| `triaged` | Owner has read it and is deciding what to do. |
| `planned` | Accepted; scheduled for a future development pass. |
| `in_progress` | Actively being built or fixed. |
| `fixed` | Shipped in the app/repo. |
| `closed` | Resolved without code (duplicate, answered, out of scope). |
| `declined` | Not planned; reason in the owner note. |

## Delivery to the owner's inbox

Feedback is delivered through several independent channels so nothing gets lost:

1. **Persistent inbox** — stored in `data/universe.json` under `feedback`; survives restarts.
2. **In-app notification** — every owner account receives a `feedback` notification with the kind, author and preview.
3. **Live WebSocket broadcast** — `feedback` frames update the board and inbox badges in real time.
4. **Webhook** — set `RUBHYSANT_FEEDBACK_WEBHOOK` to POST a JSON payload for every new item. Discord, Slack, ntfy and generic JSON endpoints are auto-detected:
   ```bash
   RUBHYSANT_FEEDBACK_WEBHOOK="https://discord.com/api/webhooks/..." rubhysant serve
   RUBHYSANT_FEEDBACK_WEBHOOK="https://ntfy.sh/rubhysant-feedback" rubhysant serve
   ```
   Delivery checks the HTTP status and retries up to 3 times with short backoff, so a transient outage does not drop the feedback. The payload includes `id, kind, title, body, contact, user_name, page, puzzle_id, source, created_at, github_url`. The outcome (`pending`, `delivered`, `failed` or `skipped`, attempt count and last HTTP status) is persisted on the feedback item and shown to the owner as a badge on inbox cards and in the manage modal. Each delivery run, including manual retries, also appends an entry to the delivery history (up to 10 recent outcomes) so the owner can see whether an earlier attempt failed before a retry succeeded.
5. **GitHub issue templates** — `.github/ISSUE_TEMPLATE/bug_report.yml` and `feature_request.yml` give repo-side reports the same structure; the app's `github_url` prefills title/body/template.

## The loop in practice

```mermaid
flowchart LR
  C["Consumer plays"] --> F["Masukan: bug / feature / idea"]
  F --> I["Owner inbox + webhook + GitHub issue"]
  I --> T["Triage: status, priority, owner note"]
  T --> D["Developer builds & verifies"]
  D --> S["Ship: commit / release / server update"]
  S --> C
  S --> N["Submitter notified: fixed"]
  N --> C
```

A healthy cycle:

1. **Intake** — consumers submit and vote; the owner reads the inbox daily.
2. **Triage** — mark `triaged`/`planned` with priority and a short owner note; open a GitHub issue when work starts.
3. **Build** — implement in the repo, add tests, run `cargo test`, `scripts/build-wasm.sh`, `scripts/verify-engine.mjs`, `scripts/bench-engine.mjs`.
4. **Ship** — push to `main` (or merge a PR after CI is green) and restart the server; the embedded web client updates automatically.
5. **Close the loop** — set the item to `fixed` (or `closed`/`declined` with a note); the submitter gets a notification and sees the change in the app.
6. **Repeat** — new features create new feedback. There is always another dimension to open.

## Developer loop helper

`scripts/feedback-digest.mjs` turns the inbox into a triage digest for the next development pass:

```bash
# Read the persisted universe directly (no server needed)
node scripts/feedback-digest.mjs --data data/universe.json

# Or read the live owner inbox over HTTP
node scripts/feedback-digest.mjs --api http://127.0.0.1:8787 --token <owner-token>

# Markdown digest for a GitHub issue / release note
node scripts/feedback-digest.mjs --data data/universe.json --markdown

# Create GitHub issues for new items that do not have one yet (idempotent; requires gh auth)
node scripts/feedback-digest.mjs --data data/universe.json --create-issues
```

A typical instabox loop pass: run the digest, pick the highest-voted open item, implement it, run `cargo test -p rubhysant-core`, `cargo test -p rubhysant-server`, `bash scripts/build-wasm.sh`, `node scripts/verify-engine.mjs fixtures.json`, `node scripts/bench-engine.mjs`, ship, then mark the item `fixed` with an owner note so the submitter is notified.

## API quick reference

See [API.md](API.md#feedback) for full request/response shapes.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/feedback` | optional | Board list; query `kind`, `status`, `mine=1`, `q`, `sort=votes`, `box=inbox` (owner; filters apply to the inbox too), `include_archived=1` (owner). |
| `POST` | `/api/feedback` | optional | Create feedback; notifies owner + webhook. |
| `GET` | `/api/feedback/inbox` | owner | Full inbox with counts. |
| `POST` | `/api/feedback/seen` | owner | Mark every unseen item as seen; returns changed count and counts. |
| `POST` | `/api/feedback/bulk` | owner | Bulk update `status`, `priority`, `owner_note` and/or `archived` for multiple ids; returns matched/updated counts, items and counts. |
| `PATCH` | `/api/feedback/{id}` | owner | Update `status`, `priority`, `owner_note`, `seen_by_owner`. |
| `POST` | `/api/feedback/{id}/vote` | required | Toggle vote. |

## Keeping the loop alive on any machine

The repo is self-contained: `universe.json` carries feedback, the web client is embedded in the binary, and the WASM core is committed at `web/assets/rubhysant_core.wasm`. Move the workspace between desktop and cloud/instabox freely — the feedback inbox, rooms and universe state travel with `data/universe.json`, and the code travels with git.

See [LOOP.md](LOOP.md) for the full perpetual loop protocol and [LOOP-LOG.md](LOOP-LOG.md) for shipped cycles. For a standing development cadence, run a scheduled agent/automation that reads `GET /api/feedback/inbox` (or `data/universe.json`), triages new items, opens GitHub issues, implements the top item, verifies with the commands above, ships, and marks the item `fixed` with an owner note. That is the loop: consumer demand in, development out, forever.
