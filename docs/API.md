# RUBHYSANT API Reference

Base URL: `http://<host>:<port>` (default `http://127.0.0.1:8787`).

- REST endpoints live under `/api`.
- JSON request bodies use `Content-Type: application/json`.
- Authenticated endpoints expect `Authorization: Bearer <token>`.
- Errors return `{ "error": "message", ...extra }` with an appropriate HTTP status (`400`, `401`, `402`, `403`, `404`, `409`, `422`, `502`).
- A message the server writes itself also carries `error_key` (an `err.*` key, e.g. `err.room.full`); the web client renders that key in the player's language and keeps `error` as the fallback. Messages built from a runtime value (a download failure, an invalid move token) have no key, so the client shows the sentence.
- The WebSocket endpoint is `/ws?token=<token>` (token optional for read-only presence/chat).

## Public

### `GET /api/health`

```json
{ "ok": true, "name": "RUBHYSANT", "version": "0.1.0", "time": 1766900000, "iso": "2026-12-28T03:00:00Z" }
```

### `GET /api/version`

Stable compatibility handshake used by clients and the release manager. Returns:

```json
{
  "ok": true,
  "name": "RUBHYSANT",
  "version": "0.2.0",
  "api_version": "1",
  "protocol": "rubhysant-http-v1+ws-v1",
  "min_client": "0.1.0",
  "schema_version": 2,
  "data_dir": "/home/user/.local/share/rubhysant/data",
  "features": ["rooms", "feedback", "docs", "manager", "events", "market", "studio", "rules"]
}
```

`api_version` and `protocol` are bumped only on breaking changes; older
clients keep connecting while `version` advances.

### `GET /api/rules`

Public. The play and reward rules the server enforces, as the numbers the
completion code branches on — so the in-app **Aturan & Keadilan** card (the
Observatory) cannot claim a rule the server no longer applies:

```json
{
  "min_ms_per_move": 80,
  "max_consolations_per_day": 10,
  "max_room_prizes_per_day": 8,
  "free_prizes_per_puzzle_per_day": 1,
  "daily_reset_utc_hour": 0,
  "record_requires": ["clean", "server_board", "catalogue_length", "watched_pace", "paced"],
  "server_time": 1766900000
}
```

`min_ms_per_move` is the average gap the server needs between streamed moves
for a run to count as played; `record_requires` names the conditions a run has
to meet to write a personal record (no solver help, a board the server drew at
catalogue length, moves it watched land, and a pace it measured).

### `GET /api/manager`

Installed/active release state of the local manager home (public read). Used by
the Manager page to show which version the launcher will start next:

```json
{
  "ok": true,
  "app_version": "0.3.0",
  "home": "/home/user/.local/share/rubhysant",
  "data_dir": "/home/user/.local/share/rubhysant/data",
  "data_dir_custom": false,
  "running_data_dir": "/home/user/.local/share/rubhysant/data",
  "versions_dir": "/home/user/.local/share/rubhysant/versions",
  "installed": ["v0.2.1", "v0.3.0"],
  "active": "v0.3.0",
  "active_dir": "/home/user/.local/share/rubhysant/versions/v0.3.0",
  "data_safe": true
}
```

`data_dir` is the directory the next launch will use (the picker's stored
choice, `RUBHYSANT_DATA_DIR`, or the default) and `data_dir_custom` says whether
it was chosen by the user. `running_data_dir` is the directory this process
actually opened, which is `null` for a server started without one.

### `POST /api/manager/data-dir`

Point the stable user data directory somewhere else. Requires an owner token;
other accounts get `403` with `error_key: "err.manager.owner_only_data_dir"`.
The body is `{ "path": "/home/user/rubhysant-data" }`.

The path is validated before anything is stored: an empty body or path,
a relative path, a path containing `..`, an existing file and any path inside
`<home>/versions/` answer `400` with `error_key`
(`err.manager.data_dir_required`, `err.manager.data_dir_absolute`,
`err.manager.data_dir_parent`, `err.manager.data_dir_file`,
`err.manager.data_dir_versions`). A missing directory is created and a write
probe proves it is writable. The choice is stored in `<home>/data-dir.json`,
which `serve` and `desktop` read on the next launch; nothing is moved or
deleted and the running server keeps writing to `running_data_dir` until it is
restarted, so `restart_required` is `true` whenever the two differ.

```json
{
  "ok": true,
  "data_dir": "/home/user/rubhysant-data",
  "data_dir_custom": true,
  "running_data_dir": "/home/user/.local/share/rubhysant/data",
  "restart_required": true,
  "note": "Direktori data dipilih untuk peluncuran berikutnya; berkas pengguna lama tidak dipindahkan atau dihapus."
}
```

### `POST /api/manager/use`

Switch the active version pointer to an already installed release. Requires an
owner token; other accounts get `403`. The body is `{ "tag": "v0.2.1" }`.
Invalid tags (blank, `..`, separators) return `400`, a tag that is not
installed returns `404`. On success `current.json` is rewritten atomically for
the next launch; the user data directory is never touched.

```json
{
  "ok": true,
  "active": "v0.2.1",
  "active_dir": "/home/user/.local/share/rubhysant/versions/v0.2.1",
  "data_dir": "/home/user/.local/share/rubhysant/data",
  "note": "Versi aktif diganti untuk peluncuran berikutnya; data pengguna tidak disentuh."
}
```

### `POST /api/manager/install`

Download, verify and install a release archive from the GitHub release (or
`RUBHYSANT_RELEASE_BASE`), then point `current.json` at it. Requires an owner
token; other accounts get `403`. The body is `{ "tag": "v0.4.0" }`; invalid
tags return `400` before any network access. The server verifies the archive
sha256 against `SHA256SUMS-packages`, extracts it into
`<home>/versions/<tag>/` atomically (a previous copy of the same tag is
replaced), and never touches the user data directory. A download, checksum or
extraction failure answers `502` with the reason.

```json
{
  "ok": true,
  "active": "v0.4.0",
  "active_dir": "/home/user/.local/share/rubhysant/versions/v0.4.0",
  "data_dir": "/home/user/.local/share/rubhysant/data",
  "output": "Terpasang v0.4.0 (sha256 ... OK) -> ...",
  "note": "Versi terpasang dan dijadikan aktif untuk peluncuran berikutnya; data pengguna tidak disentuh."
}
```

### `GET /api/docs`

Lists the documentation embedded in the server binary: `README.md`,
`CHANGELOG.md` and every `docs/*.md` file. Used by the in-app Manager page.

### `GET /api/docs/{name}`

Returns `{ "name": ..., "content": "<markdown>" }` for an embedded document
(for example `/api/docs/docs/PLAYING.md`). Unknown names return `404`.

### `GET /api/universe`

Dashboard payload (auth optional; when authenticated includes season progress).

```json
{
  "stats": { "explorers": 1, "online": 5, "online_real": 1, "online_archivists": 4, "solves": 120,
             "puzzles": 34, "dimensions": 10, "assets": 24, "expeditions": 6, "crews": 5,
             "events": 3, "posts": 12 },
  "season": { "id": "season-1", "number": 1, "title": "Musim I — Fajar Dimensi Kelima", "days_left": 30,
              "tiers": [{ "tier": 1, "xp_required": 150, "reward_kind": "credits", "reward_value": "100",
                          "reward_label": "100 Kredit Prisma", "credits": 100, "claimed": false, "unlocked": false }],
              "xp": 0 },
  "featured": { "id": "hyper-34", "name": "Tesseract 3⁴", "kind": { "family": "hypercube", "dims": [3,3,3,3] },
                "dim": 4, "sticker_count": 216, "render_mode": "quads", "palette": ["#..."] },
  "daily": { "date": "2026-12-28", "puzzle_id": "cube-3", "puzzle_name": "Kubus 3×3", "par_moves": 30,
             "par_time_ms": 90000, "my_best": { "best_time_ms": 12345, "best_moves": 28 } },
  "activity": [{ "text": "Nyx-7 menaklukkan Kubus 3×3 dalam 21.4 detik", "at": 1766900000, "kind": "free", "puzzle_id": "cube-3" }],
  "online_list": [{ "id": "u_nyx", "name": "Nyx-7", "title": "Arsiparis", "simulated": true }],
  "events": [{ "id": "evt_...", "title": "...", "title_en": "...", "accent": "#5ef2ff",
               "starts_at": 1766900000, "ends_at": 1767000000, "kind": "weekly", "official": true,
               "challenges": 3 }],
  "weekly_last": { "id": "evt-weekly-2972", "title": "Sprint Mingguan: Kubus 3×3",
                   "title_en": "Weekly Sprint: Kubus 3×3", "starts_at": 1766900000, "ends_at": 1767000000,
                   "participants": 4,
                   "leader": { "rank": 1, "user_id": "u_...", "name": "...", "title": "...",
                               "completed": 1, "total_time_ms": 24110 } },
  "server_time": 1766900000
}
```

`events` lists the *active* events only, each with its `kind`
(`official` | `weekly` | `community`) so the client can label an official weekly
board. `weekly_last` is the most recent weekly official board that has already
closed (`null` before the first one ends) with its champion — the Observatory
prints it as "last week's board" so the LiveOps cadence leaves a visible
result.

### `GET /api/catalog`

```json
{ "puzzles": [PuzzleDef...], "acts": [Act...], "trials": [TrialView...], "achievements": [AchievementDef...] }
```

`PuzzleDef` includes `id, name, name_en, kind, family, dim, size_label, difficulty, virtual_only, physical, tags, blurb, blurb_en, accent, scramble_len, par_moves, par_time_ms, solver, render_mode, trial_id, act, order, sticker_count, dims, topology, cubies`.

### `GET /api/puzzles/{id}`

```json
{ "puzzle": PuzzleDef, "info": { "sticker_count": 54, "dim": 3, "dims": [3,3,3], "topology": "plane", "cubies": 27 },
  "generators": [{ "token": "R", "label": "R", "group": "R", "subgroup": "", "moves": [Move] }],
  "palette": ["#..."], "trial": TrialView }
```

## Auth

### `POST /api/auth/register`

Body: `{ "username": "explorer_01", "password": "secret", "display_name": "Explorer" }` (username 3–20 `[a-z0-9_]`, password ≥ 4 chars).

Response: `{ "token": "...", "user": User }`. New accounts receive 150 Prism Credits and starter items `skin-aurora`, `sky-deep-field`, `sound-prism-chimes`. The first non-guest, non-simulated account to register becomes the universe owner (`is_owner: true`) unless `RUBHYSANT_OWNER` pins a username.

### `POST /api/auth/login`

Body: `{ "username", "password" }` → `{ "token", "user" }`.

### `POST /api/auth/guest`

Body: `{ "display_name": "Optional" }` → `{ "token", "user" }` with `is_guest: true`.

### `GET /api/me`

Response:

```json
{ "user": User, "is_owner": true, "feedback_inbox": { "total": 3, "unread": 1, "new": 1, "open": 2 },
  "season": SeasonView, "owned_items": [{ "id", "kind", "name", "payload" }],
  "achievement_defs": [AchievementDef],
  "prize_state": { "date": "2026-12-30", "free_claimed_today": ["cube-3"], "daily_claimed": false,
                   "consolations_left": 9, "room_races_left": 8,
                   "community_prizes_left": 6, "boards_left": 4,
                   "streak": { "current": 3, "best": 7, "today_done": true },
                   "min_ms_per_move": 80 },
  "server_time": 1766900000 }
```

`prize_state` is what today's reward rules still allow this player, read from the
same counters the completion code branches on (`free_prize_day`,
`consolation_day`/`consolation_count`, `room_prize_day`/`room_prize_count`,
`community_prize_day`/`community_prize_count`, `boards_day`/`boards_count`,
`daily`): the puzzles whose free prize was already paid today, whether today's
daily board has paid, how many practice consolations, full race prizes and full
community-board prizes are left, how many community boards (events and
expeditions together) may still be published today, the daily `streak`
(`current` consecutive UTC days cleared, `best` ever, `today_done`), and the
pace the record rule requires. The Play panel shows it before the
first move (`Hadiah & keadilan` / `Prizes & fair play`), so a player is not told
only by a chip on the result card that the board could no longer pay.

`User` fields: `id, username, display_name, title, title_key, bio, is_guest, simulated, is_owner, xp, level, rank, rank_key, xp_to_next, xp_for_next, credits, season_xp, created_at, last_seen, inventory, equipped {skin, skyline, soundscape}, progress {trial_id: {stars, best_time_ms, best_moves, cleared_at}}, achievements [id], stats {solves, total_moves, total_time_ms, best {puzzle_id: ms}}, season_claimed [tier], event_progress {event_id: {completed, total_time_ms, joined_at, bonus_claimed}}, expeditions_cleared [expedition_id], daily {date: {best_time_ms, best_moves}}, notifications [{id, kind, key, vars, title, body, created_at, read}]`. `is_owner` is true for the universe owner (first non-guest, non-simulated registrant, or the username in `RUBHYSANT_OWNER`).

### `PATCH /api/me`

Body: `{ "display_name"?, "bio"?, "title"? }` → `{ "user": User }`.

### `GET /api/me/runs`

The caller's own attempt log, newest first. Token required (anonymous requests
are `401`) and only the caller's runs are ever returned.

Query: `limit` (1–50, default 20).

```json
{ "runs": [{ "id": "r_00042", "puzzle_id": "cube-3", "mode": "free", "ref_id": null,
             "challenge_id": null, "time_ms": 30411, "moves": 19, "created_at": 1766900000,
             "assisted": false, "recorded": true, "paced": true, "practice": false }],
  "total": 12, "counted": 9, "limit": 20 }
```

`assisted`, `recorded` and `paced` are the marks the completion stored, and
`practice` is `assisted || !recorded || !paced` — the same question the result
card answered once. `counted` is how many of all the caller's runs were clean,
paced records. The Profile page renders the last eight attempts as a **Riwayat**
/ **History** card, so a practice lap no longer disappears when the board closes
(the Profile previously showed `stats.best` only, which is records by
definition).

## Sessions & runs

### `POST /api/sessions`

Body:

| Field | Modes | Notes |
| --- | --- | --- |
| `puzzle_id` | free, trial (optional), event (ignored), daily (ignored), expedition (ignored), room (ignored) | Puzzle id. |
| `mode` | all | `free` (default), `trial`, `daily`, `event`, `expedition`, `room`. |
| `trial_id` | trial | Defaults to the trial for `puzzle_id`. Prerequisites are enforced (403 with `requires`). |
| `event_id`, `challenge_id` | event | Event must be active. |
| `expedition_id` | expedition | Increments `plays`. |
| `room_id` | room | Uses the room's puzzle, current seed and round scramble. The session records the room `round` and `started_at`; it can only be completed during that race (a lobby-created session is rejected with `409` after the race starts). |
| `seed`, `scramble_len` | free | Optional overrides (scramble length clamped 1–200). An override makes the board a practice board: the session comes back `custom_board: true` and its completion can never record a personal best or a leaderboard place. |

Response:

```json
{
  "session": { "id": "ses_00001", "puzzle_id": "cube-3", "mode": "free", "seed": 123456789,
               "ref_id": null, "challenge_id": null, "trial_id": null, "started_at": 1766900000,
               "started_at_ms": 1766900000123, "custom_board": false,
               "room_round": null, "room_started_at": null,
               "scramble": [{ "token": "R", "label": "R", "moves": [{ "kind": "slice", "plane": [1,2], "dir": -1, "fixed": [[0,2]] }] }] },
  "puzzle": PuzzleDef,
  "generators": [MoveDef...],
  "palette": ["#..."],
  "trial": TrialView,        // trial mode only
  "event": EventView,        // event mode only
  "expedition": Expedition,  // expedition mode only
  "room": Room,              // room mode only
  "prize_hint": { "status": "practice", "reason": "free_claimed" }
}
```

`prize_hint` is what *this* board will pay, said before the first move. It is
built from the same fields the completion branches on, so it cannot drift from
the rule: `status` is `open` (the full prize is still available) or `practice`
(this run pays at most the once-a-day consolation), and `reason` names the rule
— `custom_board` (a free session with its own `seed`/`scramble_len`),
`free_claimed` (today's prize for this puzzle is spent), `daily_claimed`,
`trial_cleared`, `own_event`, `event_cleared`, `own_expedition`,
`expedition_cleared`, `room_allowance` (today's 8 race prizes are spent) — or
`null` when the prize is open. The Play panel prints it under `Hadiah & keadilan`
/ `Prizes & fair play` next to the `prize_state` summary from `GET /api/me`.

### `POST /api/sessions/{id}/solve`

Body: `{ "moves": ["R", "U'"] }` — moves already applied by the player after the scramble.

Response: `{ "solution": [{ "token", "label", "moves" }], "solver": true, "count": 18, "assisted": true }`. Returns `422` when no solver exists for the puzzle.

Asking the solver is what makes a run assisted, so the server records the use itself: the session is marked `solver_used` (and, for a room session, the round: `Room.round_solver` holds the user ids that asked for help on that scramble and `RoomView.round_solver_names` the matching display names, which the result card shows as `Solver dipakai oleh: <names> · Ronde <round>`), and the completion path then stores `assisted: true` on the run, quarters the rewards and keeps it off every leaderboard even when the client sends `assisted: false`. Because the mark belongs to the round rather than to a membership row, leaving the room and joining again mid-race does not clear it. The race board is drawn at the start gun, so a solver call on a lobby session answers a board the race will never use; the mark is cleared at the gun (along with a rematch's new scramble). Only a rematch — a new scramble — or the start gun clears the mark.

### `POST /api/sessions/{id}/move`

Body: `{ "moves": ["R", "U'"] }` — the moves currently on the board, sent as the player makes them (the Play page sends the whole history as each move lands, so an undo simply shortens it).

Response: `{ "accepted": true, "puzzle_id", "logged": 12, "first_move_at_ms", "last_move_at_ms", "witnessed_ms", "paced", "min_ms_per_move" }`. Every token is validated against the session's puzzle (`400` for an unknown move), only the session owner may stream (`403`), and a completed session is closed (`409`). The server keeps its own arrival clock for each move: the shared prefix with the previous stream keeps its original stamp, and new tokens are stamped now, so an undo followed by a different move is clocked when it actually landed. `witnessed_ms` is the span between the first and last stamped move (`last_move_at_ms - first_move_at_ms`), not the time since the session started; the log is truncated to 4 000 moves.

`paced` is the pace the server just measured for the log it now holds (`witnessed_ms >= (moves - 1) * min_ms_per_move`, the same `paced_span_ok` the completion uses), so a client can tell the player *while the board is open* whether the run it is holding can still become a record: once the stream is the only reason a run counts, a burst posted at the end or a lost request otherwise stays invisible until the result card. The Play panel prints it in the `Hadiah & keadilan` / `Prizes & fair play` block (`Langkah terekam di server (n)`, `Langkah terekam, tapi temponya terlalu cepat untuk rekor`, or `Langkah belum terkirim - masih dicoba lagi` after a failed flush).

### `POST /api/sessions/{id}/complete`

Body: `{ "moves": ["R", "U'", ...], "elapsed_ms": 12345, "assisted": false }`. The `assisted` flag is a claim, not the verdict: a session that called `/solve` is completed as assisted regardless of what the body says.

The response carries `recorded`, `paced` and `witnessed`: a personal record needs a board the player did not draw, played at a pace a player could hold **that the server itself watched**. A run is `recorded: true` only when it is clean (`assisted: false`), the session's board is server-drawn (`custom_board: false`, i.e. no `seed`/`scramble_len` override), the scramble is at least the puzzle's catalog `scramble_len` (a user-built expedition may be shorter), `paced` is true **and** `witnessed` is true. Only a recorded run writes `stats.best` (the key that unlocks the record achievements); every other run still pays its XP and credits but stays off the personal records and the leaderboards.

An expedition is a community board: its author picked the seed and the scramble length. Only the first clean, paced and witnessed clear of *someone else's* expedition pays the full reward and counts as a completion; a repeat clear — or a run on an expedition you published yourself (`session.custom_board: true`) — is a practice lap that pays a tenth of the reward, no credits, and does not increment `Expedition.completions`. `expedition_progress` reports `{"expedition_id", "counted", "own_board", "witnessed", "first_clear", "completions"}`.

The daily board is one fixed scramble all UTC day. Only the first clean, paced and witnessed clear of the day pays the daily prize and writes the day's record; replaying it cleanly improves `best_time_ms`/`best_moves` but pays a tenth of the XP and no credits, and an assisted or unpaced clear pays the same consolation without touching the day's record. `daily_progress` reports `{"date", "counted", "first_clear", "prize_paid", "assisted", "paced", "witnessed", "stale_day", "best_time_ms", "best_moves"}`.

A daily session carries the UTC day its board was dealt on (`session.ref_id`), and a session left open past midnight finishes on a board that is no longer today's: it is `stale_day: true`, `counted: false`, `recorded: false`, pays only the once-a-day consolation out of **today's** budget, writes no record for the older day and takes no place on that day's board (`?scope=daily&ref_id=<date>`). Without that the older day's record could be written — and its leaderboard filled — after the day had closed, and stamping a stale date reset the per-day consolation counter.

A race is the social mode, but a room can be opened, started and rematched by one account alone, so the race prize is a daily allowance: the first 8 clean, paced (witnessed) races of a UTC day pay in full and every race after that — or an assisted or unpaced finish — pays the once-a-day consolation and no credits. `room_progress` reports `{"room_id", "counted", "prize_paid", "races_today", "assisted", "paced"}` and is `null` for every other mode.

A free board is drawn server-side, so it can become a personal record, but the prize is still one clean, paced and witnessed clear per puzzle per UTC day: a same-day repeat on the same puzzle pays a tenth of the XP and no credits (it may still improve `stats.best`), and an assisted or unpaced clear pays the same consolation. A free practice lap pays at least 1 XP when a consolation was actually paid (past the daily consolation budget it pays 0). `free_progress` reports `{"puzzle_id", "date", "counted", "first_clear", "prize_paid", "assisted", "paced", "witnessed"}` and is `null` for every other mode.

The stored time is the time the server watched: `elapsed_ms` is a claim, capped by the wall clock since the session started (above) and now also floored by the span between the first and the last stamped move (`last_move_at_ms - first_move_at_ms`) whenever the session's move log matches the submitted solution. Without that floor a run could be streamed at a human pace and then finished with `elapsed_ms: 1` — the record, the speed achievements and rank #1 would all carry a time the server had watched the run spend longer than. `run.time_ms` is therefore at least the watched span; an honest claim (first move to finish) is always above it and is kept unchanged. A stream that disagrees with the submission is not the run's log, so it floors nothing.

Pacing is measured by the server's own clock whenever the moves were streamed: `witnessed` is true only when the session's move log is non-empty, the same length as the submitted `moves`, and token-for-token identical to it. A witnessed run is `paced` when the span between its first and last stamped move (`last_move_at_ms - first_move_at_ms`) covers the `moves - 1` gaps at `80 ms` each (12.5 moves per second, well past a human on the click/tap board and far slower than a script that solves the scramble offline); a stream that disagrees with the submission is neither witnessed nor paced. The span starts at the first move, not at the session start or race gun: sitting idle and then posting the whole solution in one burst is not a played pace, even if the session was opened long before. A run that streamed nothing (`witnessed: false`) keeps the claim-based check `elapsed_ms >= moves * 80 ms` for `paced`, but it can neither become a record **nor take a prize**: every counted tier (free-board prize, daily prize, trial stars, event challenge and bonus, expedition clear) requires a pace the server watched, so an unstreamed completion pays only the bounded practice consolation (`counted: false`, a tenth of the prize, no credits). The claim can be satisfied by waiting, so it cannot be the reason a challenge completes.

A **room race** follows the same witness rule. The race board is public to the room once the gun fires, so a proven finish is not yet a played one: `RoomMember.witnessed` is true only when one of that player's sessions in the round streamed a log matching the submitted tokens, and `RoomMember.paced` follows the span the server watched between the first and the last stamped move (`last_move_at_ms - first_move_at_ms`), which has to cover the `moves - 1` gaps at `80 ms` each - the same rule the solo board uses, so waiting at the gun and then posting the whole solution in one burst is `witnessed` but not `paced`. A finish posted without that stream - `POST /api/rooms/{id}/finish` with an offline solution, or a session that streamed nothing or a shorter log - stays a finish but is `witnessed: false, paced: false`: it ranks behind every paced finish, does not `counted` in `room_progress` and pays only the practice consolation (a tenth of the prize, no credits). The Play page streams moves in a race too, so an honest race is witnessed; a start and a rematch reset both marks. An unpaced run is treated exactly like an assisted one for personal records: no `stats.best`, no daily best, no trial stars and no leaderboard place (`trial_progress` reports `paced: false` and `counted: false`), while the XP and credits still land.

The server replays `scramble + moves` on the Rust engine. If not solved → `422 { "error": "Puzzle belum terpecahkan.", "solved": false, "in_place": 51, "stickers": 54 }`.

Response:

```json
{
  "accepted": true,
  "recorded": true,
  "paced": true,
  "witnessed": true,
  "run": { "id": "run_00001", "user_id", "user_name", "puzzle_id", "mode", "ref_id", "challenge_id",
           "time_ms", "moves", "assisted", "recorded": true, "paced": true, "simulated": false,
           "scramble": [...], "solution": [...], "created_at", "stars" },
  "rewards": { "xp": 35, "credits": 16, "level_up": false, "level": 2, "rank": "Pengembara", "rank_key": "rank.wanderer" },
  "achievements": [AchievementDef...],
  "trial_progress": { "trial_id", "stars", "best_time_ms", "best_moves", "first_clear", "counted", "paced", "witnessed", "consolation_paid" },
  "daily_progress": { "date", "counted": true, "first_clear": true, "prize_paid": true, "assisted": false, "paced": true, "best_time_ms", "best_moves" },
  "event_progress": { "event_id", "completed": [...], "total_time_ms", "bonus_claimed", "own_event", "witnessed", "stale_event", "counted" },
  "expedition_progress": { "expedition_id", "counted", "own_board", "first_clear", "completions" },
  "free_progress": { "puzzle_id", "date", "counted": true, "first_clear": true, "prize_paid": true, "assisted": false, "paced": true, "witnessed": true },
  "room_progress": { "room_id", "counted": true, "prize_paid": true, "races_today": 1, "assisted": false, "paced": true },
  "personal_best": { "puzzle_id": "cube-2", "improved": true, "time_ms": 25000, "previous_ms": 40000, "gap_ms": null },
  "leaderboard_place": { "scope": "alltime", "puzzle_id": "cube-2", "rank": 3, "total": 41 },
  "user": User,
  "season": SeasonView
}
```

`personal_best` is the record the run walked into, read just before `stats.best` is written: `time_ms` is the stored personal best for the session's puzzle after this completion (or `null` when there is none, e.g. an unrecorded run on a fresh board), `previous_ms` is the record that stood before it (`null` when this is the first one), and `improved` is true only when this run is `recorded` **and** its time beat that record. A slower, assisted, unpaced, unwitnessed, custom-board or stale run therefore reports `improved: false` and can never claim a record it did not break — the client says on the result card what the player just beat, and speaks it through the Play live region. `gap_ms` is the distance a clean but slower run stayed from the record, computed by the server from the two times it stored (`run.time_ms` minus `time_ms`): `null` whenever the run improved the record or was not eligible for one at all, so the client never subtracts its own stopwatch from a server record. `leaderboard_place` is the row the run just took on the all-time board of the session's puzzle (`{ scope: "alltime", puzzle_id, rank, total }`), read after the run is stored from the same per-user best-run rule `GET /api/leaderboards` applies, so the result card and the Ladder can never disagree; `total` is the number of explorers holding a row there. It is `null` for every run that may not record (assisted, unpaced, unwitnessed, custom board, stale day/event, repeat-prize practice lap), because such a run holds no place at all.


Rewards: free `10 + 5·difficulty` XP / `5 + 2·difficulty` credits - but a free session that overrides `seed` or `scramble_len` is a board the player drew (`custom_board: true`) and pays only a tenth of the XP and no credits, the same practice rule your own expedition and your own event follow; trial first clear `reward_xp` / `reward_credits` (10% XP on repeats); daily `25 + 4·difficulty` / `15 + 3·difficulty` on the first clean, paced clear of the UTC day (10% XP and no credits on repeats, an assisted or unpaced clear); event challenge rewards + full-event bonus on a live event published by someone else (10% XP and no credits on a challenge of your own event, which also pays no bonus and records nothing; a session opened while an event was live but finished after it closed is `stale_event: true`, `counted: false`, pays only the consolation, leaves the challenge open, adds nothing to the event clock, claims no bonus and takes no row on the closed board); expedition `15 + 3·difficulty` / `8 + 2·difficulty` on the first clear of another explorer's board (10% XP and no credits on a repeat or on your own board); room `20 + 4·difficulty` / `10 + 3·difficulty` for the day's first 8 clean, paced races (`User.room_prize_day` / `room_prize_count`), after which - and for an assisted or unpaced finish - a race is a practice lap that pays a tenth of the XP and no credits. Assisted runs earn ¼. Level-ups grant `25 × level` bonus credits. Every practice consolation (a tenth of the prize, no credits) is capped at 10 payments per UTC day (`User.consolation_day` / `consolation_count`); past the budget a practice lap pays 0 XP and 0 credits. An assisted or unpaced trial clear pays that consolation (quartered if assisted), never the first-clear prize or credits, and leaves the trial uncleared.

### `GET /api/leaderboards`

Query: `scope` = `alltime` (default) | `weekly` | `daily` | `trial` | `event` | `expedition` | `xp`; optional `puzzle_id`, `ref_id`, `limit` (1–100, default 50).

Run-based scopes return `{ "scope", "puzzle_id", "ref_id", "rows": [{ "rank", "run_id", "user_id", "name", "title", "title_key", "simulated", "time_ms", "moves", "puzzle_id", "puzzle_name", "mode", "stars", "created_at", "created_iso" }], "total", "me" }` — best run per user; assisted runs and unrecorded practice runs (`recorded: false`) are excluded. `total` is the size of the whole board, not of the page returned.

`scope=xp` returns `{ "scope": "xp", "rows": [{ "rank", "user_id", "name", "title", "title_key", "simulated", "xp", "level", "rank_title", "rank_title_key", "solves" }], "me" }` (guests excluded).

`me` is the signed-in caller's own standing on the board they asked for, `{ "rank", "total" }`, read from the full list the rows are cut from — so a player outside the `limit` rows still gets an answer to the number the result card printed (`leaderboard_place`). It is `null` when the request carries no token or when the caller holds no row on that board, and `total` is always the full board size. `rank_title` is the Indonesian sentence, `rank_title_key` the language-neutral key the client renders through `rankText()`; every other shape that reports a rank (`User.rank` + `User.rank_key`, the completion rewards, the `rank` var of a `notif.level.up` notification) follows the same rule. The Archivists' role titles follow the same rule: every shape that reports a user's `title` (leaderboard rows, the XP board, the online list, crew members, a transmission's `author_title` and an expedition's `author_title`) also carries `title_key` (a `bot.title.*` key) or `author_title_key`, and the client renders it through `titleText()` with the Indonesian string as the fallback; a title a player typed has an empty key and is shown as written.

### `GET /api/runs/{id}/replay`

```json
{ "run": Run, "puzzle": PuzzleDef, "scramble": [{ "token", "label", "moves" }],
  "solution": [{ "token", "label", "moves" }], "palette": ["#..."] }
```

### `GET /api/daily`

```json
{ "date": "2026-12-28", "puzzle_id": "cube-3", "puzzle": PuzzleDef, "seed": 123,
  "scramble": [{ "token", "label", "moves" }], "par_moves": 30, "par_time_ms": 90000,
  "leaderboard": [LeaderboardRow...], "my_best": { "best_time_ms", "best_moves" },
  "streak": { "current": 3, "best": 7, "today_done": true }, "ends_at": 1766966400 }
```

`streak` counts the UTC days the daily board was cleared cleanly and in a row.
Today stays open until UTC midnight, so a run that ended yesterday still reads
as `current` while `today_done` is `false`; a missed day resets `current` and
keeps `best`. Signed-out readers get zeroes.

## Events & season

### `GET /api/events`

`{ "events": [EventView...], "season": SeasonView, "server_time": 1766900000 }`

`EventView`: `id, title, title_en, description, description_en, kind ("official"|"community"|"weekly"), starts_at, ends_at, accent, challenges [{id, title, title_en, puzzle_id, puzzle_name, puzzle_name_en, accent, difficulty, dim, size_label, seed, par_moves, par_time_ms, reward_credits, reward_xp, completed}], reward_credits, reward_xp, official, created_by, participants, joined, my_completed, my_total_time_ms, bonus_claimed, status ("upcoming"|"active"|"ended"), leaderboard [{rank, user_id, name, title, simulated, completed, total_time_ms}]`.

### The official weekly board

Every UTC week the server publishes one official event of its own: `id`
`evt-weekly-<week index>`, `kind: "weekly"`, a Monday-00:00-UTC window of seven
days, one challenge drawn from the catalogue rotation (`cube-3`, `hyper-24`,
`mosaic-4`, `torus-3`, `hyper-25`) with a server-drawn scramble, and the same
`title` / `title_en` pair ("Sprint Mingguan: …" / "Weekly Sprint: …") the seeded
official events. The board is drawn on the first server boot or the first
`GET /api/events` of the week, so a universe that runs for weeks never ends up
with an empty Events tab; only the last four weekly boards are kept. Weekly
challenges follow the same reward and record rules as any other event
(`counted` needs a clean, watched, paced clear of someone else's board). The
reset window is published by `GET /api/rules` (`weekly_event_reset_day:
"monday"`, `weekly_event_reset_utc_hour: 0`).

### `POST /api/events`

Body: `{ "title": "3–60 chars", "description"?: "≤400", "puzzle_id": "cube-3", "duration_hours"?: 1–168 (default 72), "challenge_title"? }` → `{ "event": EventView }`. Creates a community event with one challenge; the creator is auto-joined.

### `POST /api/events/{id}/join`

→ `{ "event": EventView }`. Fails with `403` if the event has ended.

### `POST /api/season/claim`

Body: `{ "tier": 1 }` → `{ "user": User, "tier": SeasonTier, "season": SeasonView }`. Requires `season_xp >= xp_required` and not already claimed. Reward kinds: `credits`, `skin` (adds item to inventory), `title` (sets user title).

## Bazaar (marketplace)

### `GET /api/market`

Query: `category` = `all` | `skin` | `skyline` | `soundscape` | `pack` | `template`; `q` (search name/description/tags); `sort` = `popular` (downloads) | `new` | `rating` | `price`.

Response: `{ "items": [MarketItemView...], "categories": [...] }` where each item adds `rating` (0–5, one decimal), `owned`, `my_rating`, `equipped`.

`MarketItem`: `id, kind, name, description, creator_id, creator_name, price, rating_sum, rating_count, ratings, downloads, payload, tags, created_at, official`.

### `POST /api/market/publish`

Body: `{ "kind": "skin"|"skyline"|"soundscape"|"pack"|"template", "name": "3–40 chars", "description"?, "price"?: 0–10000, "payload": {...}, "tags"?: [...] }`.

- `skin` requires `payload.colors` with at least 4 colors.
- `skyline` payload: `{ "gradient": ["#...", "#...", "#..."], "accent": "#...", "nebula": ["#...", "#..."] }`.
- `soundscape` payload: `{ "wave", "base_hz", "tempo", "decay", "scale": [semitones] }`.
- `template` payload: `{ "puzzle_id", "scramble_len", "par_moves", "par_time_ms", "notes" }`.
- `pack` payload: `{ "items": [...] }`.

Response: `{ "item": MarketItem, "user": User, "achievements": [...] }`. The creator receives the item in their inventory.

### `POST /api/market/{id}/acquire`

Buys the item with Prism Credits → `{ "user": User, "item": MarketItem, "achievements": [...] }` (or `{ "already_owned": true }`). Returns `402` with `{price, credits}` if funds are insufficient.

### `POST /api/market/{id}/rate`

Body: `{ "stars": 1–5 }` → `{ "item": MarketItemView }`. Re-rating replaces the previous rating.

### `POST /api/market/{id}/equip`

Equips a `skin`, `skyline` or `soundscape` → `{ "user": User, "item": MarketItem }`. Official items can be equipped without owning them.

## Commons

### `GET /api/community/posts?channel=`

`{ "posts": [PostView...], "channels": ["pengumuman","strategi","karya","tanya","lore","temuan"] }`

`PostView`: `id, channel, author_id, author_name, author_title, title, body, tags, likes, created_at, comments [{id, author_id, author_name, body, created_at}], like_count, comment_count, liked`.

### `POST /api/community/posts`

Body: `{ "channel": "tanya", "title": "3–80 chars", "body": "≤4000 chars", "tags"?: ["..."] }` → `{ "post": PostView, "achievements": [...] }`.

### `POST /api/community/posts/{id}/like`

Toggles the like → `{ "post": PostView }`.

### `POST /api/community/posts/{id}/comments`

Body: `{ "body": "≤1000 chars" }` → `{ "post": PostView }`.

## Crews

### `GET /api/crews`

`{ "crews": [{ "id", "name", "motto", "leader_id", "leader_name", "members": [{id, name, title, xp, level, simulated}], "member_count", "xp", "joined", "created_at" }] }` — sorted by total member XP.

### `POST /api/crews`

Body: `{ "name": "3–32 chars", "motto"?: "≤80" }` → `{ "crew": CrewView }`. Names are unique (case-insensitive); the creator leaves any previous crew.

### `POST /api/crews/{id}/join`

→ `{ "crew": CrewView }`. Joining moves the user out of any previous crew.

## Expeditions & Studio

### `GET /api/expeditions`

`{ "expeditions": [ExpeditionView...] }` — `ExpeditionView` adds `puzzle_name, puzzle_name_en, accent, difficulty, dim, size_label, author_title, mine`.

### `POST /api/expeditions`

Body: `{ "title": "3–60 chars", "description"?: "≤400", "puzzle_id", "seed"?, "scramble_len"?: 1–200, "par_moves"?: 1–1000, "par_time_ms"?: 1000–3600000, "skin"? }` → `{ "expedition": ExpeditionView, "achievements": [...] }`.

### `GET /api/studio/blueprints`

Auth required. `{ "blueprints": [Blueprint...] }` for the current user.

### `POST /api/studio/blueprints`

Body: `{ "name": "2–50 chars", "puzzle_id", "seed"?, "scramble_len"?, "par_moves"?, "par_time_ms"?, "notes"?: "≤500" }` → `{ "blueprint": Blueprint }`.

### `DELETE /api/studio/blueprints/{id}`

→ `{ "ok": true }`.

## Notifications

A notification is written in two forms at once: `title`/`body` are the
Indonesian sentence the server has always stored (the fallback for old clients
and exports), and `key` + `vars` are the language-neutral pair the web client
renders instead — the title as `t(key)`, the body as `t(key + ".body")` with
`vars`. A var that is itself a key (`notif.why.*`, the reason a practice lap
paid only a consolation) is translated too, and an achievement notification
carries the achievement `id` so the client picks its name and description in
the player's language. Rows written before this carry no `key` and keep their
stored text.

### `POST /api/notifications/read`

Marks all notifications read → `{ "user": User }`.

## Live rooms

Rooms are real-time race lobbies. Up to 8 explorers (real or simulated Archivists) share a puzzle, scramble, live progress, chat and rematch rounds. Every room mutation broadcasts `{"type":"room","room":RoomView}` and a refreshed `{"type":"rooms","rooms":[RoomView]}` summary to all WebSocket clients.

`RoomView` includes `id, code, name, host_id, host_name, puzzle_id, seed, status ("waiting"|"racing"|"finished"), members [{user_id, name, ready, progress, finished, time_ms, moves, simulated, target_ms, assisted, witnessed, paced, left, solver_used}], created_at, started_at, started_at_ms, simulated, puzzle_name, accent, size_label, difficulty, member_count, ranking [user_id], scramble [tokens], chat [ChatMessage], round, round_wins [{round, winner_id, winner_name, time_ms}], series [{user_id, name, wins}]`.

`ranking` is the podium order: finishers first, racers still in the room ahead of a departed result row (`left: true`), solver-assisted finishes (`assisted: true`) behind every clean finish, then the fastest time, then live progress. Assisted runs never count on a leaderboard, so a room race never crowns one either; the client renders this list instead of sorting on its own. A rematch and a race start clear both `finished` and `assisted`. The room `scramble` uses the puzzle's catalog `scramble_len` and is the same move sequence returned by a room-mode session created after the start; while the room is `waiting` it is empty, because the board is drawn at the start gun (`POST /api/rooms/{id}/start` re-seeds the room from the start timestamp), so a lobby cannot be pre-solved.

### `GET /api/rooms`

`{ "rooms": [RoomView...] }`.

### `POST /api/rooms`

Body: `{ "puzzle_id"?: "cube-3", "name"?: "≤40 chars", "simulated"?: true }` → `{ "room": RoomView }`. With `simulated: true` two Archivists join automatically.

### `POST /api/rooms/quick`

Body: `{ "puzzle_id"?: "cube-3" }`. Joins the best real-player waiting room (matching the puzzle when given, or one the caller is already in; simulated-only rooms are skipped), or creates a new real-player room with the caller ready. → `{ "room": RoomView, "created": true|false }`.

### `POST /api/rooms/join-code`

Body: `{ "code": "A1B2" }` (case-insensitive 4-character room code) → `{ "room": RoomView }`. Fails `404` when no room has that code, `409` when full or finished.

### `POST /api/rooms/{id}/join`

→ `{ "room": RoomView }`. Fails with `409` if the room is finished or full.

### `POST /api/rooms/{id}/leave`

→ `{ "ok": true, "room": RoomView | null }`. Host transfers to the next non-simulated member when one remains (otherwise a simulated member); empty rooms are removed. A racer who already has a result on the current round keeps their membership row, flagged `left: true`: it stays on the podium and in every result card, takes no seat (`member_count`, the 8-seat limit, the ready count and the chat door ignore it) and no longer holds the race open (`refresh_room` closes the round when the racers still in the room are done). Joining again revives that same row with its finish, `assisted` and `paced` flags intact, so leaving and rejoining cannot wipe a solver mark or re-race the same board; the next rematch drops departed rows.

### `POST /api/rooms/{id}/ready`

Member only; non-members get `403`. Body: `{ "ready": true }` → `{ "room": RoomView }`.

### `POST /api/rooms/{id}/start`

Host only. Sets status to `racing`, assigns simulated Archivists target times → `{ "room": RoomView }`.

### `POST /api/rooms/{id}/progress`

Body: `{ "progress": 0–100, "moves": 12 }` → `{ "room": RoomView, "changed": boolean }`. Requires a `racing` room and membership (`403` for non-members, `409` outside a race); ignored once the member has finished; broadcasts only when progress or moves changed.

### `POST /api/rooms/{id}/finish`

Body: `{ "tokens": ["U", "R'"], "time_ms": 22000, "assisted"?: false }` → `{ "room": RoomView, "podium": { rank, total, time_ms, moves, paced, witnessed, assisted }, "room_progress": { room_id, counted, prize_paid, races_today, assisted, paced }, "rewards": { xp, credits, level_up, level, rank, rank_key }, "run": Run, "recorded", "witnessed", "achievements": [AchievementDef...], "personal_best": { puzzle_id, improved, time_ms, previous_ms, gap_ms }, "leaderboard_place": { scope, puzzle_id, rank, total } | null, "user": UserView }`. The finish must be **proven**: `tokens` is the move list that solves the room's current scramble and is replayed on the server exactly like a session completion — a bare `{ "moves": 1, "time_ms": 1 }` claim is refused with `422` (as is an empty or wrong move list), and the recorded `moves` count comes from the proof. The race payout is the same one a `room` session completion pays (`pay_race`): a clean, paced finish takes the day's full prize (`20 + 4·difficulty` XP, `10 + 3·difficulty` credits) while the `MAX_ROOM_PRIZES_PER_DAY` allowance lasts, and an assisted or unwatched finish is a practice lap worth only the once-a-day consolation and no credits — `room_progress` says which one it was, `rewards` what it paid and `podium` where the finish landed in the room's `ranking` (`rank`, `total`). The record follows the same rule as the session path: a clean, paced, witnessed finish on the board the server drew at the gun at catalog length stores a `Run` (`mode: "room"`), writes `stats.best`, counts the solve and answers with `run`, `recorded`, `witnessed`, `achievements`, `personal_best` and `leaderboard_place` — the same shapes `POST /api/sessions/{id}/complete` returns, so a race win is on the Arena board, in the Profile history and replayable whichever endpoint finished it. A finish with no move stream behind it (proven, but unwatched) records nothing: `recorded: false`, no `stats.best`, no board row and `leaderboard_place: null`. Both endpoints share the daily race allowance and the one finish per round, so using both does not pay or record twice. `assisted: true` marks the finish as solver-assisted, which puts it behind every clean finish in `ranking`; a round in which the server solver was used is marked assisted whether or not the body says so. Requires a `racing` room and membership, and rejects a member who already finished (`409`) so results cannot be rewritten. The reported `time_ms` is capped at the wall-clock time elapsed since the race started (at least 1 ms, measured to millisecond precision), so a client cannot claim a finish faster than the race has run, and it is floored by the span the server watched the winning stream land in — a racer who streamed a real, human-paced solve cannot hand in `time_ms: 1` and keep the 1 ms on the podium. An honest claim (first move to finish, always the longer number) is stored unchanged. Completing a room session via `/api/sessions/{id}/complete` also marks the member finished under the same race/membership guards; a session created before a rematch is rejected with `409` because it no longer matches the room's current seed, and a session created while the room was still `waiting` is rejected with `409` because it was not bound to the running race's `started_at`.

### `POST /api/rooms/{id}/rematch`

Host only. Resets the room to `waiting` with a fresh scramble and increments `round`; the host is ready, others must ready up. Fails `409` while racing. → `{ "room": RoomView }`.

A rematch closes the round it clears: if the round had a clean, paced finisher, the first of them in `ranking` order is recorded as that round's winner in `Room.round_wins` (`{round, winner_id, winner_name, time_ms}`, the last 32 rounds kept) and the tally is published as `RoomView.series` (`[{user_id, name, wins}]`, most wins first). A series point follows the race prize rule — an assisted or impossibly fast finish can win a round on the board but never a point — so a race played as a series (best of 3 or 5) keeps its score across rematches; the Play room panel prints it as `Skor seri: <name> <wins> · …`.

### `POST /api/rooms/{id}/chat`

Body: `{ "body": "text" }` (≤300 chars) → `{ "message": ChatMessage }`. Broadcasts `{"type":"room_chat","room_id":id,"message":ChatMessage}`.

## Feedback

Community feedback flows from the in-app **Masukan** board to the owner's inbox. See [FEEDBACK.md](FEEDBACK.md) for the full loop.

Kinds: `feature`, `bug`, `idea`, `other`. Statuses: `new`, `triaged`, `planned`, `in_progress`, `fixed`, `closed`, `declined`. Priorities: `low`, `normal`, `high`, `critical`.

### `GET /api/feedback`

Auth optional. Query: `kind`, `status`, `mine=1`, `q`, `sort=new|votes`, `box=inbox` (owner only; supports the same kind, status and q filters), `include_archived=1` (owner only; also returns archived items, which are hidden everywhere else). Response:

```json
{ "items": [FeedbackView...], "counts": { "total": 4, "unread": 1, "new": 1, "open": 3, "archived": 0, "by_status": {}, "by_kind": {} },
  "is_owner": true, "owner_name": "Explorer", "kinds": ["feature","bug","idea","other"],
  "statuses": ["new","triaged","planned","in_progress","fixed","closed","declined"],
  "priorities": ["low","normal","high","critical"] }
```

`FeedbackView` includes `id, kind, title, body, user_name, page, puzzle_id, source, status, priority, votes, voted, mine, owner_note, seen_by_owner, archived, created_at, updated_at, resolved_at, history, github_url`; `contact` and `user_id` are included for the owner and the submitter. The owner view additionally includes `delivery: { configured, status, attempts, http_status, last_attempt_at, delivered_at, history }` for the webhook delivery log; `history` keeps up to 10 recent delivery outcomes `{ at, status, attempts, http_status }`, including manual retries.

### `POST /api/feedback`

Auth optional (anonymous allowed). Body: `{ "kind"?, "title", "body", "contact"?, "page"?, "puzzle_id"?, "source"?, "priority"? }`. Title ≥3 chars, body ≥5 chars. Stores the item, notifies every owner, broadcasts `{"type":"feedback","feedback":FeedbackView,"owner":true}` and POSTs to `RUBHYSANT_FEEDBACK_WEBHOOK` when configured. Response:

```json
{ "feedback": FeedbackView, "delivered": { "stored": true, "webhook": false, "owner_notified": true },
  "github_url": "https://github.com/tonhabits/rubhysant/issues/new?..." }
```

### `GET /api/feedback/inbox`

Owner only. Returns every active (non-archived) item sorted oldest-first plus counts: `{ "items": [FeedbackView...], "counts": {...} }`.

### `POST /api/feedback/seen`

Owner only. Marks every unseen feedback item as seen and returns `{ "changed": N, "counts": {...} }`. Broadcasts a refresh frame so open inboxes update.

### `POST /api/feedback/bulk`

Owner only. Body: `{ "ids": ["fb_..."], "status"?, "priority"?, "owner_note"?, "archived"? }` (at least one of `status`, `priority`, `owner_note` or `archived`). Applies the change to every matching item, appends one history entry per changed item, marks changed items seen, notifies their submitters and broadcasts a refresh frame. `owner_note` is trimmed and truncated to 1000 chars like `PATCH`. `archived: true` hides the items from the board, the inbox and the counts while keeping them stored; the owner can list them with `include_archived=1` and restore them with `archived: false`. Archiving does not notify submitters. Unknown ids are ignored; unchanged items are not rewritten. Rejects empty `ids`, unknown status/priority values and non-boolean `archived` with `400`, and non-owners with `403`. → `{ "matched": 2, "updated": 2, "items": [FeedbackView...], "counts": {...} }`.

### `PATCH /api/feedback/{id}`

Owner only. Body: `{ "status"?, "priority"?, "owner_note"?, "seen_by_owner"? }`. Changing status, priority or owner_note appends an entry to history; changing status sets `resolved_at` for `fixed`/`closed`/`declined`. Invalid input is rejected before anything is mutated. The submitter is notified only when status, priority or owner_note actually changed, and the broadcast uses the public view without private contact fields. → `{ "feedback": FeedbackView }`.

### `POST /api/feedback/{id}/vote`

Auth required. Toggles the caller's vote. → `{ "feedback": FeedbackView }`.

## WebSocket

Connect: `ws://<host>:<port>/ws?token=<token>`.

Server → client frames:

| `type` | Payload |
| --- | --- |
| `hello` | `{ server_time, rooms: [RoomView], chat: [ChatMessage], you: {id, name, title, title_key} \| null }` |
| `presence` | `{ online, online_real, online_archivists, explorers: [{id, name, title, title_key, simulated}] }` |
| `chat` | `{ message: ChatMessage }` = `{ id, user_id, name, title, title_key, body, key, vars, at, simulated }` — `key` (`chat.seed.*`) is set on the five archived Archivists' lines and empty on anything a player typed, and the client renders it through `chatText()` with `body` as the fallback |
| `rooms` | `{ rooms: [RoomView] }` |
| `room` | `{ room: RoomView }` |
| `room_chat` | `{ room_id, message: ChatMessage }` |
| `feedback` | `{ feedback: FeedbackView, owner: boolean }` |
| `activity` | `{ text, at }` |
| `tick` | `{ t }` |
| `error` | `{ error }` |

Client → server frames:

| Frame | Effect |
| --- | --- |
| `{ "type": "chat", "body": "text" }` | Broadcasts a chat message (auth required, ≤500 chars). |
| `{ "type": "ping" }` | Replies `{ "type": "pong", "t": <unix> }`. |
| `{ "type": "rooms" }` | Replies with the current full room payload list. |
