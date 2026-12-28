# RUBHYSANT API Reference

Base URL: `http://<host>:<port>` (default `http://127.0.0.1:8787`).

- REST endpoints live under `/api`.
- JSON request bodies use `Content-Type: application/json`.
- Authenticated endpoints expect `Authorization: Bearer <token>`.
- Errors return `{ "error": "message", ...extra }` with an appropriate HTTP status (`400`, `401`, `402`, `403`, `404`, `409`, `422`).
- The WebSocket endpoint is `/ws?token=<token>` (token optional for read-only presence/chat).

## Public

### `GET /api/health`

```json
{ "ok": true, "name": "RUBHYSANT", "version": "0.1.0", "time": 1766900000, "iso": "2026-12-28T03:00:00Z" }
```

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
  "events": [{ "id": "evt_...", "title": "...", "accent": "#5ef2ff", "ends_at": 1767000000, "challenges": 3 }],
  "server_time": 1766900000
}
```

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

Response: `{ "token": "...", "user": User }`. New accounts receive 150 Prism Credits and starter items `skin-aurora`, `sky-deep-field`, `sound-prism-chimes`.

### `POST /api/auth/login`

Body: `{ "username", "password" }` → `{ "token", "user" }`.

### `POST /api/auth/guest`

Body: `{ "display_name": "Optional" }` → `{ "token", "user" }` with `is_guest: true`.

### `GET /api/me`

Response:

```json
{ "user": User, "season": SeasonView, "owned_items": [{ "id", "kind", "name", "payload" }],
  "achievement_defs": [AchievementDef], "server_time": 1766900000 }
```

`User` fields: `id, username, display_name, title, bio, is_guest, simulated, xp, level, rank, xp_to_next, xp_for_next, credits, season_xp, created_at, last_seen, inventory, equipped {skin, skyline, soundscape}, progress {trial_id: {stars, best_time_ms, best_moves, cleared_at}}, achievements [id], stats {solves, total_moves, total_time_ms, best {puzzle_id: ms}}, season_claimed [tier], event_progress {event_id: {completed, total_time_ms, joined_at, bonus_claimed}}, daily {date: {best_time_ms, best_moves}}, notifications [{id, kind, title, body, created_at, read}]`.

### `PATCH /api/me`

Body: `{ "display_name"?, "bio"?, "title"? }` → `{ "user": User }`.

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
| `room_id` | room | Uses the room's puzzle and seed. |
| `seed`, `scramble_len` | free | Optional overrides (scramble length clamped 1–200). |

Response:

```json
{
  "session": { "id": "ses_00001", "puzzle_id": "cube-3", "mode": "free", "seed": 123456789,
               "ref_id": null, "challenge_id": null, "trial_id": null, "started_at": 1766900000,
               "scramble": [{ "token": "R", "label": "R", "moves": [{ "kind": "slice", "plane": [1,2], "dir": -1, "fixed": [[0,2]] }] }] },
  "puzzle": PuzzleDef,
  "generators": [MoveDef...],
  "palette": ["#..."],
  "trial": TrialView,        // trial mode only
  "event": EventView,        // event mode only
  "expedition": Expedition,  // expedition mode only
  "room": Room               // room mode only
}
```

### `POST /api/sessions/{id}/solve`

Body: `{ "moves": ["R", "U'"] }` — moves already applied by the player after the scramble.

Response: `{ "solution": [{ "token", "label", "moves" }], "solver": true, "count": 18 }`. Returns `422` when no solver exists for the puzzle.

### `POST /api/sessions/{id}/complete`

Body: `{ "moves": ["R", "U'", ...], "elapsed_ms": 12345, "assisted": false }`.

The server replays `scramble + moves` on the Rust engine. If not solved → `422 { "error": "Puzzle belum terpecahkan.", "solved": false, "in_place": 51, "stickers": 54 }`.

Response:

```json
{
  "accepted": true,
  "run": { "id": "run_00001", "user_id", "user_name", "puzzle_id", "mode", "ref_id", "challenge_id",
           "time_ms", "moves", "assisted", "simulated": false, "scramble": [...], "solution": [...],
           "created_at", "stars" },
  "rewards": { "xp": 35, "credits": 16, "level_up": false, "level": 2, "rank": "Pengembara" },
  "achievements": [AchievementDef...],
  "trial_progress": { "trial_id", "stars", "best_time_ms", "best_moves", "first_clear" },
  "event_progress": { "event_id", "completed": [...], "total_time_ms", "bonus_claimed" },
  "user": User,
  "season": SeasonView
}
```

Rewards: free `10 + 5·difficulty` XP / `5 + 2·difficulty` credits; trial first clear `reward_xp` / `reward_credits` (10% XP on repeats); daily `25 + 4·difficulty` / `15 + 3·difficulty`; event challenge rewards + full-event bonus; expedition `15 + 3·difficulty` / `8 + 2·difficulty`; room `20 + 4·difficulty` / `10 + 3·difficulty`. Assisted runs earn ¼. Level-ups grant `25 × level` bonus credits.

### `GET /api/leaderboards`

Query: `scope` = `alltime` (default) | `weekly` | `daily` | `trial` | `event` | `expedition` | `xp`; optional `puzzle_id`, `ref_id`, `limit` (1–100, default 50).

Run-based scopes return `{ "scope", "puzzle_id", "ref_id", "rows": [{ "rank", "run_id", "user_id", "name", "title", "simulated", "time_ms", "moves", "puzzle_id", "puzzle_name", "mode", "stars", "created_at", "created_iso" }] }` — best run per user, assisted runs excluded.

`scope=xp` returns `{ "scope": "xp", "rows": [{ "rank", "user_id", "name", "title", "simulated", "xp", "level", "rank_title", "solves" }] }` (guests excluded).

### `GET /api/runs/{id}/replay`

```json
{ "run": Run, "puzzle": PuzzleDef, "scramble": [{ "token", "label", "moves" }],
  "solution": [{ "token", "label", "moves" }], "palette": ["#..."] }
```

### `GET /api/daily`

```json
{ "date": "2026-12-28", "puzzle_id": "cube-3", "puzzle": PuzzleDef, "seed": 123,
  "scramble": [{ "token", "label", "moves" }], "par_moves": 30, "par_time_ms": 90000,
  "leaderboard": [LeaderboardRow...], "my_best": { "best_time_ms", "best_moves" }, "ends_at": 1766966400 }
```

## Events & season

### `GET /api/events`

`{ "events": [EventView...], "season": SeasonView, "server_time": 1766900000 }`

`EventView`: `id, title, title_en, description, description_en, kind ("official"|"community"), starts_at, ends_at, accent, challenges [{id, title, title_en, puzzle_id, puzzle_name, puzzle_name_en, accent, difficulty, dim, size_label, seed, par_moves, par_time_ms, reward_credits, reward_xp, completed}], reward_credits, reward_xp, official, created_by, participants, joined, my_completed, my_total_time_ms, bonus_claimed, status ("upcoming"|"active"|"ended"), leaderboard [{rank, user_id, name, title, simulated, completed, total_time_ms}]`.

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

### `POST /api/notifications/read`

Marks all notifications read → `{ "user": User }`.

## Live rooms

### `GET /api/rooms`

`{ "rooms": [RoomView...] }` — `RoomView` includes `id, code, name, host_id, host_name, puzzle_id, seed, status ("waiting"|"racing"|"finished"), members [{user_id, name, ready, progress, finished, time_ms, moves, simulated, target_ms}], created_at, started_at, simulated, puzzle_name, accent, size_label, difficulty, member_count, scramble [tokens]`.

### `POST /api/rooms`

Body: `{ "puzzle_id"?: "cube-3", "name"?: "≤40 chars", "simulated"?: true }` → `{ "room": RoomView }`. With `simulated: true` two Archivists join automatically.

### `POST /api/rooms/{id}/join`

→ `{ "room": RoomView }`. Fails with `409` if the room is finished.

### `POST /api/rooms/{id}/leave`

→ `{ "ok": true }`. Host transfers to the next member; empty rooms are removed.

### `POST /api/rooms/{id}/ready`

Body: `{ "ready": true }` → `{ "room": RoomView }`.

### `POST /api/rooms/{id}/start`

Host only. Sets status to `racing`, assigns simulated Archivists target times → `{ "room": RoomView }`.

### `POST /api/rooms/{id}/progress`

Body: `{ "progress": 0–100, "moves": 12 }` → `{ "room": RoomView }`. Ignored once the member has finished.

### `POST /api/rooms/{id}/finish`

Body: `{ "moves": 30, "time_ms": 22000 }` → `{ "room": RoomView }`. (Completing a room session via `/api/sessions/{id}/complete` also marks the member finished.)

## WebSocket

Connect: `ws://<host>:<port>/ws?token=<token>`.

Server → client frames:

| `type` | Payload |
| --- | --- |
| `hello` | `{ server_time, rooms: [RoomSummary], chat: [ChatMessage], you: {id, name, title} \| null }` |
| `presence` | `{ online, online_real, online_archivists, explorers: [{id, name, title, simulated}] }` |
| `chat` | `{ message: { id, user_id, name, title, body, at, simulated } }` |
| `rooms` | `{ rooms: [{ id, name, code, puzzle_id, status, member_count, host_name }] }` |
| `room` | `{ room: RoomView }` |
| `activity` | `{ text, at }` |
| `tick` | `{ t }` |
| `error` | `{ error }` |

Client → server frames:

| Frame | Effect |
| --- | --- |
| `{ "type": "chat", "body": "text" }` | Broadcasts a chat message (auth required, ≤500 chars). |
| `{ "type": "ping" }` | Replies `{ "type": "pong", "t": <unix> }`. |
| `{ "type": "rooms" }` | Replies with the current room summary list. |
