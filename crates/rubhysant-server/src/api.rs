//! HTTP API handlers for the RUBHYSANT universe.

use crate::model::*;
use crate::{
    add_notification_keyed, auth, auth_opt, daily_puzzle, daily_streak, deliver_feedback_webhook, elapsed_since_ms, enrich_puzzle,
    evaluate_achievements, feedback_webhook_url, iso, level_for, now, now_ms, online_counts, palette_for, public_user,
    rank_for, rank_key_for, refresh_room,
    today_utc, ApiError, AppState, Note,
};
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Algorithm, Argon2, Params, Version,
};
use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{delete, get, patch, post},
    Json, Router,
};
use rubhysant_core::{
    achievements, achievements_ref, acts, basic_moves, catalog, catalog_ref, find_puzzle, find_trial, is_solved,
    label_for_move, metrics, parse_token, scramble_defs, scramble_tokens, seed_from, solve_tokens, state_hash,
    trial_for_puzzle, trials_ref, MoveDef, Puzzle, PuzzleDef, Rng, ScrambleMove, Trial,
};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

/// The fastest sustained pace the server believes a player held on the board:
/// 12.5 moves per second, well past a human speedcuber on the click/tap board but
/// far slower than a script that solves the scramble offline. A completion whose
/// reported span is shorter than `moves * MIN_MS_PER_MOVE` was not played.
pub const MIN_MS_PER_MOVE: u64 = 80;

/// The span the server watched the player *move*: the arrival clock of the last
/// streamed token minus the arrival clock of the first one. Measuring from the
/// session start (or the race gun) was not a pace at all - a page that simply sat
/// there, or a script that solved the board offline, looked slow and then posted
/// the whole solution in one instant. The gaps between the moves are the play.
pub fn watched_span_ms(log: &[MoveStamp]) -> u64 {
    match (log.first(), log.last()) {
        (Some(f), Some(l)) => (l.at_ms - f.at_ms).max(0) as u64,
        _ => 0,
    }
}

/// `n` moves spend `n - 1` gaps between them; a watched span is a human pace when
/// those gaps average at least `MIN_MS_PER_MOVE`. A one-move board has no gap to
/// judge, and cannot be a record anyway (a catalogue board is never one move).
pub fn paced_span_ok(moves: u32, span_ms: u64) -> bool {
    span_ms >= moves.saturating_sub(1) as u64 * MIN_MS_PER_MOVE
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/version", get(version_info))
        .route("/rules", get(rules))
        .route("/docs", get(docs_list))
        .route("/docs/{*name}", get(docs_get))
        .route("/manager", get(manager_status))
        .route("/manager/use", post(manager_use))
        .route("/manager/data-dir", post(manager_data_dir))
        .route("/manager/install", post(manager_install))
        .route("/universe", get(universe))
        .route("/catalog", get(catalog_handler))
        .route("/puzzles/{id}", get(puzzle_detail))
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/guest", post(guest))
        .route("/me", get(me_get).patch(me_patch))
        .route("/sessions", post(session_create))
        .route("/sessions/{id}/complete", post(session_complete))
        .route("/sessions/{id}/move", post(session_move))
        .route("/sessions/{id}/solve", post(session_solve))
        .route("/leaderboards", get(leaderboards))
        .route("/me/runs", get(my_runs))
        .route("/runs/{id}/replay", get(run_replay))
        .route("/daily", get(daily))
        .route("/events", get(events_list).post(event_create))
        .route("/events/{id}/join", post(event_join))
        .route("/season/claim", post(season_claim))
        .route("/market", get(market_list))
        .route("/market/publish", post(market_publish))
        .route("/market/{id}/acquire", post(market_acquire))
        .route("/market/{id}/rate", post(market_rate))
        .route("/market/{id}/equip", post(market_equip))
        .route("/community/posts", get(posts_list).post(post_create))
        .route("/community/posts/{id}/like", post(post_like))
        .route("/community/posts/{id}/comments", post(post_comment))
        .route("/crews", get(crews_list).post(crew_create))
        .route("/crews/{id}/join", post(crew_join))
        .route("/expeditions", get(expeditions_list).post(expedition_create))
        .route("/studio/blueprints", get(blueprints_list).post(blueprint_create))
        .route("/studio/blueprints/{id}", delete(blueprint_delete))
        .route("/notifications/read", post(notifications_read))
        .route("/rooms", get(rooms_list).post(room_create))
        .route("/rooms/{id}/join", post(room_join))
        .route("/rooms/{id}/leave", post(room_leave))
        .route("/rooms/{id}/ready", post(room_ready))
        .route("/rooms/{id}/start", post(room_start))
        .route("/rooms/{id}/progress", post(room_progress))
        .route("/rooms/{id}/finish", post(room_finish))
        .route("/rooms/quick", post(room_quick))
        .route("/rooms/join-code", post(room_join_code))
        .route("/rooms/{id}/rematch", post(room_rematch))
        .route("/rooms/{id}/chat", post(room_chat))
        .route("/feedback", get(feedback_list).post(feedback_create))
        .route("/feedback/inbox", get(feedback_inbox))
        .route("/feedback/seen", post(feedback_seen_all))
        .route("/feedback/bulk", post(feedback_bulk))
        .route("/feedback/{id}/webhook-retry", post(feedback_webhook_retry))
        .route("/feedback/{id}", patch(feedback_patch))
        .route("/feedback/{id}/vote", post(feedback_vote))
}

// ── helpers ─────────────────────────────────────────────────────────────

fn argon() -> Argon2<'static> {
    Argon2::new(Algorithm::Argon2id, Version::V0x13, Params::new(4096, 2, 1, None).expect("argon2 params"))
}

fn hash_password(pw: &str, salt_seed: u64) -> Result<String, ApiError> {
    let mut bytes = [0u8; 16];
    let mut rng = Rng::new(salt_seed);
    for chunk in bytes.chunks_mut(8) {
        let v = rng.next_u64().to_le_bytes();
        chunk.copy_from_slice(&v[..chunk.len()]);
    }
    let salt = SaltString::encode_b64(&bytes).map_err(|e| ApiError::bad(format!("gagal membuat salt: {}", e)))?;
    argon()
        .hash_password(pw.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| ApiError::bad(format!("gagal mengamankan kata sandi: {}", e)))
}

fn verify_password(pw: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .ok()
        .map(|h| argon().verify_password(pw.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

fn s_val(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn u_val(v: &Value, key: &str) -> Option<u64> {
    v.get(key).and_then(|x| x.as_u64())
}

fn str_list(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect())
        .unwrap_or_default()
}

fn new_token(st: &mut UniverseState, uid: &str) -> String {
    let a = st.next_id("tok");
    let b = seed_from(&["token", &a, uid, &now().to_string()]);
    format!("{}{:016x}", a, b)
}

fn trial_view(t: &Trial, defs: &[PuzzleDef]) -> Value {
    let mut v = serde_json::to_value(t).unwrap_or(Value::Null);
    if let Some(d) = defs.iter().find(|d| d.id == t.puzzle_id) {
        v["puzzle_name"] = json!(d.name);
        v["puzzle_name_en"] = json!(d.name_en);
        v["accent"] = json!(d.accent);
        v["difficulty"] = json!(d.difficulty);
        v["dim"] = json!(d.dim);
        v["family"] = json!(d.family);
        v["size_label"] = json!(d.size_label);
        v["virtual_only"] = json!(d.virtual_only);
        v["solver"] = json!(d.solver);
    }
    v
}

fn season_view(st: &UniverseState, u: Option<&User>) -> Value {
    let s = &st.season;
    let at = now();
    let mut v = serde_json::to_value(s).unwrap_or(Value::Null);
    v["days_left"] = json!(((s.ends_at - at).max(0) + 86_399) / 86_400);
    v["active"] = json!(s.starts_at <= at && at < s.ends_at);
    if let Some(u) = u {
        let tiers: Vec<Value> = s
            .tiers
            .iter()
            .map(|t| {
                let mut tv = serde_json::to_value(t).unwrap_or(Value::Null);
                tv["claimed"] = json!(u.season_claimed.contains(&t.tier));
                tv["unlocked"] = json!(u.season_xp >= t.xp_required);
                tv
            })
            .collect();
        v["tiers"] = json!(tiers);
        v["xp"] = json!(u.season_xp);
    }
    v
}

/// The shared run buffer every board, replay and Profile history reads from.
///
/// It is the one place a *record* actually lives: `leaderboard_rows`,
/// `event_leaderboard`, `run_replay` and `GET /api/me/runs` all read `st.runs`,
/// and `stats.best` keeps only the fastest time per puzzle, so the run row
/// itself is the artifact.
pub const MAX_RUNS: usize = 6000;

/// How many of a player's own attempts stay out of the rotation, matching what
/// `GET /api/me/runs` serves by default (the Profile history card).
pub const RUN_HISTORY_KEEP: usize = 20;

/// Keep the shared run buffer bounded without letting other players' newer
/// activity erase a record.
///
/// The buffer used to rotate first-in first-out: `st.runs.drain(0..excess)`
/// dropped the *oldest* runs whatever they were, which is exactly the run a
/// record lives in. Once the universe had produced `MAX_RUNS` completions, the
/// best time on a puzzle - the oldest row on the board and the one a replay and
/// the all-time leaderboard need - was deleted by somebody else's practice lap,
/// and the replay URL answered `404`. A run is evicted here in four tiers:
/// practice laps outside the player's own history first, then practice laps
/// inside it, then record runs outside it, and a record inside the history last;
/// within a tier the oldest goes first, and the buffer still never exceeds the
/// cap.
pub fn trim_runs(st: &mut UniverseState, cap: usize) {
    if st.runs.len() <= cap {
        return;
    }
    // The newest `RUN_HISTORY_KEEP` attempts of each player are the rows the
    // Profile history shows; they are the last thing to go.
    let mut by_user: HashMap<&str, Vec<(i64, &str)>> = HashMap::new();
    for r in &st.runs {
        by_user.entry(r.user_id.as_str()).or_default().push((r.created_at, r.id.as_str()));
    }
    let mut keep: HashSet<&str> = HashSet::new();
    for (_, list) in by_user.iter_mut() {
        list.sort_by(|a, b| b.cmp(a));
        list.truncate(RUN_HISTORY_KEEP);
        for (_, id) in list.iter() {
            keep.insert(id);
        }
    }
    let mut order: Vec<(u8, i64, usize)> = st
        .runs
        .iter()
        .enumerate()
        .map(|(i, r)| {
            let record = r.recorded && !r.assisted && r.paced;
            let kept = keep.contains(r.id.as_str());
            let tier = match (record, kept) {
                (false, false) => 0,
                (false, true) => 1,
                (true, false) => 2,
                _ => 3,
            };
            (tier, r.created_at, i)
        })
        .collect();
    order.sort();
    let excess = st.runs.len() - cap;
    let mut drop: Vec<usize> = order.into_iter().take(excess).map(|(_, _, i)| i).collect();
    drop.sort_unstable();
    for i in drop.into_iter().rev() {
        st.runs.remove(i);
    }
}

pub fn leaderboard_rows(st: &UniverseState, runs: Vec<&Run>, limit: usize) -> Vec<Value> {
    let defs = catalog_ref();
    let mut best: HashMap<String, &Run> = HashMap::new();
    for r in runs {
        if r.assisted || !r.recorded {
            continue;
        }
        match best.get(&r.user_id) {
            Some(cur) if (cur.time_ms, cur.moves) <= (r.time_ms, r.moves) => {}
            _ => {
                best.insert(r.user_id.clone(), r);
            }
        }
    }
    let mut list: Vec<&Run> = best.into_values().collect();
    list.sort_by_key(|r| (r.time_ms, r.moves, r.created_at));
    list.truncate(limit);
    list.into_iter()
        .enumerate()
        .map(|(i, r)| {
            let u = st.users.get(&r.user_id);
            let pname = defs.iter().find(|d| d.id == r.puzzle_id).map(|d| d.name.clone()).unwrap_or_else(|| r.puzzle_id.clone());
            json!({
                "rank": i + 1,
                "run_id": r.id,
                "user_id": r.user_id,
                "name": u.map(|u| u.display_name.clone()).unwrap_or_else(|| r.user_name.clone()),
                "title": u.map(|u| u.title.clone()).unwrap_or_default(),
                "title_key": u.map(|u| u.title_key.clone()).unwrap_or_default(),
                "simulated": u.map(|u| u.simulated).unwrap_or(r.simulated),
                "time_ms": r.time_ms,
                "moves": r.moves,
                "puzzle_id": r.puzzle_id,
                "puzzle_name": pname,
                "mode": r.mode,
                "stars": r.stars,
                "created_at": r.created_at,
                "created_iso": iso(r.created_at),
            })
        })
        .collect()
}

fn event_leaderboard(st: &UniverseState, ev: &Event) -> Vec<Value> {
    let mut per_user: HashMap<String, (HashSet<String>, u64)> = HashMap::new();
    for r in &st.runs {
        // The event board is a record board, so it takes exactly the runs the record
        // rule accepts: clean, server-drawn and paced (`recorded`).
        if r.mode == "event" && r.ref_id.as_deref() == Some(ev.id.as_str()) && r.recorded {
            if let Some(cid) = &r.challenge_id {
                let e = per_user.entry(r.user_id.clone()).or_default();
                if e.0.insert(cid.clone()) {
                    e.1 += r.time_ms;
                } else {
                    // keep best time per challenge: approximate by tracking min via a second pass below
                }
            }
        }
    }
    // Recompute exact total time using best run per challenge.
    let mut best_per: HashMap<(String, String), u64> = HashMap::new();
    for r in &st.runs {
        if r.mode == "event" && r.ref_id.as_deref() == Some(ev.id.as_str()) && r.recorded {
            if let Some(cid) = &r.challenge_id {
                let key = (r.user_id.clone(), cid.clone());
                let e = best_per.entry(key).or_insert(u64::MAX);
                if r.time_ms < *e {
                    *e = r.time_ms;
                }
            }
        }
    }
    let mut totals: HashMap<String, (usize, u64)> = HashMap::new();
    for ((uid, _cid), t) in &best_per {
        let e = totals.entry(uid.clone()).or_insert((0, 0));
        e.0 += 1;
        e.1 += *t;
    }
    let _ = per_user;
    let mut list: Vec<(String, usize, u64)> = totals.into_iter().map(|(u, (c, t))| (u, c, t)).collect();
    list.sort_by(|a, b| b.1.cmp(&a.1).then(a.2.cmp(&b.2)));
    list.truncate(10);
    list.into_iter()
        .enumerate()
        .map(|(i, (uid, completed, total))| {
            let u = st.users.get(&uid);
            json!({
                "rank": i + 1,
                "user_id": uid,
                "name": u.map(|u| u.display_name.clone()).unwrap_or_default(),
                "title": u.map(|u| u.title.clone()).unwrap_or_default(),
                "title_key": u.map(|u| u.title_key.clone()).unwrap_or_default(),
                "simulated": u.map(|u| u.simulated).unwrap_or(false),
                "completed": completed,
                "total_time_ms": total,
            })
        })
        .collect()
}

/// The weekly official board that just closed, with its champion, or `None` when
/// no weekly board has ended yet. The Observatory prints this as a one-line
/// piece of history: which board the week before was and who took it.
pub fn weekly_last_view(st: &UniverseState, at: i64) -> Option<Value> {
    let ev = st
        .events
        .iter()
        .filter(|e| e.kind == "weekly" && e.ends_at <= at)
        .max_by_key(|e| e.ends_at)?;
    let leader = event_leaderboard(st, ev).into_iter().next();
    Some(json!({
        "id": ev.id,
        "title": ev.title,
        "title_en": ev.title_en,
        "starts_at": ev.starts_at,
        "ends_at": ev.ends_at,
        "participants": ev.participants.len(),
        "leader": leader,
    }))
}

fn event_view(st: &UniverseState, ev: &Event, u: Option<&User>) -> Value {
    let at = now();
    let status = if at < ev.starts_at { "upcoming" } else if at >= ev.ends_at { "ended" } else { "active" };
    let defs = catalog_ref();
    let challenges: Vec<Value> = ev
        .challenges
        .iter()
        .map(|c| {
            let mut cv = serde_json::to_value(c).unwrap_or(Value::Null);
            if let Some(d) = defs.iter().find(|d| d.id == c.puzzle_id) {
                cv["puzzle_name"] = json!(d.name);
                cv["puzzle_name_en"] = json!(d.name_en);
                cv["accent"] = json!(d.accent);
                cv["difficulty"] = json!(d.difficulty);
                cv["dim"] = json!(d.dim);
                cv["size_label"] = json!(d.size_label);
            }
            cv["completed"] = json!(u.map(|u| u.event_progress.get(&ev.id).map(|p| p.completed.contains(&c.id)).unwrap_or(false)).unwrap_or(false));
            cv
        })
        .collect();
    let my = u.and_then(|u| u.event_progress.get(&ev.id));
    json!({
        "id": ev.id,
        "title": ev.title,
        "title_en": ev.title_en,
        "description": ev.description,
        "description_en": ev.description_en,
        "kind": ev.kind,
        "starts_at": ev.starts_at,
        "ends_at": ev.ends_at,
        "accent": ev.accent,
        "challenges": challenges,
        "reward_credits": ev.reward_credits,
        "reward_xp": ev.reward_xp,
        "official": ev.official,
        "created_by": ev.created_by,
        "participants": ev.participants.len(),
        "joined": u.map(|u| ev.participants.contains(&u.id) || u.event_progress.contains_key(&ev.id)).unwrap_or(false),
        "my_completed": my.map(|p| p.completed.clone()).unwrap_or_default(),
        "my_total_time_ms": my.map(|p| p.total_time_ms).unwrap_or(0),
        "bonus_claimed": my.map(|p| p.bonus_claimed).unwrap_or(false),
        "status": status,
        "leaderboard": event_leaderboard(st, ev),
    })
}

// ── public endpoints ────────────────────────────────────────────────────

pub async fn health() -> Json<Value> {
    Json(json!({"ok": true, "name": "RUBHYSANT", "version": env!("CARGO_PKG_VERSION"), "time": now(), "iso": iso(now())}))
}

/// Stable compatibility handshake for clients and the release manager.
pub async fn version_info(State(state): State<AppState>) -> Json<Value> {
    let (schema_version, data_dir) = state.read(|st| (st.schema_version, state.inner.data_dir.as_ref().map(|p| p.display().to_string())));
    Json(json!({
        "ok": true,
        "name": "RUBHYSANT",
        "version": env!("CARGO_PKG_VERSION"),
        "api_version": "1",
        "protocol": "rubhysant-http-v1+ws-v1",
        "min_client": "0.1.0",
        "schema_version": schema_version,
        "data_dir": data_dir,
        "features": ["rooms", "feedback", "docs", "manager", "events", "market", "studio", "rules"],
        "time": now(),
    }))
}

/// The play and reward rules the server actually enforces, published as numbers
/// so the app can show a player what is true instead of what the release notes
/// once said.
///
/// Every fairness rule this universe grew (a pace the server watched, a prize
/// once per puzzle per UTC day, a daily consolation budget, a race allowance) is
/// invisible from inside the game: the only place they were written down was
/// docs/PLAYING.md. A player who hits "Hadiah puzzle ini sudah diklaim hari ini"
/// has no way to read why. This endpoint reads the constants the completion
/// code branches on, so the in-app rules card cannot drift from the code.
pub async fn rules() -> Json<Value> {
    Json(json!({
        "min_ms_per_move": MIN_MS_PER_MOVE,
        "max_consolations_per_day": MAX_CONSOLATIONS_PER_DAY,
        "max_room_prizes_per_day": MAX_ROOM_PRIZES_PER_DAY,
        "max_community_prizes_per_day": MAX_COMMUNITY_PRIZES_PER_DAY,
        "max_boards_per_day": MAX_BOARDS_PER_DAY,
        "free_prizes_per_puzzle_per_day": 1,
        "daily_reset_utc_hour": 0,
        // The official weekly board is drawn at 00:00 UTC every Monday.
        "weekly_event_reset_day": "monday",
        "weekly_event_reset_utc_hour": 0,
        // The conditions a run has to meet to write a personal record, in the
        // order the completion code checks them.
        "record_requires": ["clean", "server_board", "catalogue_length", "watched_pace", "paced"],
        "server_time": now(),
    }))
}

/// Installed/active release state of the local manager home.
pub async fn manager_status(State(state): State<AppState>) -> Json<Value> {
    let current = crate::manager::read_current();
    let installed = crate::manager::installed_versions();
    let active = current.as_ref().map(|(t, _)| t.clone());
    let home = crate::manager::data_home();
    let custom = crate::manager::read_data_dir_in(&home).is_some();
    // The running server already opened its state at its own data directory, so
    // the configured one only takes effect on the next launch: say so instead of
    // pretending the move already happened.
    let running = state.inner.data_dir.as_ref().map(|p| p.display().to_string());
    Json(json!({
        "ok": true,
        "app_version": env!("CARGO_PKG_VERSION"),
        "home": home.display().to_string(),
        "data_dir": crate::manager::default_data_dir().display().to_string(),
        "data_dir_custom": custom || std::env::var("RUBHYSANT_DATA_DIR").map(|v| !v.trim().is_empty()).unwrap_or(false),
        "running_data_dir": running,
        "versions_dir": crate::manager::versions_root().display().to_string(),
        "installed": installed,
        "active": active,
        "active_dir": current.as_ref().map(|(_, d)| d.display().to_string()),
        "data_safe": true,
    }))
}

/// Point the stable user data directory somewhere else. Owner-only; the path is
/// validated and probed for writability before the choice is stored in
/// `<home>/data-dir.json`, which `serve`/`desktop` read on the next launch.
/// Nothing is moved or deleted: the old directory stays exactly as it was.
pub async fn manager_data_dir(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya owner mesin ini yang dapat memindahkan direktori data.").keyed("err.manager.owner_only_data_dir"));
    }
    let raw = s_val(&body, "path").ok_or_else(|| ApiError::bad("Path direktori data kosong.").keyed("err.manager.data_dir_required"))?;
    let home = crate::manager::data_home();
    let dir = crate::manager::validate_data_dir(&home, &raw).map_err(|e| {
        let err = ApiError::bad(e.message());
        match e.key() {
            Some(k) => err.keyed(k),
            None => err,
        }
    })?;
    crate::manager::write_data_dir(&dir).map_err(|e| {
        ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, crate::manager::DataDirError::NotSaved(e).message())
    })?;
    let running = state.inner.data_dir.as_ref().map(|p| p.display().to_string());
    let restart_required = running.as_deref() != Some(dir.display().to_string().as_str());
    Ok(Json(json!({
        "ok": true,
        "data_dir": dir.display().to_string(),
        "data_dir_custom": true,
        "running_data_dir": running,
        "restart_required": restart_required,
        "note": "Direktori data dipilih untuk peluncuran berikutnya; berkas pengguna lama tidak dipindahkan atau dihapus.",
    })))
}

/// Switch the active version pointer to an already installed release. Never
/// touches the user data directory; the new version is used on the next launch.
pub async fn manager_use(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya owner mesin ini yang dapat mengganti versi aktif.").keyed("err.manager.owner_only_use"));
    }
    let tag = s_val(&body, "tag").ok_or_else(|| ApiError::bad("Tag versi wajib diisi.").keyed("err.manager.tag_required"))?;
    if !crate::manager::valid_tag(&tag) {
        return Err(ApiError::bad("Tag versi tidak valid.").keyed("err.manager.tag_invalid"));
    }
    let dir = crate::manager::versions_root().join(&tag);
    if !dir.is_dir() {
        return Err(ApiError::not_found("Versi belum terpasang di mesin ini. Pasang lewat `rubhysant manager install <tag>`.").keyed("err.manager.not_installed"));
    }
    crate::manager::write_current(&tag, &dir).map_err(ApiError::bad)?;
    Ok(Json(json!({
        "ok": true,
        "active": tag,
        "active_dir": dir.display().to_string(),
        "data_dir": crate::manager::default_data_dir().display().to_string(),
        "note": "Versi aktif diganti untuk peluncuran berikutnya; data pengguna tidak disentuh.",
    })))
}


/// Download, verify (sha256) and install a release archive, then point the
/// active version at it. Owner-only and serialised through the blocking pool
/// because it runs curl + tar and copies the extracted app.
pub async fn manager_install(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya owner mesin ini yang dapat memasang versi baru.").keyed("err.manager.owner_only_install"));
    }
    let tag = s_val(&body, "tag").ok_or_else(|| ApiError::bad("Tag versi wajib diisi.").keyed("err.manager.tag_required"))?;
    if !crate::manager::valid_tag(&tag) {
        return Err(ApiError::bad("Tag versi tidak valid.").keyed("err.manager.tag_invalid"));
    }
    let t = tag.clone();
    let output = tokio::task::spawn_blocking(move || crate::manager::install(&t))
        .await
        .map_err(|e| ApiError::new(StatusCode::BAD_GATEWAY, format!("Instalasi terhenti: {e}")))?
        .map_err(|e| ApiError::new(StatusCode::BAD_GATEWAY, format!("Gagal memasang {tag}: {e}")))?;
    let dir = crate::manager::versions_root().join(&tag);
    Ok(Json(json!({
        "ok": true,
        "active": tag,
        "active_dir": dir.display().to_string(),
        "data_dir": crate::manager::default_data_dir().display().to_string(),
        "output": output,
        "note": "Versi terpasang dan dijadikan aktif untuk peluncuran berikutnya; data pengguna tidak disentuh.",
    })))
}

const README_DOC: &str = include_str!("../../../README.md");
const CHANGELOG_DOC: &str = include_str!("../../../CHANGELOG.md");

pub async fn docs_list() -> Json<Value> {
    let mut items = vec![
        json!({"name": "README.md", "title": "README"}),
        json!({"name": "CHANGELOG.md", "title": "CHANGELOG"}),
    ];
    let mut names: Vec<String> = crate::DOCS
        .files()
        .filter_map(|f| f.path().file_name().and_then(|n| n.to_str()).map(|n| n.to_string()))
        .filter(|n| n.ends_with(".md"))
        .collect();
    names.sort();
    for n in names {
        items.push(json!({"name": format!("docs/{n}"), "title": n.trim_end_matches(".md")}));
    }
    Json(json!({"docs": items}))
}

pub async fn docs_get(Path(name): Path<String>) -> Result<Json<Value>, ApiError> {
    let content: Option<&'static str> = if name == "README.md" {
        Some(README_DOC)
    } else if name == "CHANGELOG.md" {
        Some(CHANGELOG_DOC)
    } else if let Some(file) = name.strip_prefix("docs/") {
        if file.contains('/') || file.contains("..") {
            None
        } else {
            crate::DOCS.get_file(file).and_then(|f| f.contents_utf8())
        }
    } else {
        None
    };
    match content {
        Some(c) => Ok(Json(json!({"name": name, "content": c}))),
        None => Err(ApiError::not_found("Dokumen tidak ditemukan.").keyed("err.doc.not_found")),
    }
}

/// Make sure the UTC week `at` falls in has its official weekly board, without
/// paying for the write when it already does.
///
/// `AppState::write` marks the state dirty so the persist thread rewrites
/// `universe.json`, and the two reads below are polled by every open client -
/// a poll of a week that already has its board must not turn into a disk write
/// every six hundred milliseconds. The write lock is only taken when the week
/// is really missing, which is once per UTC week.
fn ensure_weekly_board(state: &AppState, at: i64) {
    let missing = state.read(|st| !st.events.iter().any(|e| e.id == crate::seed::weekly_event_id(at)));
    if missing {
        state.write(|st| crate::seed::ensure_weekly_event(st, at));
    }
}

pub async fn universe(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    let at = now();
    // The Observatory is the page that shows the weekly cadence (this week's
    // official board and, via `weekly_last`, the one that just closed), so the
    // rollover has to happen here too - not only on the Arena's events read -
    // or a server that sat through a UTC week boundary would publish neither
    // until someone happened to open the Events tab.
    ensure_weekly_board(&state, at);
    let date = today_utc(at);
    let daily_def = daily_puzzle(&date);
    let defs = catalog();
    let featured_pool = ["hyper-34", "hyper-24", "torus-3", "mosaic-klein-3", "hyper-25", "cube-3"];
    let featured_id = featured_pool[(seed_from(&["featured", &date]) % featured_pool.len() as u64) as usize];
    let featured_def = defs.iter().find(|d| d.id == featured_id).cloned().unwrap_or_else(|| defs[0].clone());
    let v = state.read(|st| {
        let (real, archivists) = online_counts(st, at);
        let explorers = st.users.values().filter(|u| !u.simulated).count();
        let solves = st.runs.len();
        let mut recent: Vec<&Run> = st.runs.iter().collect();
        recent.sort_by_key(|r| std::cmp::Reverse(r.created_at));
        let activity: Vec<Value> = recent
            .iter()
            .take(10)
            .map(|r| {
                let pname = defs.iter().find(|d| d.id == r.puzzle_id).map(|d| d.name.clone()).unwrap_or_else(|| r.puzzle_id.clone());
                json!({
                    // `key` + `vars` are the language-neutral form the client renders
                    // through activityText(); `text` is the Indonesian fallback.
                    "key": "act.solve",
                    "vars": {"name": r.user_name, "puzzle": pname, "time": format!("{:.1}", r.time_ms as f64 / 1000.0)},
                    "text": format!("{} menaklukkan {} dalam {:.1} detik", r.user_name, pname, r.time_ms as f64 / 1000.0),
                    "at": r.created_at,
                    "kind": r.mode,
                    "puzzle_id": r.puzzle_id,
                })
            })
            .collect();
        let mut online_list: Vec<Value> = st
            .online
            .iter()
            .filter(|(uid, &ts)| at - ts <= 180 && st.users.get(*uid).map(|u| !u.simulated).unwrap_or(false))
            .filter_map(|(uid, _)| st.users.get(uid))
            .map(|u| json!({"id": u.id, "name": u.display_name, "title": u.title, "title_key": u.title_key, "simulated": false}))
            .collect();
        for b in st.users.values().filter(|u| u.simulated).take(4) {
            online_list.push(json!({"id": b.id, "name": b.display_name, "title": b.title, "title_key": b.title_key, "simulated": true}));
        }
        let active_events: Vec<Value> = st
            .events
            .iter()
            .filter(|e| e.starts_at <= at && at < e.ends_at)
            .map(|e| {
                json!({
                    "id": e.id,
                    "title": e.title,
                    "title_en": e.title_en,
                    "accent": e.accent,
                    "starts_at": e.starts_at,
                    "ends_at": e.ends_at,
                    "kind": e.kind,
                    "official": e.official,
                    "challenges": e.challenges.len(),
                })
            })
            .collect();
        json!({
            "stats": {
                "explorers": explorers,
                "online": real + archivists,
                "online_real": real,
                "online_archivists": archivists,
                "solves": solves,
                "puzzles": defs.len(),
                "dimensions": 10,
                "assets": st.market.len(),
                "expeditions": st.expeditions.len(),
                "crews": st.crews.len(),
                "events": st.events.len(),
                "posts": st.posts.len(),
            },
            "season": season_view(st, me.as_ref()),
            "featured": enrich_puzzle(&featured_def),
            "daily": {
                "date": date,
                "puzzle_id": daily_def.id,
                "puzzle_name": daily_def.name,
                "puzzle_name_en": daily_def.name_en,
                "difficulty": daily_def.difficulty,
                "dim": daily_def.dim,
                "size_label": daily_def.size_label,
                "accent": daily_def.accent,
                "par_moves": daily_def.par_moves,
                "par_time_ms": daily_def.par_time_ms,
                "my_best": me.as_ref().and_then(|u| u.daily.get(&date)).cloned(),
                "streak": streak_view(me.as_ref(), at),
            },
            "activity": activity,
            "online_list": online_list,
            "events": active_events,
            // The weekly official board is a cadence: last week's board and its
            // winner stay on screen so the Observatory can show what was just
            // played instead of only what is live right now.
            "weekly_last": weekly_last_view(st, at),
            "server_time": at,
        })
    });
    Json(v)
}

fn build_catalog_json() -> String {
    let defs = catalog_ref();
    let puzzles: Vec<Value> = defs.iter().map(enrich_puzzle).collect();
    let ts: Vec<Value> = trials_ref().iter().map(|t| trial_view(t, defs)).collect();
    serde_json::to_string(&json!({
        "puzzles": puzzles,
        "acts": acts(),
        "trials": ts,
        "achievements": achievements_ref(),
    }))
    .unwrap_or_else(|_| "{}".into())
}

pub async fn catalog_handler(State(state): State<AppState>) -> Response {
    let json = state.inner.catalog_json.get_or_init(build_catalog_json);
    Response::builder()
        .status(StatusCode::OK)
        .header("content-type", "application/json")
        .header("cache-control", "no-cache")
        .body(Body::from(json.clone()))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

pub async fn puzzle_detail(State(state): State<AppState>, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let def = find_puzzle(&id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
    let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
    let gens: Vec<MoveDef> = basic_moves(&puzzle);
    let trial = trial_for_puzzle(&id).map(|t| trial_view(&t, &catalog()));
    let _ = state;
    Ok(Json(json!({
        "puzzle": enrich_puzzle(&def),
        "info": {
            "sticker_count": puzzle.sticker_count,
            "dim": puzzle.dim,
            "dims": puzzle.dims,
            "topology": match puzzle.topology { rubhysant_core::MosaicTopology::Plane => "plane", rubhysant_core::MosaicTopology::Torus => "torus", rubhysant_core::MosaicTopology::Klein => "klein" },
            "cubies": match &def.kind {
                rubhysant_core::PuzzleKind::Hypercube { dims } => dims.iter().map(|&d| d as usize).product::<usize>(),
                rubhysant_core::PuzzleKind::Torus { dim, size } => (*size as usize).pow(*dim as u32),
                rubhysant_core::PuzzleKind::Mosaic { size, .. } => *size as usize * *size as usize,
            },
        },
        "generators": gens,
        "palette": palette_for(&def),
        "trial": trial,
    })))
}

// ── auth ────────────────────────────────────────────────────────────────

fn starter_inventory() -> Vec<String> {
    vec!["skin-aurora".into(), "sky-deep-field".into(), "sound-prism-chimes".into()]
}

fn starter_equipped() -> Equipped {
    Equipped { skin: Some("skin-aurora".into()), skyline: Some("sky-deep-field".into()), soundscape: Some("sound-prism-chimes".into()) }
}

pub async fn register(State(state): State<AppState>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let username = s_val(&body, "username").unwrap_or_default().to_lowercase();
    let password = body.get("password").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let display_name = s_val(&body, "display_name").unwrap_or_else(|| username.clone());
    if !(3..=20).contains(&username.len()) || !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err(ApiError::bad("Username harus 3–20 karakter: huruf, angka, atau garis bawah.").keyed("err.auth.username_charset"));
    }
    if password.len() < 4 {
        return Err(ApiError::bad("Kata sandi minimal 4 karakter.").keyed("err.auth.password_min"));
    }
    if display_name.chars().count() > 24 {
        return Err(ApiError::bad("Nama tampilan maksimal 24 karakter.").keyed("err.profile.display_name_max"));
    }
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        if st.usernames.contains_key(&username) {
            return Err(ApiError::conflict("Username sudah dipakai penjelajah lain.").keyed("err.auth.username_taken"));
        }
        let id = st.next_id("u");
        let salt_seed = seed_from(&["salt", &id, &username, &at.to_string()]);
        let hash = hash_password(&password, salt_seed)?;
        let env_owner = std::env::var("RUBHYSANT_OWNER").map(|n| n.trim().to_lowercase() == username).unwrap_or(false);
        let is_owner = st.owner_id.is_none() || env_owner;
        if is_owner {
            st.owner_id = Some(id.clone());
            for other in st.users.values_mut() {
                other.is_owner = false;
            }
        }
        let mut u = User {
            id: id.clone(),
            username: username.clone(),
            display_name,
            is_guest: false,
            simulated: false,
            is_owner,
            password_hash: hash,
            salt: salt_seed.to_string(),
            bio: "Penjelajah baru di semesta RUBHYSANT.".into(),
            title: "Pengembara Baru".into(),
            xp: 0,
            season_xp: 0,
            credits: 150,
            created_at: at,
            last_seen: at,
            inventory: starter_inventory(),
            equipped: starter_equipped(),
            ..Default::default()
        };
        add_notification_keyed(&mut u, "welcome", "notif.welcome", json!({}), "Selamat datang di RUBHYSANT", "Kamu mendapat 150 Kredit Prisma dan tiga aset pembuka. Mulailah dari Observatorium atau Ladder.", at);
        let token = new_token(st, &id);
        st.usernames.insert(username.clone(), id.clone());
        st.tokens.insert(token.clone(), id.clone());
        st.users.insert(id.clone(), u.clone());
        Ok(json!({"token": token, "user": public_user(&u)}))
    })?;
    state.broadcast(json!({"type": "presence"}));
    Ok(Json(out))
}

pub async fn login(State(state): State<AppState>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let username = s_val(&body, "username").unwrap_or_default().to_lowercase();
    let password = body.get("password").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let uid = st.usernames.get(&username).cloned().ok_or_else(|| ApiError::new(StatusCode::UNAUTHORIZED, "Username atau kata sandi salah.").keyed("err.auth.bad_login"))?;
        let u = st.users.get(&uid).cloned().ok_or_else(|| ApiError::new(StatusCode::UNAUTHORIZED, "Username atau kata sandi salah.").keyed("err.auth.bad_login"))?;
        if u.simulated || u.password_hash.is_empty() || !verify_password(&password, &u.password_hash) {
            return Err(ApiError::new(StatusCode::UNAUTHORIZED, "Username atau kata sandi salah.").keyed("err.auth.bad_login"));
        }
        let token = new_token(st, &uid);
        st.tokens.insert(token.clone(), uid.clone());
        if let Some(uu) = st.users.get_mut(&uid) {
            uu.last_seen = at;
        }
        Ok(json!({"token": token, "user": public_user(&u)}))
    })?;
    Ok(Json(out))
}

pub async fn guest(State(state): State<AppState>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let id = st.next_id("u");
        let suffix = format!("{:04x}", seed_from(&["guest", &id, &at.to_string()]) & 0xffff);
        let username = format!("tamu_{}", suffix);
        let display_name = s_val(&body, "display_name").unwrap_or_else(|| format!("Tamu-{}", suffix.to_uppercase()));
        let display_name: String = display_name.chars().take(24).collect();
        let mut u = User {
            id: id.clone(),
            username: username.clone(),
            display_name,
            is_guest: true,
            simulated: false,
            title: "Tamu Semesta".into(),
            bio: "Menjelajah tanpa meninggalkan jejak.".into(),
            credits: 150,
            created_at: at,
            last_seen: at,
            inventory: starter_inventory(),
            equipped: starter_equipped(),
            ..Default::default()
        };
        add_notification_keyed(&mut u, "welcome", "notif.welcome.guest", json!({}), "Selamat datang, Tamu", "Kamu mendapat 150 Kredit Prisma dan tiga aset pembuka. Daftar akun untuk menyimpan progres selamanya.", at);
        let token = new_token(st, &id);
        st.usernames.insert(username, id.clone());
        st.tokens.insert(token.clone(), id.clone());
        st.users.insert(id.clone(), u.clone());
        Ok(json!({"token": token, "user": public_user(&u)}))
    })?;
    Ok(Json(out))
}

/// What today's reward rules still allow this player, in the numbers the
/// completion code branches on.
///
/// Every prize in the universe is bounded - a free board pays its prize once per
/// puzzle per UTC day, the daily board pays for the day's first clean clear, a
/// cleared trial pays no second time, practice laps pay at most
/// `MAX_CONSOLATIONS_PER_DAY` times and only `MAX_ROOM_PRIZES_PER_DAY` races pay
/// in full - and until now the only place a player could learn that was *after*
/// the run, from a chip on the result card. Publishing the state lets the Play
/// page say it before the first move instead of surprising the player at the end.
/// The values are read from the same fields `claim_consolation` and
/// `claim_room_prize` count, so the hint cannot drift from the rule.
pub fn prize_state(u: &User, at: i64) -> Value {
    let day = today_utc(at);
    let mut free_claimed: Vec<String> = u.free_prize_day.iter().filter(|(_, d)| d.as_str() == day.as_str()).map(|(p, _)| p.clone()).collect();
    free_claimed.sort();
    let consolations_used = if u.consolation_day == day { u.consolation_count } else { 0 };
    let room_prizes_used = if u.room_prize_day == day { u.room_prize_count } else { 0 };
    let community_prizes_used = if u.community_prize_day == day { u.community_prize_count } else { 0 };
    let boards_used = if u.boards_day == day { u.boards_count } else { 0 };
    json!({
        "date": day,
        "free_claimed_today": free_claimed,
        "daily_claimed": u.daily.contains_key(&day),
        "consolations_left": MAX_CONSOLATIONS_PER_DAY.saturating_sub(consolations_used),
        "room_races_left": MAX_ROOM_PRIZES_PER_DAY.saturating_sub(room_prizes_used),
        "community_prizes_left": MAX_COMMUNITY_PRIZES_PER_DAY.saturating_sub(community_prizes_used),
        "boards_left": MAX_BOARDS_PER_DAY.saturating_sub(boards_used),
        // The daily streak is what a daily ritual is played for, so the Play
        // page reads it from the same place it reads the prize rules.
        "streak": streak_view(Some(u), at),
        "min_ms_per_move": MIN_MS_PER_MOVE,
    })
}

/// The daily streak, as the client reads it: how many UTC days in a row the
/// player has cleared the daily board, the longest run they ever had, and
/// whether today is already done. Signed-out readers get zeroes.
pub fn streak_view(u: Option<&User>, at: i64) -> Value {
    let today = today_utc(at);
    match u {
        Some(u) => {
            let (current, best) = daily_streak(u, at);
            json!({"current": current, "best": best, "today_done": u.daily.contains_key(&today)})
        }
        None => json!({"current": 0, "best": 0, "today_done": false}),
    }
}

/// Whether the board a session just dealt can still pay its full prize, and if
/// not, why.
///
/// `prize_state` says what *today's* rules still allow; this says what *this*
/// board will pay, before the first move. Every condition is the one the
/// matching arm of `session_complete` branches on - the day's free prize for the
/// puzzle, the daily board, a cleared trial, a cleared event challenge, a
/// conquered expedition, the race allowance, and the client-drawn
/// `custom_board` mark - so a player who reopens an event challenge or their own
/// expedition is told it is a practice lap at the start instead of by a chip on
/// the result card after twenty moves.
///
/// `reason` names the rule, not a sentence: the client maps it to a localized
/// line, and an unknown reason still falls back to a generic practice chip.
pub fn session_prize_hint(u: &User, mode: &str, puzzle_id: &str, custom_board: bool, ref_id: Option<&str>, challenge_id: Option<&str>, at: i64) -> Value {
    let day = today_utc(at);
    let reason: Option<&str> = match mode {
        "free" => {
            if custom_board {
                Some("custom_board")
            } else if u.free_prize_day.get(puzzle_id).map(|d| d.as_str() == day.as_str()).unwrap_or(false) {
                Some("free_claimed")
            } else {
                None
            }
        }
        "daily" => {
            if u.daily.contains_key(&day) {
                Some("daily_claimed")
            } else {
                None
            }
        }
        "trial" => {
            if ref_id.map(|t| u.progress.contains_key(t)).unwrap_or(false) {
                Some("trial_cleared")
            } else {
                None
            }
        }
        "event" => {
            if custom_board {
                Some("own_event")
            } else if let (Some(eid), Some(cid)) = (ref_id, challenge_id) {
                if u.event_progress.get(eid).map(|p| p.completed.iter().any(|c| c == cid)).unwrap_or(false) {
                    Some("event_cleared")
                } else if community_allowance_spent(u, &day) {
                    // Anyone may publish an event, so the day's community prize
                    // allowance can be spent before this challenge is opened.
                    Some("community_allowance")
                } else {
                    None
                }
            } else {
                None
            }
        }
        "expedition" => {
            if custom_board {
                Some("own_expedition")
            } else if ref_id.map(|x| u.expeditions_cleared.iter().any(|c| c == x)).unwrap_or(false) {
                Some("expedition_cleared")
            } else if community_allowance_spent(u, &day) {
                Some("community_allowance")
            } else {
                None
            }
        }
        "room" => {
            let used = if u.room_prize_day == day { u.room_prize_count } else { 0 };
            if used >= MAX_ROOM_PRIZES_PER_DAY {
                Some("room_allowance")
            } else {
                None
            }
        }
        _ => None,
    };
    match reason {
        Some(r) => json!({"status": "practice", "reason": r}),
        None => json!({"status": "open", "reason": Value::Null}),
    }
}

pub async fn me_get(State(state): State<AppState>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let v = state.read(|st| {
        let fresh = st.users.get(&u.id).cloned().unwrap_or(u.clone());
        let owned: Vec<Value> = st
            .market
            .iter()
            .filter(|i| fresh.inventory.contains(&i.id))
            .map(|i| json!({"id": i.id, "kind": i.kind, "name": i.name, "payload": i.payload}))
            .collect();
        let inbox = if fresh.is_owner {
            let active: Vec<&Feedback> = st.feedback.iter().filter(|f| !f.archived).collect();
            let total = active.len();
            let unread = active.iter().filter(|f| !f.seen_by_owner).count();
            let fresh_new = active.iter().filter(|f| f.status == "new").count();
            let open = active.iter().filter(|f| !matches!(f.status.as_str(), "fixed" | "closed" | "declined")).count();
            Some(json!({"total": total, "unread": unread, "new": fresh_new, "open": open, "archived": st.feedback.len() - active.len()}))
        } else {
            None
        };
        json!({
            "user": public_user(&fresh),
            "is_owner": fresh.is_owner,
            "feedback_inbox": inbox,
            "season": season_view(st, Some(&fresh)),
            "owned_items": owned,
            "achievement_defs": achievements(),
            "prize_state": prize_state(&fresh, at),
            "server_time": now(),
        })
    });
    Ok(Json(v))
}

pub async fn me_patch(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let uu = st.users.get_mut(&u.id).ok_or_else(ApiError::unauthorized)?;
        if let Some(n) = s_val(&body, "display_name") {
            if n.chars().count() > 24 {
                return Err(ApiError::bad("Nama tampilan maksimal 24 karakter.").keyed("err.profile.display_name_max"));
            }
            uu.display_name = n;
        }
        if let Some(b) = body.get("bio").and_then(|v| v.as_str()) {
            uu.bio = b.chars().take(240).collect();
        }
        if let Some(t) = s_val(&body, "title") {
            uu.title = t.chars().take(40).collect();
        }
        Ok(json!({"user": public_user(uu)}))
    })?;
    Ok(Json(out))
}

// ── sessions ────────────────────────────────────────────────────────────

pub async fn session_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let mode = s_val(&body, "mode").unwrap_or_else(|| "free".into());
    let at = now();
    let at_ms = now_ms();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let defs = catalog();
        let mut puzzle_id = s_val(&body, "puzzle_id").unwrap_or_default();
        let seed: u64;
        let scramble_len: usize;
        let mut ref_id: Option<String> = None;
        let mut challenge_id: Option<String> = None;
        // A free session may override `seed` and `scramble_len`. That turns the
        // board into a practice board the player drew: it still pays rewards,
        // but it can never become a personal record or a leaderboard entry.
        let mut custom_board = false;
        let mut trial_id: Option<String> = None;
        let mut trial_obj: Option<Trial> = None;
        let mut event_obj: Option<Event> = None;
        let mut expedition_obj: Option<Expedition> = None;
        let mut room_obj: Option<Room> = None;
        match mode.as_str() {
            "trial" => {
                let tid = s_val(&body, "trial_id").or_else(|| trial_for_puzzle(&puzzle_id).map(|t| t.id)).ok_or_else(|| ApiError::bad("trial_id diperlukan").keyed("err.req.trial_id"))?;
                let t = find_trial(&tid).ok_or_else(|| ApiError::not_found("Ujian tidak ditemukan").keyed("err.trial.not_found"))?;
                let user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
                for req in &t.requires {
                    if !user.progress.contains_key(req) {
                        return Err(ApiError::forbidden("Ujian ini masih terkunci. Selesaikan ujian prasyaratnya lebih dulu.").keyed("err.trial.locked").with_extra(json!({"requires": t.requires})));
                    }
                }
                puzzle_id = t.puzzle_id.clone();
                seed = t.seed;
                let d = defs.iter().find(|d| d.id == puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
                scramble_len = d.scramble_len as usize;
                ref_id = Some(t.id.clone());
                trial_id = Some(t.id.clone());
                trial_obj = Some(t);
            }
            "daily" => {
                let date = today_utc(at);
                let d = daily_puzzle(&date);
                puzzle_id = d.id.clone();
                seed = seed_from(&["daily", &date]);
                scramble_len = d.scramble_len as usize;
                ref_id = Some(date);
            }
            "event" => {
                let eid = s_val(&body, "event_id").ok_or_else(|| ApiError::bad("event_id diperlukan").keyed("err.req.event_id"))?;
                let cid = s_val(&body, "challenge_id").ok_or_else(|| ApiError::bad("challenge_id diperlukan").keyed("err.req.challenge_id"))?;
                let ev = st.events.iter().find(|e| e.id == eid).cloned().ok_or_else(|| ApiError::not_found("Event tidak ditemukan").keyed("err.event.not_found"))?;
                if at < ev.starts_at || at >= ev.ends_at {
                    return Err(ApiError::forbidden("Event ini sedang tidak aktif.").keyed("err.event.inactive"));
                }
                let ch = ev.challenges.iter().find(|c| c.id == cid).cloned().ok_or_else(|| ApiError::not_found("Tantangan tidak ditemukan").keyed("err.challenge.not_found"))?;
                puzzle_id = ch.puzzle_id.clone();
                seed = ch.seed;
                let d = defs.iter().find(|d| d.id == puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
                scramble_len = d.scramble_len as usize;
                ref_id = Some(ev.id.clone());
                challenge_id = Some(ch.id.clone());
                // The account that published the event drew its challenge, so playing
                // your own event is playing a board you drew: no personal record and no
                // place on your own event board (same rule as your own expedition).
                custom_board = ev.created_by.as_deref() == Some(u.id.as_str());
                event_obj = Some(ev);
            }
            "expedition" => {
                let xid = s_val(&body, "expedition_id").ok_or_else(|| ApiError::bad("expedition_id diperlukan").keyed("err.req.expedition_id"))?;
                let ex = st.expeditions.iter_mut().find(|e| e.id == xid).ok_or_else(|| ApiError::not_found("Ekspedisi tidak ditemukan").keyed("err.expedition.not_found"))?;
                ex.plays += 1;
                puzzle_id = ex.puzzle_id.clone();
                seed = ex.seed;
                scramble_len = ex.scramble_len as usize;
                ref_id = Some(ex.id.clone());
                // An expedition board is drawn by its author (they pick the seed and
                // the scramble length), so playing your own expedition is playing a
                // board you drew: it can never become your personal record.
                custom_board = ex.author_id == u.id;
                expedition_obj = Some(ex.clone());
            }
            "room" => {
                let rid = s_val(&body, "room_id").ok_or_else(|| ApiError::bad("room_id diperlukan").keyed("err.req.room_id"))?;
                let room = st.rooms.get(&rid).cloned().ok_or_else(|| ApiError::not_found("Room tidak ditemukan").keyed("err.room.not_found"))?;
                puzzle_id = room.puzzle_id.clone();
                seed = room.seed;
                let d = defs.iter().find(|d| d.id == puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
                scramble_len = d.scramble_len as usize;
                ref_id = Some(room.id.clone());
                room_obj = Some(room);
            }
            _ => {
                let d = defs.iter().find(|d| d.id == puzzle_id).cloned().ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
                custom_board = body.get("seed").and_then(|v| v.as_u64()).is_some() || body.get("scramble_len").and_then(|v| v.as_u64()).is_some();
                seed = u_val(&body, "seed").unwrap_or_else(|| seed_from(&["free", &u.id, &d.id, &at.to_string(), &st.counter.to_string()]));
                scramble_len = u_val(&body, "scramble_len").map(|x| x as usize).unwrap_or(d.scramble_len as usize).clamp(1, 200);
            }
        }
        let def = defs.iter().find(|d| d.id == puzzle_id).cloned().ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
        let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
        let (scramble, scramble_views) = match &room_obj {
            Some(room) if !room.scramble.is_empty() => {
                let views: Vec<ScrambleMove> = room
                    .scramble
                    .iter()
                    .map(|tok| {
                        let moves = parse_token(&puzzle, tok).unwrap_or_default();
                        let label = moves.first().map(|m| label_for_move(&puzzle, m)).unwrap_or_else(|| tok.clone());
                        ScrambleMove { token: tok.clone(), label, moves }
                    })
                    .collect();
                (room.scramble.clone(), views)
            }
            _ => {
                let tokens = scramble_tokens(&puzzle, scramble_len, seed);
                let views = scramble_defs(&puzzle, scramble_len, seed);
                (tokens, views)
            }
        };
        let room_round = room_obj.as_ref().map(|r| r.round);
        let room_started_at = room_obj.as_ref().map(|r| r.started_at);
        let sid = st.next_id("ses");
        let sess = Session {
            id: sid.clone(),
            user_id: u.id.clone(),
            puzzle_id: puzzle_id.clone(),
            mode: mode.clone(),
            ref_id: ref_id.clone(),
            challenge_id: challenge_id.clone(),
            seed,
            scramble: scramble.clone(),
            started_at: at,
            started_at_ms: at_ms,
            created_at: at,
            completed: false,
            trial_id: trial_id.clone(),
            room_round,
            room_started_at,
            solver_used: false,
            custom_board,
            move_log: Vec::new(),
        };
        st.sessions.insert(sid.clone(), sess);
        // prune old completed sessions
        let cutoff = at - 86_400;
        st.sessions.retain(|_, s| !(s.completed && s.created_at < cutoff));
        let gens = basic_moves(&puzzle);
        let mut resp = json!({
            "session": {
                "id": sid,
                "puzzle_id": puzzle_id,
                "mode": mode,
                "seed": seed,
                "ref_id": ref_id,
                "challenge_id": challenge_id,
                "trial_id": trial_id,
                "started_at": at,
                "started_at_ms": at_ms,
                "custom_board": custom_board,
                "scramble": scramble_views,
                "room_round": room_round,
                "room_started_at": room_started_at,
            },
            "puzzle": enrich_puzzle(&def),
            "generators": gens,
            "palette": palette_for(&def),
        });
        if let Some(t) = trial_obj {
            resp["trial"] = trial_view(&t, &defs);
        }
        if let Some(ev) = event_obj {
            resp["event"] = event_view(st, &ev, Some(&u));
        }
        if let Some(ex) = expedition_obj {
            resp["expedition"] = serde_json::to_value(ex).unwrap_or(Value::Null);
        }
        if let Some(room) = room_obj {
            resp["room"] = serde_json::to_value(room).unwrap_or(Value::Null);
        }
        // What this board will pay, said before the first move.
        let hint_user = st.users.get(&u.id).cloned().unwrap_or_else(|| u.clone());
        resp["prize_hint"] = session_prize_hint(&hint_user, &mode, &puzzle_id, custom_board, ref_id.as_deref(), challenge_id.as_deref(), at);
        Ok(resp)
    })?;
    Ok(Json(out))
}

fn replay_state(puzzle: &Puzzle, scramble: &[String], moves: &[String]) -> Result<Vec<u32>, ApiError> {
    let mut state = puzzle.solved_state();
    for tok in scramble.iter().chain(moves.iter()) {
        let mvs = parse_token(puzzle, tok).map_err(|e| ApiError::bad(format!("Gerakan tidak valid '{}': {}", tok, e)))?;
        for mv in mvs {
            puzzle.apply_move(&mut state, &mv).map_err(ApiError::bad)?;
        }
    }
    Ok(state)
}

pub async fn session_solve(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let moves = str_list(&body, "moves");
    let sess = state.read(|st| {
        let s = st.sessions.get(&id).cloned().ok_or_else(|| ApiError::not_found("Sesi tidak ditemukan").keyed("err.session.not_found"))?;
        if s.user_id != u.id {
            return Err(ApiError::forbidden("Sesi ini milik penjelajah lain.").keyed("err.session.not_owner"));
        }
        Ok(s)
    })?;
    let def = find_puzzle(&sess.puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
    let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
    let state_arr = replay_state(&puzzle, &sess.scramble, &moves)?;
    let cache_key = format!("{}:{}", sess.puzzle_id, state_hash(&state_arr));
    let cached = state.inner.solutions.lock().unwrap_or_else(|e| e.into_inner()).get(&cache_key).cloned();
    let sol = match cached {
        Some(tokens) => tokens,
        None => {
            let tokens = solve_tokens(&puzzle, &state_arr).map_err(ApiError::unprocessable)?;
            let mut guard = state.inner.solutions.lock().unwrap_or_else(|e| e.into_inner());
            if guard.len() > 512 {
                guard.clear();
            }
            guard.insert(cache_key, tokens.clone());
            tokens
        }
    };
    let defs: Vec<Value> = sol
        .iter()
        .map(|tok| {
            let mvs = parse_token(&puzzle, tok).cloned_moves();
            let label = mvs.first().map(|m| label_for_move(&puzzle, m)).unwrap_or_else(|| tok.clone());
            json!({"token": tok, "label": label, "moves": mvs})
        })
        .collect();
    // Asking the solver is what makes a run assisted, so the server records it
    // here instead of trusting the `assisted` flag the client sends on complete.
    // A room session also marks the whole current round for that user, so neither
    // a fresh session nor leaving and rejoining the room can launder the help.
    // Asking the solver answers one board, so every open board of this player that
    // carries the same scramble is answered too. Without this, a player could open
    // a practice session on the same seed (`seed` + `scramble_len` are client
    // overrides), ask the solver there and stream the solution into the untouched
    // catalog session as if it had been played.
    state.write(|st| {
        let mut marked_rooms: Vec<String> = Vec::new();
        for s in st.sessions.values_mut() {
            if s.user_id == u.id && !s.completed && s.puzzle_id == sess.puzzle_id && s.scramble == sess.scramble {
                s.solver_used = true;
                if s.mode == "room" {
                    if let Some(rid) = s.ref_id.clone() {
                        if !marked_rooms.contains(&rid) {
                            marked_rooms.push(rid);
                        }
                    }
                }
            }
        }
        for rid in marked_rooms {
            if let Some(room) = st.rooms.get_mut(&rid) {
                if !room.round_solver.iter().any(|x| x == &u.id) {
                    room.round_solver.push(u.id.clone());
                }
            }
        }
    });
    Ok(Json(json!({"solution": defs, "solver": true, "count": defs.len(), "assisted": true})))
}

trait ClonedMoves {
    fn cloned_moves(&self) -> Vec<rubhysant_core::Move>;
}
impl ClonedMoves for Result<Vec<rubhysant_core::Move>, String> {
    fn cloned_moves(&self) -> Vec<rubhysant_core::Move> {
        self.clone().unwrap_or_default()
    }
}

/// What one finished race paid. A race can be finished two ways - a `room`
/// session completion and `POST /api/rooms/{id}/finish` - and both hand the same
/// proof (the race board's tokens, replayed on the server) for the same honest
/// work, so they have to go through the same payout. Before this the finish
/// endpoint marked the podium and paid nothing at all, which made the reward for
/// a clean race depend on which endpoint the client happened to call.
#[derive(Debug, Clone)]
pub struct RacePay {
    /// Clean and paced: the finish could earn a prize at all.
    pub counted: bool,
    /// The day's full race prize was still on the allowance and got paid.
    pub prize_paid: bool,
    /// The once-a-day practice consolation was paid instead.
    pub consolation_paid: bool,
    pub xp: u64,
    pub credits: u64,
    /// `notif.why.*` key naming why the race was only a practice lap.
    pub why: Option<&'static str>,
}

/// One race payout for both finish endpoints: a clean, paced race takes the
/// day's full prize while `MAX_ROOM_PRIZES_PER_DAY` lasts, and anything else is
/// a practice lap worth the once-a-day consolation and no credits.
pub fn pay_race(user: &mut User, at: i64, diff: u64, assisted: bool, paced: bool) -> RacePay {
    let full_xp = 20 + diff * 4;
    let full_credits = 10 + diff * 3;
    let day = today_utc(at);
    let counted = !assisted && paced;
    let prize_paid = counted && claim_room_prize(user, &day);
    if prize_paid {
        return RacePay { counted, prize_paid, consolation_paid: false, xp: full_xp, credits: full_credits, why: None };
    }
    let consolation_paid = claim_consolation(user, &day);
    let why = if assisted {
        "notif.why.solver"
    } else if !paced {
        "notif.why.pace"
    } else {
        "notif.why.quota"
    };
    RacePay { counted, prize_paid, consolation_paid, xp: if consolation_paid { full_xp / 10 } else { 0 }, credits: 0, why: Some(why) }
}

/// The level-up bonus is the same reward whichever screen a player levelled up
/// on, so the race finish and the session completion both pay it from here.
pub fn pay_level_up(user: &mut User, level_before: u32, notes: &mut Vec<Note>) -> (bool, u32) {
    let level_after = level_for(user.xp);
    if level_after <= level_before {
        return (false, level_after);
    }
    let bonus = level_after as u64 * 25;
    user.credits += bonus;
    // `vars.rank` is the rank *key*, not the Indonesian title: notifText()
    // translates a var that is itself a dictionary key, so the level-up
    // notification reads its title in the player's language too.
    notes.push(Note::new("level", "notif.level.up", json!({"level": level_after, "rank": rank_key_for(level_after), "bonus": bonus}), format!("Naik ke Level {}!", level_after), format!("Gelar: {}. Bonus {} Kredit Prisma.", rank_for(level_after), bonus)));
    (true, level_after)
}

/// Consolation payments are a small courtesy for a practice lap, not an income:
/// A full room-race prize is an income too, so it follows the free-board rule:
/// at most `MAX_ROOM_PRIZES_PER_DAY` full prizes per UTC day.
fn claim_room_prize(user: &mut User, day: &str) -> bool {
    if user.room_prize_day != day {
        user.room_prize_day = day.to_string();
        user.room_prize_count = 0;
    }
    if user.room_prize_count >= MAX_ROOM_PRIZES_PER_DAY {
        return false;
    }
    user.room_prize_count += 1;
    true
}

/// Full prizes for clearing *someone else's* community board (an event challenge
/// or an expedition) are a daily allowance like the race prize: `MAX_COMMUNITY_PRIZES_PER_DAY`
/// of them per UTC day. Without it the "first clear of another explorer's board"
/// rule has no ceiling at all, because anybody may publish a board.
fn claim_community_prize(user: &mut User, day: &str) -> bool {
    if user.community_prize_day != day {
        user.community_prize_day = day.to_string();
        user.community_prize_count = 0;
    }
    if user.community_prize_count >= MAX_COMMUNITY_PRIZES_PER_DAY {
        return false;
    }
    user.community_prize_count += 1;
    true
}

/// Whether today's community-board prize allowance is already spent. The prize
/// hint reads this before the first move, so a player learns it at the start.
fn community_allowance_spent(user: &User, day: &str) -> bool {
    user.community_prize_day == day && user.community_prize_count >= MAX_COMMUNITY_PRIZES_PER_DAY
}

/// Count one community board (an event or an expedition) published today.
/// Returns false when the day's `MAX_BOARDS_PER_DAY` is already spent.
fn claim_board_publish(user: &mut User, day: &str) -> bool {
    if user.boards_day != day {
        user.boards_day = day.to_string();
        user.boards_count = 0;
    }
    if user.boards_count >= MAX_BOARDS_PER_DAY {
        return false;
    }
    user.boards_count += 1;
    true
}

/// at most `MAX_CONSOLATIONS_PER_DAY` of them pay anything per UTC day.
fn claim_consolation(user: &mut User, day: &str) -> bool {
    if user.consolation_day != day {
        user.consolation_day = day.to_string();
        user.consolation_count = 0;
    }
    if user.consolation_count >= MAX_CONSOLATIONS_PER_DAY {
        return false;
    }
    user.consolation_count += 1;
    true
}

/// The browser streams the history it holds as it plays. The server keeps the
/// tokens and the moment each one landed, so the pace of a run can be judged by a
/// clock the player does not control. The client sends the whole history (not just
/// the new token), so an undo simply shortens the log: the stamps of the moves that
/// are still on the board are kept, and only the new ones are stamped now.
pub async fn session_move(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let moves = str_list(&body, "moves");
    if moves.len() > 4_000 {
        return Err(ApiError::bad("Terlalu banyak gerakan untuk satu papan.").keyed("err.moves.too_many"));
    }
    let at_ms = now_ms();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let (puzzle_id, completed) = {
            let s = st.sessions.get(&id).ok_or_else(|| ApiError::not_found("Sesi tidak ditemukan").keyed("err.session.not_found"))?;
            if s.user_id != u.id {
                return Err(ApiError::forbidden("Sesi ini milik penjelajah lain.").keyed("err.session.not_owner"));
            }
            (s.puzzle_id.clone(), s.completed)
        };
        if completed {
            return Err(ApiError::conflict("Sesi ini sudah diselesaikan.").keyed("err.session.finished"));
        }
        let def = find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
        let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
        // Only real moves for this board are worth watching.
        for tok in &moves {
            parse_token(&puzzle, tok).map_err(|e| ApiError::bad(format!("Gerakan tidak valid '{}': {}", tok, e)))?;
        }
        let s = st.sessions.get_mut(&id).ok_or_else(|| ApiError::not_found("Sesi tidak ditemukan").keyed("err.session.not_found"))?;
        let common = s.move_log.iter().zip(moves.iter()).take_while(|(a, b)| &a.token == *b).count();
        s.move_log.truncate(common);
        for tok in moves.iter().skip(common) {
            s.move_log.push(MoveStamp { token: tok.clone(), at_ms });
        }
        let first_ms = s.move_log.first().map(|m| m.at_ms).unwrap_or(at_ms);
        let last_ms = s.move_log.last().map(|m| m.at_ms).unwrap_or(at_ms);
        let witnessed_ms = watched_span_ms(&s.move_log);
        // The pace so far, judged by the same clock the completion judges: the
        // stream is the only reason a run can be a record, and until now a player
        // learned whether it held *after* the board closed, from the result card.
        // Reporting it with every accepted stream keeps that on screen while the
        // board is still open.
        let paced = paced_span_ok(s.move_log.len() as u32, witnessed_ms);
        Ok(json!({
            "accepted": true,
            "puzzle_id": puzzle_id,
            "logged": s.move_log.len(),
            "first_move_at_ms": first_ms,
            "last_move_at_ms": last_ms,
            "witnessed_ms": witnessed_ms,
            "paced": paced,
            "min_ms_per_move": MIN_MS_PER_MOVE,
        }))
    })?;
    Ok(Json(out))
}

pub async fn session_complete(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let moves = str_list(&body, "moves");
    let elapsed_ms = u_val(&body, "elapsed_ms").unwrap_or(0).clamp(1, 86_400_000);
    let claimed_assisted = body.get("assisted").and_then(|v| v.as_bool()).unwrap_or(false);
    let at = now();
    // Both halves of the clock come from one reading, so the clamp cannot mix a
    // stale `at` with a live millisecond read.
    let at_ms = now_ms();
    let sess = state.read(|st| {
        let s = st.sessions.get(&id).cloned().ok_or_else(|| ApiError::not_found("Sesi tidak ditemukan").keyed("err.session.not_found"))?;
        if s.user_id != u.id {
            return Err(ApiError::forbidden("Sesi ini milik penjelajah lain.").keyed("err.session.not_owner"));
        }
        if s.completed {
            return Err(ApiError::conflict("Sesi ini sudah diselesaikan.").keyed("err.session.finished"));
        }
        Ok(s)
    })?;
    // Report window: nobody may claim more time than the server has seen since the
    // session was created. Room mode clamps tighter, against the race start, inside
    // the match below, so it keeps its own value.
    // A session that asked the server solver is assisted whatever the client says.
    let mut assisted = claimed_assisted || sess.solver_used;
    let server_elapsed_ms = elapsed_since_ms(sess.started_at, sess.started_at_ms, at, at_ms);
    let elapsed_ms = if sess.mode == "room" { elapsed_ms } else { elapsed_ms.min(server_elapsed_ms.max(1)) };
    let def = find_puzzle(&sess.puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
    let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
    let state_arr = replay_state(&puzzle, &sess.scramble, &moves)?;
    if !is_solved(&state_arr) {
        let m = metrics(&state_arr);
        return Err(ApiError::unprocessable("Puzzle belum terpecahkan.").keyed("err.puzzle.not_solved").with_extra(json!({"solved": false, "in_place": m.in_place, "stickers": m.stickers})));
    }
    let move_count = moves.len() as u32;
    let diff = def.difficulty as u64;
    // A personal record needs a board the player did not draw: no solver help, no
    // client-picked seed, and at least the catalog scramble length (a user-built
    // expedition may also be shorter than the catalog board).
    let catalog_board = sess.scramble.len() >= def.scramble_len as usize;
    // Pacing: a solo board is drawn server-side, but the moves only arrive with the
    // finish, so the server never watches them land. The one thing it can check is
    // whether the reported span could have been played on the board at all. A run
    // that claims less than MIN_MS_PER_MOVE per move was solved off the board and
    // cannot become a record, exactly like an assisted one.
    //
    // Streaming (`POST /api/sessions/{id}/move`) is what closes that gap: the
    // server holds its own arrival clock for the tokens it watched land, so the
    // span it measures is one the player cannot write down at the end. A run that
    // streamed its moves keeps the honest clamp when the log matches what is being
    // submitted and the watched span covers the moves at MIN_MS_PER_MOVE; a log
    // that disagrees with the submission is not a paced run at all. A run that
    // streamed nothing keeps the claim-based check and its (bounded) prize, but it
    // can never become a record - the server has no idea when those moves landed.
    //
    // The watched span runs from the first stamped move to the last, not from the
    // session start: idle time is not play. A page left open - or a script that
    // solved the board offline - would otherwise look slow and then post the whole
    // solution in one instant with a perfectly calm clock.
    let logged_ms = watched_span_ms(&sess.move_log);
    let streamed = !sess.move_log.is_empty();
    let logged_matches = streamed && sess.move_log.len() == move_count as usize && sess.move_log.iter().zip(moves.iter()).all(|(m, t)| &m.token == t);
    let witnessed = logged_matches;
    // A record's time is the one number the player writes down at the end, and the
    // claim above is only capped by the wall clock - so a run that streamed its
    // moves at a human pace could still be finished with `elapsed_ms: 50` and take
    // the board record, the speed achievements and rank #1 with a time the server
    // watched it take longer than that. The span the server watched the moves land
    // is a floor the run cannot go under: a time shorter than the stream it is
    // made of is not a time the run took. An honest run claims the whole solve
    // (first move to the finish), which is always at least that span, so this
    // lowers nothing a player really did.
    let watched_floor_ms = if logged_matches { logged_ms } else { 0 };
    let elapsed_ms = elapsed_ms.max(watched_floor_ms);
    let mut paced = if streamed {
        logged_matches && paced_span_ok(move_count, logged_ms)
    } else {
        elapsed_ms >= move_count as u64 * MIN_MS_PER_MOVE
    };
    // A prize is an income, so it follows the rule a record already follows: only
    // a pace the server watched pays. A completion that arrives with no stream at
    // all is a solution solved off the board with a plausible claim stapled to it
    // - the server has no idea when those moves landed, so it cannot be the reason
    // a challenge completes, a trial earns its stars, or a board pays its prize.
    let watched = witnessed && paced;
    let mut room_broadcast: Option<Room> = None;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let sess = st.sessions.get(&id).cloned().ok_or_else(|| ApiError::not_found("Sesi tidak ditemukan").keyed("err.session.not_found"))?;
        if sess.completed {
            return Err(ApiError::conflict("Sesi ini sudah diselesaikan.").keyed("err.session.finished"));
        }
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        let level_before = level_for(user.xp);
        let mut xp: u64;
        let mut credits: u64 = 0;
        let mut stars: u8 = 0;
        let mut notes: Vec<Note> = Vec::new();
        let mut trial_progress_out: Option<Value> = None;
        let mut daily_progress_out: Option<Value> = None;
        let mut event_progress_out: Option<Value> = None;
        let mut expedition_progress_out: Option<Value> = None;
        let mut free_progress_out: Option<Value> = None;
        let mut free_budget_spent = false;
        let mut room_consolation_paid = false;
        // A daily session carries the UTC day its board was dealt on. A page left
        // open past midnight must not be able to write that older day's record.
        let mut stale_daily = false;
        // An event is a board that lives for its window only. A session opened while
        // it was live could still be finished after it closed.
        let mut stale_event = false;
        let mut room_progress_out: Option<Value> = None;
        match sess.mode.as_str() {
            "trial" => {
                let tid = sess.trial_id.clone().or_else(|| sess.ref_id.clone()).unwrap_or_default();
                let t = find_trial(&tid).ok_or_else(|| ApiError::not_found("Ujian tidak ditemukan").keyed("err.trial.not_found"))?;
                let first = !user.progress.contains_key(&t.id);
                let earned = if move_count <= t.par_moves && elapsed_ms <= t.par_time_ms as u64 {
                    3
                } else if move_count <= t.par_moves * 3 / 2 || elapsed_ms <= t.par_time_ms as u64 * 3 / 2 {
                    2
                } else {
                    1
                };
                let day = today_utc(at);
                if assisted || !watched {
                    // A solver-assisted (or unwatched) clear is not a trial clear:
                    // no stars, no best time/moves, the trial stays uncleared, and it pays
                    // only the once-a-day consolation instead of the first-clear prize.
                    let paid = claim_consolation(&mut user, &day);
                    xp = if paid { (t.reward_xp as u64) / 10 } else { 0 };
                    credits = 0;
                    stars = 0;
                    let cur = user.progress.get(&t.id);
                    trial_progress_out = Some(json!({
                        "trial_id": t.id,
                        "assisted": assisted,
                        "paced": paced,
                        "witnessed": witnessed,
                        "counted": false,
                        "consolation_paid": paid,
                        "stars": cur.map(|e| e.stars).unwrap_or(0),
                        "best_time_ms": cur.map(|e| e.best_time_ms).unwrap_or(u64::MAX),
                        "best_moves": cur.map(|e| e.best_moves).unwrap_or(u32::MAX),
                        "first_clear": false,
                    }));
                } else {
                    let mut consolation_paid = false;
                    if first {
                        xp = t.reward_xp as u64;
                        credits = t.reward_credits as u64;
                        notes.push(Note::new("trial", "notif.trial.done", json!({"title": t.title, "xp": xp, "credits": credits}), format!("Ujian selesai: {}", t.title), format!("Kamu mendapat {} XP dan {} Kredit Prisma.", xp, credits)));
                    } else {
                        consolation_paid = claim_consolation(&mut user, &day);
                        xp = if consolation_paid { (t.reward_xp as u64) / 10 } else { 0 };
                        credits = 0;
                    }
                    stars = earned;
                    let e = user.progress.entry(t.id.clone()).or_insert(TrialProgress { stars: 0, best_time_ms: u64::MAX, best_moves: u32::MAX, cleared_at: at });
                    if first {
                        e.cleared_at = at;
                    }
                    if stars > e.stars {
                        e.stars = stars;
                    }
                    if elapsed_ms < e.best_time_ms {
                        e.best_time_ms = elapsed_ms;
                    }
                    if move_count < e.best_moves {
                        e.best_moves = move_count;
                    }
                    trial_progress_out = Some(json!({"trial_id": t.id, "counted": true, "paced": true, "witnessed": true, "consolation_paid": consolation_paid, "stars": e.stars, "best_time_ms": e.best_time_ms, "best_moves": e.best_moves, "first_clear": first}));
                }
            }
            "daily" => {
                let today = today_utc(at);
                let date = sess.ref_id.clone().unwrap_or_else(|| today.clone());
                // A daily session is dealt a board for one UTC day (`ref_id`). One left
                // open past midnight was judging the run against *yesterday*: the
                // completion wrote `user.daily[yesterday]` and took a place on
                // yesterday's board with a time set today, and - because the
                // consolation budget is counted per day - stamping the session's old
                // date let a player alternate a stale session with a fresh one to
                // reset `consolation_count` on every second clear, past
                // `MAX_CONSOLATIONS_PER_DAY`. The day a prize and the budget belong to
                // is the day the run finished.
                stale_daily = date != today;
                let base_xp = 25 + diff * 4;
                let base_credits = 15 + diff * 3;
                // The daily board is the same scramble for everyone all UTC day, so
                // only the first clean, paced clear pays the day's prize; replaying it
                // to improve a personal best pays a tenth of the XP and no credits, and
                // an assisted or impossibly paced clear pays the same consolation
                // without touching the day's record.
                let counted = !assisted && watched && !stale_daily;
                let first_clear = counted && !user.daily.contains_key(&date);
                if counted {
                    let consolation_paid = !first_clear && claim_consolation(&mut user, &today);
                    xp = if first_clear { base_xp } else if consolation_paid { base_xp / 10 } else { 0 };
                    credits = if first_clear { base_credits } else { 0 };
                    let e = user.daily.entry(date.clone()).or_insert(DailyAttempt { best_time_ms: u64::MAX, best_moves: u32::MAX });
                    if elapsed_ms < e.best_time_ms {
                        e.best_time_ms = elapsed_ms;
                    }
                    if move_count < e.best_moves {
                        e.best_moves = move_count;
                    }
                    if first_clear {
                        notes.push(Note::new("daily", "notif.daily.done", json!({"xp": xp, "credits": credits}), "Tantangan Harian selesai", format!("Kamu mendapat {} XP dan {} Kredit Prisma.", xp, credits)));
                    } else {
                        notes.push(Note::new("daily", "notif.daily.repeat", json!({"time": fmt_time(elapsed_ms), "moves": move_count}), "Tantangan Harian diulang", format!("Waktu {} — {} langkah. Hadiah penuh hanya untuk penyelesaian bersih pertama hari ini.", fmt_time(elapsed_ms), move_count)));
                    }
                } else {
                    let why = if stale_daily {
                        "notif.why.oldDay"
                    } else if assisted {
                        "notif.why.solver"
                    } else if !paced {
                        "notif.why.pace"
                    } else {
                        "notif.why.unlogged"
                    };
                    xp = if claim_consolation(&mut user, &today) { base_xp / 10 } else { 0 };
                    credits = 0;
                    notes.push(Note::new("daily", "notif.daily.uncounted", json!({"why": why, "time": fmt_time(elapsed_ms), "moves": move_count}), format!("Tantangan Harian selesai ({})", why_id(why)), format!("Waktu {} — {} langkah. Tidak masuk rekor pribadi.", fmt_time(elapsed_ms), move_count)));
                }
                let cur = user.daily.get(&date);
                daily_progress_out = Some(json!({
                    "date": date,
                    "counted": counted,
                    "first_clear": first_clear,
                    "prize_paid": first_clear,
                    "assisted": assisted,
                    "paced": paced,
                    "witnessed": witnessed,
                    "stale_day": stale_daily,
                    "best_time_ms": cur.map(|e| e.best_time_ms).unwrap_or(u64::MAX),
                    "best_moves": cur.map(|e| e.best_moves).unwrap_or(u32::MAX),
                }));
            }
            "event" => {
                let eid = sess.ref_id.clone().unwrap_or_default();
                let cid = sess.challenge_id.clone().unwrap_or_default();
                let ev = st.events.iter().find(|e| e.id == eid).cloned().ok_or_else(|| ApiError::not_found("Event tidak ditemukan").keyed("err.event.not_found"))?;
                let ch = ev.challenges.iter().find(|c| c.id == cid).cloned().ok_or_else(|| ApiError::not_found("Tantangan tidak ditemukan").keyed("err.challenge.not_found"))?;
                // An event challenge is an event record, so it follows the same rule as
                // every other record: a solver-assisted or impossibly paced clear pays a
                // small consolation, but it must not complete the challenge, add to the
                // event clock (which the event board ranks on) or unlock the bonus.
                //
                // An event is also a community board: anyone may publish one, so the
                // account that published it must not be the one paid for clearing it.
                // Without this a fresh account published an event, played its own
                // challenge once and collected the challenge prize *and* the event
                // bonus (216 XP, 148 credits on a cube-2), then published another.
                let own_event = ev.created_by.as_deref() == Some(user.id.as_str());
                // The event window is part of the board. `session_create` refuses an
                // event that is not live, but a session opened a minute before the
                // close could be finished days later: the ended event's board still
                // paid its challenge prize *and* its bonus, counted the challenge,
                // added to the event clock and took rank #1 on a board that had
                // already closed (the official weekly board's champion with it).
                stale_event = at < ev.starts_at || at >= ev.ends_at;
                let clean = !assisted && watched && !own_event && !stale_event;
                let day = today_utc(at);
                // The challenge prize is a community-board prize, and anybody can
                // publish a community event: without a daily bound one account could
                // publish a hundred events and a second account could clear each of
                // them once for the full prize and the bonus (a live probe paid
                // 216 XP + 148 credits per event, forever). The day's first
                // MAX_COMMUNITY_PRIZES_PER_DAY community prizes pay in full; past
                // the allowance a clear is a practice lap, and the challenge stays
                // open so the next day can still pay it.
                let mut quota_blocked = false;
                if clean {
                    let first = !user.event_progress.get(&ev.id).map(|p| p.completed.contains(&ch.id)).unwrap_or(false);
                    if first && claim_community_prize(&mut user, &day) {
                        let ep = user.event_progress.entry(ev.id.clone()).or_insert(EventProgress { joined_at: at, ..Default::default() });
                        ep.completed.push(ch.id.clone());
                        ep.total_time_ms += elapsed_ms;
                        xp = ch.reward_xp;
                        credits = ch.reward_credits;
                        notes.push(Note::new("event", "notif.event.challenge", json!({"title": ch.title, "xp": xp, "credits": credits}), format!("Tantangan event selesai: {}", ch.title), format!("Kamu mendapat {} XP dan {} Kredit Prisma.", xp, credits)));
                    } else if first {
                        quota_blocked = true;
                        xp = if claim_consolation(&mut user, &day) { ch.reward_xp / 10 } else { 0 };
                        credits = 0;
                        notes.push(Note::new("event", "notif.event.uncounted", json!({"title": ch.title, "why": "notif.why.communityQuota", "moves": move_count, "time": fmt_time(elapsed_ms)}), format!("Tantangan event tidak dicatat: {} ({})", ch.title, why_id("notif.why.communityQuota")), format!("{} langkah dalam {} — jatah hadiah papan komunitas hari ini habis, tantangan tetap terbuka.", move_count, fmt_time(elapsed_ms))));
                    } else {
                        xp = if claim_consolation(&mut user, &day) { ch.reward_xp / 10 } else { 0 };
                    }
                    let all_done = ev.challenges.iter().all(|c| user.event_progress.get(&ev.id).map(|p| p.completed.contains(&c.id)).unwrap_or(false));
                    if all_done {
                        let ep = user.event_progress.entry(ev.id.clone()).or_insert(EventProgress { joined_at: at, ..Default::default() });
                        if !ep.bonus_claimed {
                            ep.bonus_claimed = true;
                            xp += ev.reward_xp;
                            credits += ev.reward_credits;
                            notes.push(Note::new("event", "notif.event.bonus", json!({"title": ev.title, "xp": ev.reward_xp, "credits": ev.reward_credits}), format!("Event tuntas: {}", ev.title), format!("Bonus {} XP dan {} Kredit Prisma telah ditambahkan.", ev.reward_xp, ev.reward_credits)));
                        }
                    }
                } else {
                    let why = if stale_event {
                        "notif.why.oldEvent"
                    } else if own_event {
                        "notif.why.ownEvent"
                    } else if assisted {
                        "notif.why.solver"
                    } else if !paced {
                        "notif.why.pace"
                    } else {
                        "notif.why.unlogged"
                    };
                    xp = if claim_consolation(&mut user, &day) { ch.reward_xp / 10 } else { 0 };
                    credits = 0;
                    notes.push(Note::new("event", "notif.event.uncounted", json!({"title": ch.title, "why": why, "moves": move_count, "time": fmt_time(elapsed_ms)}), format!("Tantangan event tidak dicatat: {} ({})", ch.title, why_id(why)), format!("{} langkah dalam {} — tantangan tetap terbuka.", move_count, fmt_time(elapsed_ms))));
                }
                let ep = user.event_progress.entry(ev.id.clone()).or_insert(EventProgress { joined_at: at, ..Default::default() });
                event_progress_out = Some(json!({
                    "event_id": ev.id,
                    "completed": ep.completed,
                    "total_time_ms": ep.total_time_ms,
                    "bonus_claimed": ep.bonus_claimed,
                    "own_event": own_event,
                    "witnessed": witnessed,
                    "stale_event": stale_event,
                    "counted": clean && !quota_blocked,
                }));
            }
            "expedition" => {
                let xid = sess.ref_id.clone().unwrap_or_default();
                let ex = st.expeditions.iter().find(|e| e.id == xid).cloned();
                let full = 15 + diff * 3;
                // An expedition is a community board: its author picked the seed and
                // the scramble length, so the same rule as every other record applies
                // here. Only the first clean, paced clear of *someone else's*
                // expedition pays the full reward and counts as a completion; a repeat
                // clear - or a run on a board you published yourself - is a practice
                // lap that pays a tenth and no credits. Without this a brand-new
                // account could publish a one-move board and farm it forever (39 XP
                // and 24 credits per click on a 7x7).
                let own = ex.as_ref().map(|e| e.author_id == user.id).unwrap_or(false);
                let first = ex.is_some() && !user.expeditions_cleared.iter().any(|x| x == &xid);
                // Publishing is open to anyone and nothing prunes a community board,
                // so the first-clear prize needs the same daily allowance the event
                // challenge now has: a hundred published boards must not be a
                // hundred full prizes for a second account.
                let counted = ex.is_some() && !own && first && !assisted && watched && claim_community_prize(&mut user, &today_utc(at));
                if counted {
                    xp = full;
                    credits = 8 + diff * 2;
                    let title = ex.as_ref().map(|e| e.title.clone()).unwrap_or_default();
                    user.expeditions_cleared.push(xid.clone());
                    if let Some(e) = st.expeditions.iter_mut().find(|e| e.id == xid) {
                        e.completions += 1;
                    }
                    notes.push(Note::new("expedition", "notif.expedition.done", json!({"title": title, "xp": xp, "credits": credits}), format!("Ekspedisi ditaklukkan: {}", title), format!("Kamu mendapat {} XP dan {} Kredit Prisma.", xp, credits)));
                } else {
                    let why = if own {
                        "notif.why.ownBoard"
                    } else if assisted {
                        "notif.why.solver"
                    } else if !paced {
                        "notif.why.pace"
                    } else if !witnessed {
                        "notif.why.unlogged"
                    } else if first {
                        // The clear was clean and paced - the day's community-board
                        // prize allowance is what stood in its way.
                        "notif.why.communityQuota"
                    } else {
                        "notif.why.cleared"
                    };
                    xp = if claim_consolation(&mut user, &today_utc(at)) { full / 10 } else { 0 };
                    credits = 0;
                    notes.push(Note::new("expedition", "notif.expedition.practice", json!({"why": why, "moves": move_count, "time": fmt_time(elapsed_ms)}), format!("Ekspedisi latihan ({})", why_id(why)), format!("{} langkah dalam {} — hadiah penuh hanya untuk penaklukan pertama ekspedisi penjelajah lain.", move_count, fmt_time(elapsed_ms))));
                }
                expedition_progress_out = Some(json!({
                    "expedition_id": xid,
                    "counted": counted,
                    "own_board": own,
                    "witnessed": witnessed,
                    "first_clear": counted,
                    "completions": st.expeditions.iter().find(|e| e.id == xid).map(|e| e.completions).unwrap_or(0),
                }));
            }
            "room" => {
                let rid = sess.ref_id.clone().unwrap_or_default();
                // Same witness rule as the finish endpoint: the pace of a race is
                // the span the server watched the race board's moves land in, not
                // the number the finish reports.
                let watched_ms = st.rooms.get(&rid).and_then(|r| room_witness_ms(st, r, &user.id, &moves));
                let room = st.rooms.get_mut(&rid).ok_or_else(|| ApiError::conflict("Room sudah tidak tersedia.").keyed("err.room.unavailable"))?;
                if room.status != "racing" {
                    return Err(ApiError::conflict("Balapan tidak sedang berlangsung.").keyed("err.race.not_running"));
                }
                if sess.seed != room.seed {
                    return Err(ApiError::conflict("Sesi room ini berasal dari ronde sebelumnya. Mulai ulang balapan.").keyed("err.session.old_round"));
                }
                if room.started_at == 0 || sess.room_round != Some(room.round) || sess.room_started_at != Some(room.started_at) {
                    return Err(ApiError::conflict("Sesi room ini dibuat sebelum balapan dimulai. Mulai ulang balapan.").keyed("err.session.before_start"));
                }
                let round_solver = room.round_solver.iter().any(|x| x == &user.id);
                let m = room.members.iter_mut().find(|m| m.user_id == user.id && !m.left).ok_or_else(|| ApiError::forbidden("Kamu bukan anggota room ini.").keyed("err.room.not_member"))?;
                if m.finished {
                    return Err(ApiError::conflict("Kamu sudah menyelesaikan balapan ini.").keyed("err.race.already_finished"));
                }
                let room_elapsed_ms = elapsed_since_ms(room.started_at, room.started_at_ms, at, at_ms);
                m.finished = true;
                m.time_ms = elapsed_ms.min(room_elapsed_ms.max(1));
                // The pace comes from the stream the server watched, measured from
                // the first move to the last: a race board is public to the room, so
                // a claim on its own can always be a solution solved offline and
                // posted after waiting out `moves * 80 ms`.
                m.witnessed = watched_ms.is_some();
                paced = matches!(watched_ms, Some(ms) if paced_span_ok(move_count, ms));
                m.paced = paced;
                m.moves = move_count;
                m.progress = 100;
                assisted = assisted || round_solver;
                m.assisted = assisted;
                refresh_room(room, at);
                room_broadcast = Some(room.clone());
                // A race is the social mode, but its prize is still an income, and
                // a room can be opened, started and rematched by one account alone:
                // without a bound a single player looped a one-member room for
                // 32 XP + 19 credits per lap, forever, and levelled up in seconds.
                // The race prize is now a daily allowance like the free-board prize:
                // the day's first MAX_ROOM_PRIZES_PER_DAY clean, paced races pay in
                // full and anything after that - a solver-assisted or impossibly
                // paced finish, or the race past the budget - is a practice lap that
                // pays only the once-a-day consolation.
                // The payout itself lives in `pay_race` so that both ways of
                // finishing a race - this completion and `POST
                // /api/rooms/{id}/finish` - pay the same prize for the same
                // proof under the same daily allowance.
                let pay = pay_race(&mut user, at, diff, assisted, paced);
                xp = pay.xp;
                credits = pay.credits;
                room_consolation_paid = pay.consolation_paid;
                if let Some(why) = pay.why {
                    notes.push(Note::new("room", "notif.room.practice", json!({"why": why}), format!("Balapan latihan ({})", why_id(why)), "Hadiah penuh untuk balapan bersih dan wajar, dibatasi per hari."));
                }
                room_progress_out = Some(json!({
                    "room_id": rid,
                    "counted": pay.counted,
                    "prize_paid": pay.prize_paid,
                    "races_today": user.room_prize_count,
                    "assisted": assisted,
                    "paced": paced,
                }));
            }
            _ => {
                // A free session may carry a `seed` and a `scramble_len` the player
                // picked themselves, which makes it a board they drew - pre-solvable
                // offline and printable. It already cannot become a record; it also
                // must not be a prize. Without this, a one-move 7x7 paid 50 XP and 21
                // credits per completion, forever, from the same inverted token.
                // A board you drew is a practice lap: a tenth of the XP, no credits,
                // the same rule your own expedition and your own event follow.
                let full_xp = 10 + diff * 5;
                let full_credits = 5 + diff * 2;
                let date = today_utc(at);
                // A free board is drawn server-side, but the moves only arrive with
                // the finish, so the server never watches them land. That let a
                // script create a free session, solve the (random) drawn board with
                // the bundled solver and complete it again and again - 20 XP and 9
                // credits per loop on a cube, forever. The prize is now one clean,
                // paced clear of a puzzle per UTC day; a replay the same day is a
                // practice lap that pays a tenth of the XP and no credits (it may
                // still improve `stats.best`).
                let counted = !assisted && watched && !sess.custom_board;
                let first_today = counted && user.free_prize_day.get(&sess.puzzle_id).map(|d| d.as_str() != date.as_str()).unwrap_or(true);
                if sess.custom_board {
                    let paid = claim_consolation(&mut user, &date);
                    free_budget_spent = !paid;
                    xp = if paid { full_xp / 10 } else { 0 };
                    notes.push(Note::new("practice", "notif.practice.own", json!({}), "Papan latihan sendiri", "Papan ini kamu susun sendiri. Hadiah penuh hanya untuk papan yang diacak server."));
                } else if first_today {
                    xp = full_xp;
                    credits = full_credits;
                    user.free_prize_day.insert(sess.puzzle_id.clone(), date.clone());
                } else {
                    let paid = claim_consolation(&mut user, &date);
                    free_budget_spent = !paid;
                    xp = if paid { full_xp / 10 } else { 0 };
                    let why = if assisted {
                        "notif.why.solver"
                    } else if !paced {
                        "notif.why.pace"
                    } else if !witnessed {
                        "notif.why.unlogged"
                    } else {
                        "notif.why.claimed"
                    };
                    notes.push(Note::new("practice", "notif.practice.lap", json!({"why": why}), format!("Putaran latihan ({})", why_id(why)), "Hadiah penuh satu kali sehari untuk tiap puzzle yang diacak server."));
                }
                free_progress_out = Some(json!({
                    "puzzle_id": sess.puzzle_id.clone(),
                    "date": date.clone(),
                    "counted": counted,
                    "first_clear": first_today,
                    "prize_paid": first_today,
                    "assisted": assisted,
                    "paced": paced,
                    "witnessed": witnessed,
                }));
            }
        }
        // The only finish that may write a personal record: clean, on a server-drawn
        // catalog board, at a pace a player could hold on the board, and watched -
        // the tokens have to have landed on the wire at that pace.
        let recorded = !assisted && !sess.custom_board && catalog_board && paced && witnessed && !stale_daily && !stale_event;
        if assisted {
            xp /= 4;
            credits /= 4;
        }
        // A free practice lap pays a tenth of the prize and no credits, which for a
        // 3x3 leaves a quarter of 2 XP after the solver cut: a token 1 XP keeps the
        // result card from reading "+0 XP" for a run that was finished fairly.
        if (xp == 0 && sess.mode == "free" && !free_budget_spent) || (xp == 0 && sess.mode == "room" && room_consolation_paid) {
            xp = 1;
        }
        user.xp += xp;
        user.season_xp += xp;
        user.credits += credits;
        user.stats.solves += 1;
        user.stats.total_moves += move_count as u64;
        user.stats.total_time_ms += elapsed_ms;
        // The record this run walked into. A player who beats their own time
        // finds out where they write times down - the result card - instead of
        // having to open their profile and diff two numbers. Read before the
        // write: `previous_ms` null means this is the first record on the board.
        let previous_best = user.stats.best.get(&sess.puzzle_id).copied().filter(|v| *v != u64::MAX);
        let mut best_now = previous_best;
        // `stats.best` is the personal record and the key that unlocks most
        // achievements, so only a clean run on a server-drawn catalog board
        // writes it.
        if recorded {
            let best = user.stats.best.entry(sess.puzzle_id.clone()).or_insert(u64::MAX);
            if elapsed_ms < *best {
                *best = elapsed_ms;
            }
            best_now = Some(*best);
        }
        // `improved` is the only thing the result card needs; the two times let
        // it say what the record was before, so a beaten record is not just a
        // number but a step forward.
        let improved = recorded && best_now.is_some_and(|b| previous_best.map_or(true, |p| b < p));
        // A clean run that did not beat the record is told how far off it was,
        // and the distance is stated by the same server that judged the run:
        // the card used to subtract its own stopwatch from the stored record,
        // two clocks that disagree exactly when the server clamped the claim.
        // `gap_ms` is null whenever the run was not eligible for the record or
        // did not come up short.
        let gap_ms = if improved || !recorded {
            None
        } else {
            best_now.map(|b| elapsed_ms.saturating_sub(b)).filter(|g| *g > 0)
        };
        let personal_best_out = json!({
            "puzzle_id": sess.puzzle_id.clone(),
            "improved": improved,
            "time_ms": best_now,
            "previous_ms": previous_best,
            "gap_ms": gap_ms,
        });
        let (level_up, level_after) = pay_level_up(&mut user, level_before, &mut notes);
        for n in &notes {
            add_notification_keyed(&mut user, &n.kind, &n.key, n.vars.clone(), &n.title, &n.body, at);
        }
        let run_id = st.next_id("run");
        let run = Run {
            id: run_id.clone(),
            user_id: user.id.clone(),
            user_name: user.display_name.clone(),
            puzzle_id: sess.puzzle_id.clone(),
            mode: sess.mode.clone(),
            ref_id: sess.ref_id.clone(),
            challenge_id: sess.challenge_id.clone(),
            time_ms: elapsed_ms,
            moves: move_count,
            assisted,
            recorded,
            paced,
            simulated: false,
            scramble: sess.scramble.clone(),
            solution: moves.clone(),
            created_at: at,
            stars,
        };
        st.runs.push(run.clone());
        trim_runs(st, MAX_RUNS);
        // Where the run landed on the board it is allowed to appear on. A player
        // who sets a record is making a competitive claim, and the one screen
        // that could answer it - the result card - said nothing about it, so the
        // standing had to be looked up on the Ladder by hand. The rank is read
        // from the same per-user best-run rule `GET /api/leaderboards` applies
        // (`leaderboard_rows`), after the write, so the card and the board can
        // never disagree. A run that may not record holds no place at all.
        let leaderboard_place = if recorded {
            let board: Vec<&Run> = st
                .runs
                .iter()
                .filter(|r| !r.assisted && r.recorded && r.puzzle_id == sess.puzzle_id)
                .collect();
            let rows = leaderboard_rows(st, board, usize::MAX);
            let total = rows.len();
            let rank = rows.iter().position(|r| r["user_id"] == json!(user.id)).map(|i| i + 1);
            json!({
                "scope": "alltime",
                "puzzle_id": sess.puzzle_id.clone(),
                "rank": rank,
                "total": total,
            })
        } else {
            Value::Null
        };
        let new_ach = evaluate_achievements(st, &mut user, at);
        st.users.insert(user.id.clone(), user.clone());
        if let Some(s) = st.sessions.get_mut(&id) {
            s.completed = true;
        }
        Ok(json!({
            "accepted": true,
            "run": run,
            "recorded": recorded,
            "paced": paced,
            "witnessed": witnessed,
            "custom_board": sess.custom_board,
            "rewards": {"xp": xp, "credits": credits, "level_up": level_up, "level": level_after, "rank": rank_for(level_after), "rank_key": rank_key_for(level_after)},
            "achievements": new_ach,
            "trial_progress": trial_progress_out,
            "daily_progress": daily_progress_out,
            "event_progress": event_progress_out,
            "expedition_progress": expedition_progress_out,
            "free_progress": free_progress_out,
            "room_progress": room_progress_out,
            "personal_best": personal_best_out,
            "leaderboard_place": leaderboard_place,
            "user": public_user(&user),
            "season": season_view(st, Some(&user)),
        }))
    })?;
    if let Some(room) = room_broadcast {
        state.broadcast(json!({"type": "room", "room": room}));
    }
    state.broadcast(json!({
        "type": "activity",
        "key": "act.finish",
        "vars": {"name": u.display_name, "puzzle": def.name, "time": format!("{:.1}", elapsed_ms as f64 / 1000.0)},
        "puzzle_id": def.id,
        "text": format!("{} menyelesaikan {} dalam {:.1} detik", u.display_name, def.name, elapsed_ms as f64 / 1000.0),
        "at": at,
    }));
    Ok(Json(out))
}

/// The Indonesian wording of a `notif.why.*` reason. The client renders the key
/// in the player's own language; this stays for the stored fallback text.
fn why_id(key: &str) -> &'static str {
    match key {
        "notif.why.solver" => "dibantu solver",
        "notif.why.pace" => "waktu tidak wajar",
        "notif.why.unlogged" => "langkah tidak terekam",
        "notif.why.ownBoard" => "papan buatanmu sendiri",
        "notif.why.ownEvent" => "event buatanmu sendiri",
        "notif.why.cleared" => "sudah pernah ditaklukkan",
        "notif.why.quota" => "jatah hadiah balapan hari ini habis",
        "notif.why.oldDay" => "papan dari hari lain",
        "notif.why.oldEvent" => "event sudah berakhir",
        "notif.why.claimed" => "hadiah hari ini sudah diklaim",
        _ => "",
    }
}

fn fmt_time(ms: u64) -> String {
    let s = ms as f64 / 1000.0;
    if s >= 60.0 {
        format!("{}m {:04.1}s", (s / 60.0) as u64, s % 60.0)
    } else {
        format!("{:.2}s", s)
    }
}

// ── leaderboards, replays, daily ────────────────────────────────────────

pub async fn leaderboards(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let scope = q.get("scope").cloned().unwrap_or_else(|| "alltime".into());
    let puzzle_id = q.get("puzzle_id").cloned();
    let ref_id = q.get("ref_id").cloned();
    let limit = q.get("limit").and_then(|s| s.parse::<usize>().ok()).unwrap_or(50).clamp(1, 100);
    let at = now();
    // The caller's own standing on the board they asked for. The result card
    // reports where a record landed (`leaderboard_place`) and the Arena board is
    // where a player goes to confirm it, but that board stops at `limit` rows: a
    // player outside the top 50 saw no row of their own and no answer to the
    // number the card had just printed. `me` is read from the same full list the
    // rows are cut from, so both screens quote one standing.
    let me_id = auth_opt(&state, &headers).map(|u| u.id);
    let v = state.read(|st| {
        if scope == "xp" {
            let mut users: Vec<&User> = st.users.values().filter(|u| !u.is_guest).collect();
            users.sort_by_key(|u| std::cmp::Reverse(u.xp));
            let me_xp = me_id
                .as_ref()
                .and_then(|id| users.iter().position(|u| &u.id == id))
                .map(|i| json!({"rank": i + 1, "total": users.len()}));
            users.truncate(limit);
            let rows: Vec<Value> = users
                .iter()
                .enumerate()
                .map(|(i, u)| {
                    json!({
                        "rank": i + 1,
                        "user_id": u.id,
                        "name": u.display_name,
                        "title": u.title,
                        "title_key": u.title_key,
                        "simulated": u.simulated,
                        "xp": u.xp,
                        "level": level_for(u.xp),
                        "rank_title": rank_for(level_for(u.xp)),
                        "rank_title_key": rank_key_for(level_for(u.xp)),
                        "solves": u.stats.solves,
                    })
                })
                .collect();
            return json!({"scope": scope, "rows": rows, "me": me_xp});
        }
        let runs: Vec<&Run> = st
            .runs
            .iter()
            .filter(|r| {
                if r.assisted || !r.recorded {
                    return false;
                }
                match scope.as_str() {
                    "daily" => {
                        let date = ref_id.clone().unwrap_or_else(|| today_utc(at));
                        r.mode == "daily" && r.ref_id.as_deref() == Some(date.as_str())
                    }
                    "weekly" => {
                        r.created_at >= at - 7 * 86_400
                            && puzzle_id.as_ref().map(|p| &r.puzzle_id == p).unwrap_or(true)
                    }
                    "trial" => r.mode == "trial" && ref_id.as_ref().map(|x| r.ref_id.as_deref() == Some(x.as_str())).unwrap_or(true),
                    "event" => r.mode == "event" && ref_id.as_ref().map(|x| r.ref_id.as_deref() == Some(x.as_str())).unwrap_or(true),
                    "expedition" => r.mode == "expedition" && ref_id.as_ref().map(|x| r.ref_id.as_deref() == Some(x.as_str())).unwrap_or(true),
                    _ => puzzle_id.as_ref().map(|p| &r.puzzle_id == p).unwrap_or(true),
                }
            })
            .collect();
        let all_rows = leaderboard_rows(st, runs, usize::MAX);
        let total = all_rows.len();
        let me = me_id.as_ref().and_then(|id| {
            all_rows
                .iter()
                .position(|r| r["user_id"] == json!(id))
                .map(|i| json!({"rank": i + 1, "total": total}))
        });
        let rows: Vec<Value> = all_rows.into_iter().take(limit).collect();
        json!({"scope": scope, "puzzle_id": puzzle_id, "ref_id": ref_id, "rows": rows, "total": total, "me": me})
    });
    Json(v)
}

/// The caller's own recent runs, newest first, with the flags the fairness rule
/// turns on.
///
/// The loop spent a dozen cycles teaching the server to judge a run by *when*
/// and *how* it was played - assisted, client-drawn, impossibly paced, or a
/// practice lap because the board or the day's prize was already spent - and
/// then threw all of it away after the result card. A player could review only
/// their best times (`stats.best`) and the public boards, which are records by
/// definition, so every honest practice lap and every non-recorded attempt
/// vanished the moment the board closed. Speedcubing timers and the better
/// daily-puzzle apps keep a session history for exactly this reason.
///
/// Each row carries the same `assisted` / `recorded` / `paced` marks the
/// completion stored, so the Profile can say *why* an attempt was practice
/// instead of letting the player guess from a chip they have already dismissed.
/// Only the caller's own runs are ever returned.
pub async fn my_runs(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let limit = q.get("limit").and_then(|s| s.parse::<usize>().ok()).unwrap_or(20).clamp(1, 50);
    let v = state.read(|st| {
        let mut runs: Vec<&Run> = st.runs.iter().filter(|r| r.user_id == u.id).collect();
        runs.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| b.id.cmp(&a.id)));
        let total = runs.len();
        let counted = runs.iter().filter(|r| r.recorded && !r.assisted && r.paced).count();
        let rows: Vec<Value> = runs
            .into_iter()
            .take(limit)
            .map(|r| {
                json!({
                    "id": r.id,
                    "puzzle_id": r.puzzle_id,
                    "mode": r.mode,
                    "ref_id": r.ref_id,
                    "challenge_id": r.challenge_id,
                    "time_ms": r.time_ms,
                    "moves": r.moves,
                    "created_at": r.created_at,
                    "assisted": r.assisted,
                    "recorded": r.recorded,
                    "paced": r.paced,
                    "practice": r.assisted || !r.recorded || !r.paced,
                })
            })
            .collect();
        json!({"runs": rows, "total": total, "counted": counted, "limit": limit})
    });
    Ok(Json(v))
}

pub async fn run_replay(State(state): State<AppState>, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let v = state.read(|st| -> Result<Value, ApiError> {
        let r = st.runs.iter().find(|r| r.id == id).cloned().ok_or_else(|| ApiError::not_found("Run tidak ditemukan").keyed("err.run.not_found"))?;
        let def = find_puzzle(&r.puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
        let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
        let scramble: Vec<Value> = r
            .scramble
            .iter()
            .map(|t| {
                let mvs = parse_token(&puzzle, t).cloned_moves();
                let label = mvs.first().map(|m| label_for_move(&puzzle, m)).unwrap_or_else(|| t.clone());
                json!({"token": t, "label": label, "moves": mvs})
            })
            .collect();
        let solution: Vec<Value> = r
            .solution
            .iter()
            .map(|t| {
                let mvs = parse_token(&puzzle, t).cloned_moves();
                let label = mvs.first().map(|m| label_for_move(&puzzle, m)).unwrap_or_else(|| t.clone());
                json!({"token": t, "label": label, "moves": mvs})
            })
            .collect();
        Ok(json!({
            "run": r,
            "puzzle": enrich_puzzle(&def),
            "scramble": scramble,
            "solution": solution,
            "palette": palette_for(&def),
        }))
    })?;
    Ok(Json(v))
}

pub async fn daily(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    let at = now();
    let date = today_utc(at);
    let def = daily_puzzle(&date);
    let puzzle = Puzzle::new(def.kind.clone()).expect("daily puzzle");
    let seed = seed_from(&["daily", &date]);
    let scramble = scramble_defs(&puzzle, def.scramble_len as usize, seed);
    let v = state.read(|st| {
        let runs: Vec<&Run> = st.runs.iter().filter(|r| r.mode == "daily" && r.ref_id.as_deref() == Some(date.as_str())).collect();
        let rows = leaderboard_rows(st, runs, 50);
        json!({
            "date": date,
            "puzzle_id": def.id,
            "puzzle": enrich_puzzle(&def),
            "seed": seed,
            "scramble": scramble,
            "par_moves": def.par_moves,
            "par_time_ms": def.par_time_ms,
            "leaderboard": rows,
            "my_best": me.as_ref().and_then(|u| u.daily.get(&date)).cloned(),
            "streak": streak_view(me.as_ref(), at),
            "ends_at": (at / 86_400 + 1) * 86_400,
        })
    });
    Json(v)
}

// ── events & season ─────────────────────────────────────────────────────

pub async fn events_list(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    // A server left running for weeks still publishes its official weekly
    // board on the first read of the new UTC week.
    let at = now();
    ensure_weekly_board(&state, at);
    let v = state.read(|st| {
        let mut evs: Vec<&Event> = st.events.iter().collect();
        evs.sort_by_key(|e| {
            let at = now();
            let rank = if at < e.starts_at { 1 } else if at >= e.ends_at { 2 } else { 0 };
            (rank, e.ends_at)
        });
        let events: Vec<Value> = evs.into_iter().map(|e| event_view(st, e, me.as_ref())).collect();
        json!({"events": events, "season": season_view(st, me.as_ref()), "server_time": now()})
    });
    Json(v)
}

pub async fn event_join(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let ev = st.events.iter_mut().find(|e| e.id == id).ok_or_else(|| ApiError::not_found("Event tidak ditemukan").keyed("err.event.not_found"))?;
        if at >= ev.ends_at {
            return Err(ApiError::forbidden("Event ini sudah berakhir.").keyed("err.event.ended"));
        }
        if !ev.participants.contains(&u.id) {
            ev.participants.push(u.id.clone());
        }
        let ev_clone = ev.clone();
        if let Some(user) = st.users.get_mut(&u.id) {
            let ep = user.event_progress.entry(id.clone()).or_insert(EventProgress { joined_at: at, ..Default::default() });
            if ep.joined_at == 0 {
                ep.joined_at = at;
            }
        }
        Ok(json!({"event": event_view(st, &ev_clone, Some(&u))}))
    })?;
    Ok(Json(out))
}

pub async fn event_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let title = s_val(&body, "title").ok_or_else(|| ApiError::bad("Judul event diperlukan.").keyed("err.event.title_required"))?;
    let description = s_val(&body, "description").unwrap_or_else(|| "Event komunitas RUBHYSANT.".into());
    let puzzle_id = s_val(&body, "puzzle_id").ok_or_else(|| ApiError::bad("Puzzle diperlukan.").keyed("err.puzzle.required"))?;
    if !(3..=60).contains(&title.chars().count()) {
        return Err(ApiError::bad("Judul event harus 3–60 karakter.").keyed("err.event.title_len"));
    }
    if description.chars().count() > 400 {
        return Err(ApiError::bad("Deskripsi event maksimal 400 karakter.").keyed("err.event.desc_max"));
    }
    let def = find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
    let hours = u_val(&body, "duration_hours").unwrap_or(72).clamp(1, 168);
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        // Publishing is public and nothing prunes a community board, so one account
        // could fill the Arena's events list - and hand a second account an endless
        // supply of "first" clears. `MAX_BOARDS_PER_DAY` bounds it.
        let used = st.users.get(&u.id).map(|x| if x.boards_day == today_utc(at) { x.boards_count } else { 0 }).unwrap_or(0);
        if used >= MAX_BOARDS_PER_DAY {
            return Err(ApiError::conflict("Jatah papan komunitas hari ini sudah habis. Coba lagi besok.").keyed("err.board.daily_max"));
        }
        let eid = st.next_id("evt");
        let cid = st.next_id("ch");
        let seed = seed_from(&["community-event", &eid, &puzzle_id, &at.to_string()]);
        let ev = Event {
            id: eid.clone(),
            title: title.clone(),
            title_en: title.clone(),
            description: description.clone(),
            description_en: description.clone(),
            kind: "community".into(),
            starts_at: at,
            ends_at: at + hours as i64 * 3_600,
            accent: def.accent.clone(),
            challenges: vec![EventChallenge {
                id: cid,
                title: s_val(&body, "challenge_title").unwrap_or_else(|| format!("Tantangan {}", def.name)),
                title_en: format!("{} Challenge", def.name_en),
                puzzle_id: puzzle_id.clone(),
                seed,
                par_moves: def.par_moves,
                par_time_ms: def.par_time_ms as u64,
                reward_credits: 40 + def.difficulty as u64 * 6,
                reward_xp: 60 + def.difficulty as u64 * 8,
            }],
            reward_credits: 80 + def.difficulty as u64 * 8,
            reward_xp: 120 + def.difficulty as u64 * 10,
            official: false,
            created_by: Some(u.id.clone()),
            participants: vec![u.id.clone()],
        };
        st.events.push(ev.clone());
        if let Some(user) = st.users.get_mut(&u.id) {
            claim_board_publish(user, &today_utc(at));
            add_notification_keyed(user, "event", "notif.event.published", json!({"title": title, "hours": hours}), "Event komunitas diterbitkan", format!("'{}' kini aktif di Arena selama {} jam.", title, hours), at);
        }
        Ok(json!({"event": event_view(st, &ev, Some(&u))}))
    })?;
    state.broadcast(json!({
        "type": "activity",
        "key": "act.event",
        "vars": {"name": u.display_name, "title": title},
        "text": format!("{} membuka event komunitas \"{}\"", u.display_name, title),
        "at": at,
    }));
    Ok(Json(out))
}

pub async fn season_claim(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let tier_no = u_val(&body, "tier").ok_or_else(|| ApiError::bad("Nomor tier diperlukan.").keyed("err.season.tier_required"))? as u32;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let tier = st.season.tiers.iter().find(|t| t.tier == tier_no).cloned().ok_or_else(|| ApiError::not_found("Tier tidak ditemukan").keyed("err.season.tier_not_found"))?;
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        if user.season_claimed.contains(&tier_no) {
            return Err(ApiError::conflict("Hadiah tier ini sudah diklaim.").keyed("err.season.tier_claimed"));
        }
        if user.season_xp < tier.xp_required {
            return Err(ApiError::forbidden("XP musim belum cukup untuk mengklaim tier ini.").keyed("err.season.xp_short"));
        }
        user.season_claimed.push(tier_no);
        user.credits += tier.credits;
        match tier.reward_kind.as_str() {
            "skin" => {
                if !user.inventory.contains(&tier.reward_value) {
                    user.inventory.push(tier.reward_value.clone());
                }
            }
            "title" => {
                user.title = tier.reward_value.clone();
            }
            _ => {}
        }
        add_notification_keyed(&mut user, "season", "notif.season.claimed", json!({"tier": tier_no, "reward": tier.reward_label}), format!("Hadiah Musim Tier {} diklaim", tier_no), &tier.reward_label, at);
        st.users.insert(user.id.clone(), user.clone());
        Ok(json!({"user": public_user(&user), "tier": tier, "season": season_view(st, Some(&user))}))
    })?;
    Ok(Json(out))
}

// ── marketplace ─────────────────────────────────────────────────────────

pub async fn market_list(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    let category = q.get("category").cloned().unwrap_or_default();
    let search = q.get("q").cloned().unwrap_or_default().to_lowercase();
    let sort = q.get("sort").cloned().unwrap_or_else(|| "popular".into());
    let v = state.read(|st| {
        let mut items: Vec<&MarketItem> = st
            .market
            .iter()
            .filter(|i| category.is_empty() || category == "all" || i.kind == category)
            .filter(|i| {
                search.is_empty()
                    || i.name.to_lowercase().contains(&search)
                    || i.description.to_lowercase().contains(&search)
                    || i.tags.iter().any(|t| t.to_lowercase().contains(&search))
            })
            .collect();
        match sort.as_str() {
            "new" => items.sort_by_key(|i| std::cmp::Reverse(i.created_at)),
            "price" => items.sort_by_key(|i| i.price),
            "rating" => items.sort_by(|a, b| {
                let ra = if a.rating_count > 0 { a.rating_sum as f64 / a.rating_count as f64 } else { 0.0 };
                let rb = if b.rating_count > 0 { b.rating_sum as f64 / b.rating_count as f64 } else { 0.0 };
                rb.partial_cmp(&ra).unwrap_or(std::cmp::Ordering::Equal)
            }),
            _ => items.sort_by_key(|i| std::cmp::Reverse(i.downloads)),
        }
        let rows: Vec<Value> = items
            .into_iter()
            .map(|i| {
                let mut v = serde_json::to_value(i).unwrap_or(Value::Null);
                v["rating"] = json!(if i.rating_count > 0 { (i.rating_sum as f64 / i.rating_count as f64 * 10.0).round() / 10.0 } else { 0.0 });
                v["owned"] = json!(me.as_ref().map(|u| u.inventory.contains(&i.id)).unwrap_or(false));
                v["my_rating"] = json!(me.as_ref().and_then(|u| i.ratings.get(&u.id)).copied());
                v["equipped"] = json!(me.as_ref().map(|u| {
                    u.equipped.skin.as_deref() == Some(i.id.as_str())
                        || u.equipped.skyline.as_deref() == Some(i.id.as_str())
                        || u.equipped.soundscape.as_deref() == Some(i.id.as_str())
                }).unwrap_or(false));
                v
            })
            .collect();
        json!({"items": rows, "categories": ["all", "skin", "skyline", "soundscape", "pack", "template"]})
    });
    Json(v)
}

pub async fn market_acquire(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let item = st.market.iter().find(|i| i.id == id).cloned().ok_or_else(|| ApiError::not_found("Item tidak ditemukan").keyed("err.item.not_found"))?;
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        if user.inventory.contains(&item.id) {
            return Ok(json!({"user": public_user(&user), "item": item, "already_owned": true}));
        }
        if item.price > user.credits {
            return Err(ApiError::payment("Kredit Prisma tidak cukup.").keyed("err.bazaar.credits").with_extra(json!({"price": item.price, "credits": user.credits})));
        }
        user.credits -= item.price;
        user.inventory.push(item.id.clone());
        if let Some(it) = st.market.iter_mut().find(|i| i.id == item.id) {
            it.downloads += 1;
        }
        add_notification_keyed(&mut user, "market", "notif.market.item", json!({"item": item.name, "price": item.price}), format!("Item diperoleh: {}", item.name), format!("{} Kredit Prisma digunakan.", item.price), at);
        let new_ach = evaluate_achievements(st, &mut user, at);
        st.users.insert(user.id.clone(), user.clone());
        Ok(json!({"user": public_user(&user), "item": item, "achievements": new_ach}))
    })?;
    Ok(Json(out))
}

pub async fn market_rate(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let stars = u_val(&body, "stars").unwrap_or(0).clamp(1, 5) as u8;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let item = st.market.iter_mut().find(|i| i.id == id).ok_or_else(|| ApiError::not_found("Item tidak ditemukan").keyed("err.item.not_found"))?;
        if let Some(prev) = item.ratings.get(&u.id).copied() {
            item.rating_sum = item.rating_sum.saturating_sub(prev as u64);
        } else {
            item.rating_count += 1;
        }
        item.rating_sum += stars as u64;
        item.ratings.insert(u.id.clone(), stars);
        let mut v = serde_json::to_value(&*item).unwrap_or(Value::Null);
        v["rating"] = json!((item.rating_sum as f64 / item.rating_count.max(1) as f64 * 10.0).round() / 10.0);
        Ok(json!({"item": v}))
    })?;
    Ok(Json(out))
}

pub async fn market_publish(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let kind = s_val(&body, "kind").unwrap_or_default();
    if !["skin", "skyline", "soundscape", "pack", "template"].contains(&kind.as_str()) {
        return Err(ApiError::bad("Jenis item tidak valid.").keyed("err.item.kind_invalid"));
    }
    let name = s_val(&body, "name").ok_or_else(|| ApiError::bad("Nama item diperlukan.").keyed("err.item.name_required"))?;
    if !(3..=40).contains(&name.chars().count()) {
        return Err(ApiError::bad("Nama item harus 3–40 karakter.").keyed("err.item.name_len"));
    }
    let description = s_val(&body, "description").unwrap_or_else(|| "Karya penjelajah RUBHYSANT.".into());
    if description.chars().count() > 300 {
        return Err(ApiError::bad("Deskripsi maksimal 300 karakter.").keyed("err.desc.max300"));
    }
    let price = u_val(&body, "price").unwrap_or(0).min(10_000);
    let payload = body.get("payload").cloned().unwrap_or_else(|| json!({}));
    if !payload.is_object() {
        return Err(ApiError::bad("Payload harus berupa objek JSON.").keyed("err.payload.object"));
    }
    if kind == "skin" {
        let colors = payload.get("colors").and_then(|c| c.as_array()).map(|a| a.len()).unwrap_or(0);
        if colors < 4 {
            return Err(ApiError::bad("Skin memerlukan minimal 4 warna di payload.colors.").keyed("err.bazaar.skin_colors"));
        }
    }
    let tags = str_list(&body, "tags");
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let id = st.next_id("item");
        let item = MarketItem {
            id: id.clone(),
            kind: kind.clone(),
            name: name.clone(),
            description,
            creator_id: u.id.clone(),
            creator_name: u.display_name.clone(),
            price,
            rating_sum: 0,
            rating_count: 0,
            ratings: HashMap::new(),
            downloads: 0,
            payload,
            tags,
            created_at: at,
            official: false,
        };
        st.market.push(item.clone());
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        if !user.inventory.contains(&id) {
            user.inventory.push(id.clone());
        }
        add_notification_keyed(&mut user, "market", "notif.market.published", json!({"name": name}), format!("Karya diterbitkan: {}", name), "Karyamu kini tampil di Bazaar.", at);
        let new_ach = evaluate_achievements(st, &mut user, at);
        st.users.insert(user.id.clone(), user.clone());
        Ok(json!({"item": item, "user": public_user(&user), "achievements": new_ach}))
    })?;
    state.broadcast(json!({
        "type": "activity",
        "key": "act.bazaar",
        "vars": {"name": u.display_name, "item": name},
        "text": format!("{} menerbitkan \"{}\" di Bazaar", u.display_name, name),
        "at": at,
    }));
    Ok(Json(out))
}

pub async fn market_equip(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let item = st.market.iter().find(|i| i.id == id).cloned().ok_or_else(|| ApiError::not_found("Item tidak ditemukan").keyed("err.item.not_found"))?;
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        if !user.inventory.contains(&item.id) && !item.official {
            return Err(ApiError::forbidden("Kamu belum memiliki item ini.").keyed("err.item.not_owned"));
        }
        match item.kind.as_str() {
            "skin" => user.equipped.skin = Some(item.id.clone()),
            "skyline" => user.equipped.skyline = Some(item.id.clone()),
            "soundscape" => user.equipped.soundscape = Some(item.id.clone()),
            _ => return Err(ApiError::bad("Item jenis ini tidak dapat dipasang.").keyed("err.item.not_equippable")),
        }
        st.users.insert(user.id.clone(), user.clone());
        Ok(json!({"user": public_user(&user), "item": item}))
    })?;
    Ok(Json(out))
}

// ── community ───────────────────────────────────────────────────────────

const CHANNELS: [&str; 6] = ["pengumuman", "strategi", "karya", "tanya", "lore", "temuan"];

fn post_view(st: &UniverseState, p: &Post, me: Option<&User>) -> Value {
    let mut v = serde_json::to_value(p).unwrap_or(Value::Null);
    // The author's role title follows the language toggle too: the Archivists
    // wrote their posts with a `bot.title.*` key beside the Indonesian string.
    v["author_title_key"] = json!(st.users.get(&p.author_id).map(|u| u.title_key.clone()).unwrap_or_default());
    v["like_count"] = json!(p.likes.len());
    v["comment_count"] = json!(p.comments.len());
    v["liked"] = json!(me.map(|u| p.likes.contains(&u.id)).unwrap_or(false));
    v
}

pub async fn posts_list(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    let channel = q.get("channel").cloned().unwrap_or_default();
    let v = state.read(|st| {
        let mut posts: Vec<&Post> = st.posts.iter().filter(|p| channel.is_empty() || channel == "all" || p.channel == channel).collect();
        posts.sort_by_key(|p| std::cmp::Reverse(p.created_at));
        let rows: Vec<Value> = posts.into_iter().map(|p| post_view(st, p, me.as_ref())).collect();
        json!({"posts": rows, "channels": CHANNELS})
    });
    Json(v)
}

pub async fn post_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let channel = s_val(&body, "channel").unwrap_or_else(|| "tanya".into());
    if !CHANNELS.contains(&channel.as_str()) {
        return Err(ApiError::bad("Kanal tidak dikenal.").keyed("err.channel.unknown"));
    }
    let title = s_val(&body, "title").ok_or_else(|| ApiError::bad("Judul transmisi diperlukan.").keyed("err.transmission.title_required"))?;
    let text = s_val(&body, "body").ok_or_else(|| ApiError::bad("Isi transmisi diperlukan.").keyed("err.transmission.body_required"))?;
    if !(3..=80).contains(&title.chars().count()) {
        return Err(ApiError::bad("Judul harus 3–80 karakter.").keyed("err.title.len"));
    }
    if text.chars().count() > 4000 {
        return Err(ApiError::bad("Isi transmisi maksimal 4000 karakter.").keyed("err.transmission.body_max"));
    }
    let tags = str_list(&body, "tags").into_iter().take(6).collect::<Vec<_>>();
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let id = st.next_id("post");
        let post = Post {
            id: id.clone(),
            channel,
            author_id: u.id.clone(),
            author_name: u.display_name.clone(),
            author_title: u.title.clone(),
            title,
            body: text,
            tags,
            likes: vec![],
            created_at: at,
            comments: vec![],
        };
        st.posts.push(post.clone());
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        let new_ach = evaluate_achievements(st, &mut user, at);
        st.users.insert(user.id.clone(), user.clone());
        Ok(json!({"post": post_view(st, &post, Some(&user)), "achievements": new_ach}))
    })?;
    Ok(Json(out))
}

pub async fn post_like(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let post = st.posts.iter_mut().find(|p| p.id == id).ok_or_else(|| ApiError::not_found("Transmisi tidak ditemukan").keyed("err.transmission.not_found"))?;
        if let Some(pos) = post.likes.iter().position(|x| x == &u.id) {
            post.likes.remove(pos);
        } else {
            post.likes.push(u.id.clone());
        }
        let snapshot = post.clone();
        Ok(json!({"post": post_view(st, &snapshot, Some(&u))}))
    })?;
    Ok(Json(out))
}

pub async fn post_comment(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let text = s_val(&body, "body").ok_or_else(|| ApiError::bad("Komentar tidak boleh kosong.").keyed("err.comment.empty"))?;
    if text.chars().count() > 1000 {
        return Err(ApiError::bad("Komentar maksimal 1000 karakter.").keyed("err.comment.max"));
    }
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let post = st.posts.iter_mut().find(|p| p.id == id).ok_or_else(|| ApiError::not_found("Transmisi tidak ditemukan").keyed("err.transmission.not_found"))?;
        let cid = format!("c_{}_{}", at, post.comments.len());
        post.comments.push(Comment { id: cid, author_id: u.id.clone(), author_name: u.display_name.clone(), body: text, created_at: at });
        let snapshot = post.clone();
        Ok(json!({"post": post_view(st, &snapshot, Some(&u))}))
    })?;
    Ok(Json(out))
}

// ── crews ───────────────────────────────────────────────────────────────

fn crew_view(st: &UniverseState, c: &Crew, me: Option<&User>) -> Value {
    let members: Vec<Value> = c
        .members
        .iter()
        .filter_map(|id| st.users.get(id))
        .map(|u| json!({"id": u.id, "name": u.display_name, "title": u.title, "title_key": u.title_key, "xp": u.xp, "level": level_for(u.xp), "simulated": u.simulated}))
        .collect();
    let xp: u64 = c.members.iter().filter_map(|id| st.users.get(id)).map(|u| u.xp).sum();
    json!({
        "id": c.id,
        "name": c.name,
        "motto": c.motto,
        "leader_id": c.leader_id,
        "leader_name": c.leader_name,
        "members": members,
        "member_count": c.members.len(),
        "xp": xp,
        "joined": me.map(|u| c.members.contains(&u.id)).unwrap_or(false),
        "created_at": c.created_at,
    })
}

pub async fn crews_list(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    let v = state.read(|st| {
        let mut crews: Vec<&Crew> = st.crews.iter().collect();
        crews.sort_by_key(|c| std::cmp::Reverse(c.members.iter().filter_map(|id| st.users.get(id)).map(|u| u.xp).sum::<u64>()));
        let rows: Vec<Value> = crews.into_iter().map(|c| crew_view(st, c, me.as_ref())).collect();
        json!({"crews": rows})
    });
    Json(v)
}

pub async fn crew_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let name = s_val(&body, "name").ok_or_else(|| ApiError::bad("Nama kru diperlukan.").keyed("err.crew.name_required"))?;
    let motto = s_val(&body, "motto").unwrap_or_else(|| "Bersatu menuju dimensi berikutnya.".into());
    if !(3..=32).contains(&name.chars().count()) {
        return Err(ApiError::bad("Nama kru harus 3–32 karakter.").keyed("err.crew.name_len"));
    }
    if motto.chars().count() > 80 {
        return Err(ApiError::bad("Motto maksimal 80 karakter.").keyed("err.profile.motto_max"));
    }
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        if st.crews.iter().any(|c| c.name.eq_ignore_ascii_case(&name)) {
            return Err(ApiError::conflict("Nama kru sudah dipakai.").keyed("err.crew.name_taken"));
        }
        for c in st.crews.iter_mut() {
            c.members.retain(|m| m != &u.id);
        }
        let id = st.next_id("crew");
        let crew = Crew { id, name, motto, leader_id: u.id.clone(), leader_name: u.display_name.clone(), members: vec![u.id.clone()], created_at: at };
        st.crews.push(crew.clone());
        Ok(json!({"crew": crew_view(st, &crew, Some(&u))}))
    })?;
    Ok(Json(out))
}

pub async fn crew_join(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let out = state.write(|st| -> Result<Value, ApiError> {
        if !st.crews.iter().any(|c| c.id == id) {
            return Err(ApiError::not_found("Kru tidak ditemukan.").keyed("err.crew.not_found"));
        }
        for c in st.crews.iter_mut() {
            c.members.retain(|m| m != &u.id);
        }
        let crew_clone = {
            let crew = st.crews.iter_mut().find(|c| c.id == id).unwrap();
            crew.members.push(u.id.clone());
            crew.clone()
        };
        let cv = crew_view(st, &crew_clone, Some(&u));
        Ok(json!({"crew": cv}))
    })?;
    Ok(Json(out))
}

// ── expeditions & studio ────────────────────────────────────────────────

fn expedition_view(st: &UniverseState, e: &Expedition, me: Option<&User>) -> Value {
    let defs = catalog();
    let mut v = serde_json::to_value(e).unwrap_or(Value::Null);
    if let Some(d) = defs.iter().find(|d| d.id == e.puzzle_id) {
        v["puzzle_name"] = json!(d.name);
        v["puzzle_name_en"] = json!(d.name_en);
        v["accent"] = json!(d.accent);
        v["difficulty"] = json!(d.difficulty);
        v["dim"] = json!(d.dim);
        v["size_label"] = json!(d.size_label);
    }
    v["author_title"] = json!(st.users.get(&e.author_id).map(|u| u.title.clone()).unwrap_or_default());
    v["author_title_key"] = json!(st.users.get(&e.author_id).map(|u| u.title_key.clone()).unwrap_or_default());
    v["mine"] = json!(me.map(|u| u.id == e.author_id).unwrap_or(false));
    v
}

pub async fn expeditions_list(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    let me = auth_opt(&state, &headers);
    let v = state.read(|st| {
        let mut exps: Vec<&Expedition> = st.expeditions.iter().collect();
        exps.sort_by_key(|e| std::cmp::Reverse(e.created_at));
        let rows: Vec<Value> = exps.into_iter().map(|e| expedition_view(st, e, me.as_ref())).collect();
        json!({"expeditions": rows})
    });
    Json(v)
}

pub async fn expedition_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let title = s_val(&body, "title").ok_or_else(|| ApiError::bad("Judul ekspedisi diperlukan.").keyed("err.expedition.title_required"))?;
    let description = s_val(&body, "description").unwrap_or_else(|| "Ekspedisi buatan penjelajah.".into());
    let puzzle_id = s_val(&body, "puzzle_id").ok_or_else(|| ApiError::bad("Puzzle diperlukan.").keyed("err.puzzle.required"))?;
    if !(3..=60).contains(&title.chars().count()) {
        return Err(ApiError::bad("Judul ekspedisi harus 3–60 karakter.").keyed("err.expedition.title_len"));
    }
    if description.chars().count() > 400 {
        return Err(ApiError::bad("Deskripsi maksimal 400 karakter.").keyed("err.desc.max400"));
    }
    let def = find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan.").keyed("err.puzzle.not_found"))?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        // Events and expeditions share the one publishing allowance: neither board
        // is ever pruned, and each one is a fresh "first clear" prize for a second
        // account.
        let used = st.users.get(&u.id).map(|x| if x.boards_day == today_utc(at) { x.boards_count } else { 0 }).unwrap_or(0);
        if used >= MAX_BOARDS_PER_DAY {
            return Err(ApiError::conflict("Jatah papan komunitas hari ini sudah habis. Coba lagi besok.").keyed("err.board.daily_max"));
        }
        let id = st.next_id("exp");
        let seed = u_val(&body, "seed").unwrap_or_else(|| seed_from(&["expedition", &id, &at.to_string()]));
        let exp = Expedition {
            id,
            title,
            description,
            author_id: u.id.clone(),
            author_name: u.display_name.clone(),
            puzzle_id,
            seed,
            scramble_len: u_val(&body, "scramble_len").unwrap_or(def.scramble_len as u64).clamp(1, 200) as u32,
            par_moves: u_val(&body, "par_moves").unwrap_or(def.par_moves as u64).clamp(1, 1000) as u32,
            par_time_ms: u_val(&body, "par_time_ms").unwrap_or(def.par_time_ms as u64).clamp(1_000, 3_600_000),
            skin: s_val(&body, "skin"),
            created_at: at,
            plays: 0,
            completions: 0,
        };
        st.expeditions.push(exp.clone());
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        claim_board_publish(&mut user, &today_utc(at));
        add_notification_keyed(&mut user, "studio", "notif.studio.expedition", json!({"title": exp.title}), format!("Ekspedisi diterbitkan: {}", exp.title), "Ekspedisimu kini dapat dimainkan komunitas.", at);
        let new_ach = evaluate_achievements(st, &mut user, at);
        st.users.insert(user.id.clone(), user.clone());
        Ok(json!({"expedition": expedition_view(st, &exp, Some(&user)), "achievements": new_ach}))
    })?;
    state.broadcast(json!({
        "type": "activity",
        "key": "act.expedition",
        "vars": {"name": u.display_name},
        "text": format!("{} menerbitkan ekspedisi baru", u.display_name),
        "at": at,
    }));
    Ok(Json(out))
}

pub async fn blueprints_list(State(state): State<AppState>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let v = state.read(|st| {
        let mut list: Vec<&Blueprint> = st.blueprints.iter().filter(|b| b.owner_id == u.id).collect();
        list.sort_by_key(|b| std::cmp::Reverse(b.created_at));
        json!({"blueprints": list})
    });
    Ok(Json(v))
}

pub async fn blueprint_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let name = s_val(&body, "name").ok_or_else(|| ApiError::bad("Nama blueprint diperlukan.").keyed("err.blueprint.name_required"))?;
    let puzzle_id = s_val(&body, "puzzle_id").ok_or_else(|| ApiError::bad("Puzzle diperlukan.").keyed("err.puzzle.required"))?;
    let def = find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan.").keyed("err.puzzle.not_found"))?;
    if !(2..=50).contains(&name.chars().count()) {
        return Err(ApiError::bad("Nama blueprint harus 2–50 karakter.").keyed("err.blueprint.name_len"));
    }
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let id = st.next_id("bp");
        let bp = Blueprint {
            id,
            owner_id: u.id.clone(),
            name,
            puzzle_id,
            seed: u_val(&body, "seed").unwrap_or_else(|| seed_from(&["bp", &u.id, &at.to_string()])),
            scramble_len: u_val(&body, "scramble_len").unwrap_or(def.scramble_len as u64).clamp(1, 200) as u32,
            par_moves: u_val(&body, "par_moves").unwrap_or(def.par_moves as u64).clamp(1, 1000) as u32,
            par_time_ms: u_val(&body, "par_time_ms").unwrap_or(def.par_time_ms as u64).clamp(1_000, 3_600_000),
            notes: body.get("notes").and_then(|v| v.as_str()).unwrap_or("").chars().take(500).collect(),
            created_at: at,
        };
        st.blueprints.push(bp.clone());
        Ok(json!({"blueprint": bp}))
    })?;
    Ok(Json(out))
}

pub async fn blueprint_delete(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let before = st.blueprints.len();
        st.blueprints.retain(|b| !(b.id == id && b.owner_id == u.id));
        if st.blueprints.len() == before {
            return Err(ApiError::not_found("Blueprint tidak ditemukan.").keyed("err.blueprint.not_found"));
        }
        Ok(json!({"ok": true}))
    })?;
    Ok(Json(out))
}

pub async fn notifications_read(State(state): State<AppState>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let out = state.write(|st| -> Result<Value, ApiError> {
        let uu = st.users.get_mut(&u.id).ok_or_else(ApiError::unauthorized)?;
        for n in uu.notifications.iter_mut() {
            n.read = true;
        }
        Ok(json!({"user": public_user(uu)}))
    })?;
    Ok(Json(out))
}

// ── live rooms ──────────────────────────────────────────────────────────

/// A lobby or result room is dropped from the Arena after this much quiet.
pub const ROOM_IDLE_TTL: i64 = 2 * 60 * 60;
/// A race still open after this long was abandoned; nobody can win it fairly.
pub const ROOM_RACING_TTL: i64 = 6 * 60 * 60;

fn room_last_activity(r: &Room) -> i64 {
    let mut last = r.created_at.max(r.started_at);
    if let Some(m) = r.chat.last() {
        last = last.max(m.at);
    }
    last
}

/// Drop rooms nobody can play any more so the Arena list (and universe.json)
/// does not grow clickable ghosts: a room with no human member left, a lobby
/// or result older than ROOM_IDLE_TTL, or a race abandoned past
/// ROOM_RACING_TTL. Returns how many rooms were removed.
pub fn prune_stale_rooms(st: &mut UniverseState, at: i64) -> usize {
    let ids: Vec<String> = st
        .rooms
        .iter()
        .filter(|(_, r)| {
            if !r.members.iter().any(|m| !m.simulated) {
                return true;
            }
            let idle = at - room_last_activity(r);
            if r.status == "racing" {
                at - r.started_at > ROOM_RACING_TTL && idle > ROOM_IDLE_TTL
            } else {
                idle > ROOM_IDLE_TTL
            }
        })
        .map(|(id, _)| id.clone())
        .collect();
    let n = ids.len();
    for id in ids {
        st.rooms.remove(&id);
    }
    n
}

/// Podium order for a room: finishers first, solver-assisted finishes behind
/// every clean finish, then finishes whose stored time is shorter than the moves
/// take at a human pace behind every paced finish, then the fastest time, then
/// live progress. Shared by the server view and the client so a room board and a
/// result card cannot disagree.
/// The span the server watched a racer's moves land, in milliseconds between the
/// first stamped token and the last. `Some(ms)` only when one of that player's
/// sessions in this round streamed a move log that matches the submitted tokens
/// token-for-token: the race board is public to the room, so without this a racer
/// could read it, solve it offline and post the proven solution after waiting out
/// `moves * MIN_MS_PER_MOVE` for a paced-looking win. No stream, or a stream that
/// disagrees with the submission, leaves the finish without a witness. The span
/// starts at the first move, not at the gun: sitting still is not playing, so a
/// solution posted in one instant after the wait is not a paced win either.
pub fn room_witness_ms(st: &UniverseState, room: &Room, user_id: &str, tokens: &[String]) -> Option<u64> {
    if tokens.is_empty() || room.started_at_ms <= 0 {
        return None;
    }
    let mut best: Option<u64> = None;
    for s in st.sessions.values() {
        if s.mode != "room" || s.user_id != user_id || s.ref_id.as_deref() != Some(room.id.as_str()) {
            continue;
        }
        if s.seed != room.seed {
            continue;
        }
        if s.move_log.len() != tokens.len() || !s.move_log.iter().zip(tokens.iter()).all(|(m, t)| &m.token == t) {
            continue;
        }
        let first = s.move_log.first().map(|m| m.at_ms).unwrap_or(0);
        let last = s.move_log.last().map(|m| m.at_ms).unwrap_or(0);
        let ms = (last - first).max(0) as u64;
        if best.map_or(true, |b| ms > b) {
            best = Some(ms);
        }
    }
    best
}

/// The round's series point: the first clean, paced finish of the round in podium
/// order (`room_ranking`). An assisted or impossibly fast finish wins the round
/// on the board but never the series, exactly like the race prize.
pub fn round_winner(r: &Room) -> Option<&RoomMember> {
    room_ranking(r)
        .into_iter()
        .filter_map(|id| r.members.iter().find(|m| m.user_id == id))
        // The series point belongs to someone still in the room: a racer who
        // walked out does not collect it on the way.
        .find(|m| m.finished && m.paced && !m.assisted && !m.left)
}

pub fn room_ranking(r: &Room) -> Vec<String> {
    let mut ms: Vec<&RoomMember> = r.members.iter().collect();
    ms.sort_by(|a, b| {
        b.finished
            .cmp(&a.finished)
            // Racers still in the room rank ahead of a departed result row.
            .then(a.left.cmp(&b.left))
            .then(a.assisted.cmp(&b.assisted))
            .then(b.paced.cmp(&a.paced))
            .then(if a.finished && b.finished { a.time_ms.cmp(&b.time_ms) } else { b.progress.cmp(&a.progress) })
    });
    ms.iter().map(|m| m.user_id.clone()).collect()
}

pub fn rooms_payload(st: &UniverseState) -> Value {
    let mut rooms: Vec<&Room> = st.rooms.values().collect();
    rooms.sort_by_key(|r| std::cmp::Reverse(r.created_at));
    let rows: Vec<Value> = rooms.into_iter().map(|r| room_view(st, r)).collect();
    json!({"rooms": rows})
}

pub fn broadcast_rooms(state: &AppState) {
    let payload = state.read(rooms_payload);
    state.broadcast(json!({"type": "rooms", "rooms": payload["rooms"]}));
}

fn room_view(_st: &UniverseState, r: &Room) -> Value {
    let defs = catalog_ref();
    let mut v = serde_json::to_value(r).unwrap_or(Value::Null);
    if let Some(d) = defs.iter().find(|d| d.id == r.puzzle_id) {
        v["puzzle_name"] = json!(d.name);
        v["puzzle_name_en"] = json!(d.name_en);
        v["accent"] = json!(d.accent);
        v["size_label"] = json!(d.size_label);
        v["difficulty"] = json!(d.difficulty);
    }
    v["member_count"] = json!(r.members.iter().filter(|m| !m.left).count());
    v["ranking"] = json!(room_ranking(r));
    // The result card can name who asked the solver for help this round.
    v["round_solver_names"] = json!(r
        .round_solver
        .iter()
        .filter_map(|id| r.members.iter().find(|m| &m.user_id == id).map(|m| m.name.clone()))
        .collect::<Vec<_>>());
    // The series score across rematches (who has taken how many rounds).
    let mut tally: Vec<(String, String, u32)> = Vec::new();
    for w in &r.round_wins {
        match tally.iter_mut().find(|t| t.0 == w.winner_id) {
            Some(t) => t.2 += 1,
            None => tally.push((w.winner_id.clone(), w.winner_name.clone(), 1)),
        }
    }
    tally.sort_by(|a, b| b.2.cmp(&a.2).then(a.1.cmp(&b.1)));
    v["series"] = json!(tally
        .iter()
        .map(|(id, name, wins)| json!({"user_id": id, "name": name, "wins": wins}))
        .collect::<Vec<_>>());
    // The solver mark belongs to the race round, not to a membership row, so the
    // per-member flag is derived here and cannot be cleared by leaving the room.
    if let Some(arr) = v["members"].as_array_mut() {
        for m in arr.iter_mut() {
            let uid = m["user_id"].as_str().unwrap_or("").to_string();
            m["solver_used"] = json!(r.round_solver.iter().any(|x| x == &uid));
        }
    }
    // A waiting room has no race yet: its scramble is drawn at the start gun and
    // publishing it (or a derived fallback) would let a racer solve the board
    // before the host presses Start.
    let scramble = if r.status == "waiting" {
        Vec::new()
    } else if !r.scramble.is_empty() {
        r.scramble.clone()
    } else {
        let (kind, scramble_len) = find_puzzle(&r.puzzle_id)
            .map(|d| (d.kind, d.scramble_len as usize))
            .unwrap_or((rubhysant_core::PuzzleKind::Hypercube { dims: vec![3, 3, 3] }, 20));
        let puzzle = Puzzle::new(kind).unwrap_or_else(|_| Puzzle::new(rubhysant_core::PuzzleKind::Hypercube { dims: vec![3, 3, 3] }).expect("3x3"));
        scramble_tokens(&puzzle, scramble_len, r.seed)
    };
    v["scramble"] = json!(scramble);
    let chat: Vec<&ChatMessage> = r.chat.iter().rev().take(30).collect::<Vec<_>>().into_iter().rev().collect();
    v["chat"] = json!(chat);
    v
}

pub async fn rooms_list(State(state): State<AppState>) -> Json<Value> {
    let at = now();
    let v = state.write(|st| {
        let ids: Vec<String> = st.rooms.keys().cloned().collect();
        for id in ids {
            if let Some(r) = st.rooms.get_mut(&id) {
                refresh_room(r, at);
            }
        }
        prune_stale_rooms(st, at);
        rooms_payload(st)
    });
    Json(v)
}

pub async fn room_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let puzzle_id = s_val(&body, "puzzle_id").unwrap_or_else(|| "cube-3".into());
    find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan.").keyed("err.puzzle.not_found"))?;
    let name = s_val(&body, "name").unwrap_or_else(|| format!("Room {}", u.display_name));
    if name.chars().count() > 40 {
        return Err(ApiError::bad("Nama room maksimal 40 karakter.").keyed("err.room.name_max"));
    }
    let simulated = body.get("simulated").and_then(|v| v.as_bool()).unwrap_or(true);
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        prune_stale_rooms(st, at);
        let id = st.next_id("room");
        let code = format!("{:04X}", seed_from(&["room-code", &id, &at.to_string()]) & 0xffff);
        let seed = seed_from(&["room", &id, &at.to_string()]);
        let mut members = vec![RoomMember { user_id: u.id.clone(), name: u.display_name.clone(), ready: false, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: false, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false }];
        if simulated {
            let bots: Vec<User> = st.users.values().filter(|b| b.simulated).take(2).cloned().collect();
            for b in bots {
                members.push(RoomMember { user_id: b.id, name: b.display_name, ready: true, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: true, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false });
            }
        }
        let def = find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan.").keyed("err.puzzle.not_found"))?;
        let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
        let scramble = scramble_tokens(&puzzle, def.scramble_len as usize, seed);
        let room = Room {
            id: id.clone(),
            code,
            name,
            host_id: u.id.clone(),
            host_name: u.display_name.clone(),
            puzzle_id,
            seed,
            status: "waiting".into(),
            members,
            created_at: at,
            started_at: 0,
            started_at_ms: 0,
            simulated,
            chat: vec![],
            scramble,
            round: 0,
            round_solver: vec![],
            round_wins: vec![],
        };
        st.rooms.insert(id.clone(), room.clone());
        let rv = room_view(st, &room);
        Ok(json!({"room": rv}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

fn join_room_inner(st: &mut UniverseState, id: &str, u: &User, at: i64) -> Result<Value, ApiError> {
    prune_stale_rooms(st, at);
    let room = st.rooms.get_mut(id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
    refresh_room(room, at);
    if room.status == "finished" {
        return Err(ApiError::conflict("Room ini sudah selesai. Buat room baru atau minta rematch.").keyed("err.room.finished"));
    }
    if let Some(m) = room.members.iter_mut().find(|m| m.user_id == u.id) {
        // A racer who left with a result on this round's board walks back into
        // that result: leaving and rejoining is not a way to wipe a solver mark,
        // an impossible pace or a finish off the board.
        if m.left {
            m.left = false;
            m.ready = false;
        }
    } else {
        if room.members.iter().filter(|m| !m.left).count() >= 8 {
            return Err(ApiError::conflict("Room sudah penuh (maksimal 8 penjelajah).").keyed("err.room.full"));
        }
        room.members.push(RoomMember { user_id: u.id.clone(), name: u.display_name.clone(), ready: false, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: false, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false });
    }
    let rc = room.clone();
    Ok(room_view(st, &rc))
}

pub async fn room_join(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let rv = join_room_inner(st, &id, &u, at)?;
        Ok(json!({"room": rv}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_join_code(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let code = s_val(&body, "code").unwrap_or_default().to_uppercase();
    if code.is_empty() {
        return Err(ApiError::bad("Kode room diperlukan.").keyed("err.room.code_required"));
    }
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        prune_stale_rooms(st, at);
        let id = st
            .rooms
            .iter()
            .find(|(_, r)| r.code.eq_ignore_ascii_case(&code))
            .map(|(id, _)| id.clone())
            .ok_or_else(|| ApiError::not_found("Room dengan kode itu tidak ditemukan.").keyed("err.room.code_not_found"))?;
        let rv = join_room_inner(st, &id, &u, at)?;
        Ok(json!({"room": rv}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_leave(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let mut remove = false;
        if let Some(room) = st.rooms.get_mut(&id) {
            // A racer who already put a result on this round's board keeps the
            // row when they walk out - deleting it would erase a solver mark or
            // an impossible pace and hand the same racer a clean, empty row to
            // rejoin into. They are marked departed, stay at the bottom of the
            // podium, take no seat and no longer hold the race open.
            let has_result = room.members.iter().any(|m| m.user_id == u.id && m.finished);
            if has_result {
                if let Some(m) = room.members.iter_mut().find(|m| m.user_id == u.id) {
                    m.left = true;
                    m.ready = false;
                }
            } else {
                room.members.retain(|m| m.user_id != u.id);
            }
            refresh_room(room, at);
            let active: Vec<RoomMember> = room.members.iter().filter(|m| !m.left).cloned().collect();
            if active.is_empty() {
                remove = true;
            } else if room.host_id == u.id {
                let next = active.iter().find(|m| !m.simulated).cloned().unwrap_or_else(|| active[0].clone());
                room.host_id = next.user_id;
                room.host_name = next.name;
            }
        }
        let rv = if remove {
            st.rooms.remove(&id);
            None
        } else {
            st.rooms.get(&id).cloned().map(|r| room_view(st, &r))
        };
        Ok(json!({"ok": true, "room": rv}))
    })?;
    broadcast_rooms(&state);
    if out.get("room").map(|v| !v.is_null()).unwrap_or(false) {
        state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    }
    Ok(Json(out))
}

pub async fn room_ready(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let ready = body.get("ready").and_then(|v| v.as_bool()).unwrap_or(true);
    let out = state.write(|st| -> Result<Value, ApiError> {
        let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
        let m = room.members.iter_mut().find(|m| m.user_id == u.id && !m.left).ok_or_else(|| ApiError::forbidden("Kamu bukan anggota room ini.").keyed("err.room.not_member"))?;
        m.ready = ready;
        let rc = room.clone();
        let rv = room_view(st, &rc);
        Ok(json!({"room": rv}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_start(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
        if room.host_id != u.id {
            return Err(ApiError::forbidden("Hanya host yang dapat memulai balapan.").keyed("err.room.host_only_start"));
        }
        if room.status != "waiting" {
            return Err(ApiError::conflict("Balapan sudah dimulai atau selesai.").keyed("err.race.started_or_finished"));
        }
        room.status = "racing".into();
        room.started_at = at;
        room.started_at_ms = now_ms();
        // The race board is drawn at the gun, never before. A scramble that already
        // exists while the room waits is readable from GET /api/rooms and from a
        // lobby session, so it can be solved ahead of the start and posted as a
        // ~1 ms finish. Re-seeding here also makes any lobby solver use worthless
        // (it answered a board that is gone), so the round starts clean.
        let (kind, scramble_len) = find_puzzle(&room.puzzle_id)
            .map(|d| (d.kind, d.scramble_len as usize))
            .unwrap_or((rubhysant_core::PuzzleKind::Hypercube { dims: vec![3, 3, 3] }, 20));
        let puzzle = Puzzle::new(kind).map_err(ApiError::bad)?;
        room.seed = seed_from(&[
            "room-start",
            &room.id,
            &room.round.to_string(),
            &at.to_string(),
            &room.started_at_ms.to_string(),
        ]);
        room.scramble = scramble_tokens(&puzzle, scramble_len, room.seed);
        room.round_solver.clear();
        let base = 16_000 + (room.seed % 22_000);
        for (i, m) in room.members.iter_mut().enumerate() {
            m.progress = 0;
            m.finished = false;
            m.time_ms = 0;
            m.moves = 0;
            m.assisted = false;
            m.paced = true;
            m.witnessed = true;
            if m.simulated {
                m.target_ms = base + i as u64 * 5_000 + (room.seed.wrapping_mul(i as u64 + 7) % 9_000);
            }
        }
        let rc = room.clone();
        let rv = room_view(st, &rc);
        Ok(json!({"room": rv}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_progress(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let progress = u_val(&body, "progress").unwrap_or(0).min(100) as u32;
    let moves = u_val(&body, "moves").unwrap_or(0) as u32;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
        if room.status != "racing" {
            return Err(ApiError::conflict("Balapan tidak sedang berlangsung.").keyed("err.race.not_running"));
        }
        let mut changed = false;
        let m = room.members.iter_mut().find(|m| m.user_id == u.id && !m.left).ok_or_else(|| ApiError::forbidden("Kamu bukan anggota room ini.").keyed("err.room.not_member"))?;
        if !m.finished && (m.progress != progress || m.moves != moves) {
            m.progress = progress;
            m.moves = moves;
            changed = true;
        }
        refresh_room(room, at);
        let rc = room.clone();
        let rv = room_view(st, &rc);
        Ok(json!({"room": rv, "changed": changed}))
    })?;
    if out["changed"].as_bool().unwrap_or(false) {
        state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    }
    Ok(Json(out))
}

pub async fn room_finish(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let time_ms = u_val(&body, "time_ms").unwrap_or(0).max(1);
    let claimed_assisted = body.get("assisted").and_then(|v| v.as_bool()).unwrap_or(false);
    // A finish is a claim that the puzzle was solved, so the caller has to prove
    // it: without the moves the room would crown whoever posted first at ~200 ms
    // after the start regardless of the scramble.
    let tokens = str_list(&body, "tokens");
    if tokens.is_empty() {
        return Err(ApiError::unprocessable(
            "Sertakan tokens langkah yang menyelesaikan puzzle ini (atau selesaikan lewat POST /api/sessions/{id}/complete).",
        ));
    }
    let at = now();
    let at_ms = now_ms();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let (puzzle_id, started_at, started_at_ms, round_solver, status) = {
            let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
            refresh_room(room, at);
            (room.puzzle_id.clone(), room.started_at, room.started_at_ms, room.round_solver.iter().any(|x| x == &u.id), room.status.clone())
        };
        if status != "racing" {
            return Err(ApiError::conflict("Balapan tidak sedang berlangsung.").keyed("err.race.not_running"));
        }
        let def = find_puzzle(&puzzle_id).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan").keyed("err.puzzle.not_found"))?;
        let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
        let scramble = st.rooms.get(&id).map(|r| r.scramble.clone()).unwrap_or_default();
        let state_arr = replay_state(&puzzle, &scramble, &tokens)?;
        if !is_solved(&state_arr) {
            let ms = metrics(&state_arr);
            return Err(ApiError::unprocessable("Langkah ini belum menyelesaikan puzzle.").keyed("err.solve.not_solved").with_extra(json!({"solved": false, "in_place": ms.in_place, "stickers": ms.stickers})));
        }
        let move_count = tokens.len() as u32;
        let elapsed_ms = elapsed_since_ms(started_at, started_at_ms, at, at_ms);
        // The race clock only bounds the *claim*; the pace is what the server
        // watched. A finish with no matching move stream (or one posted at the
        // gun from an offline solve) is still a finish, but it cannot be paced.
        let watched_ms = st.rooms.get(&id).and_then(|r| room_witness_ms(st, r, &u.id, &tokens));
        let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
        let m = room.members.iter_mut().find(|m| m.user_id == u.id && !m.left).ok_or_else(|| ApiError::forbidden("Kamu bukan anggota room ini.").keyed("err.room.not_member"))?;
        if m.finished {
            return Err(ApiError::conflict("Kamu sudah menyelesaikan balapan ini.").keyed("err.race.already_finished"));
        }
        m.finished = true;
        m.progress = 100;
        // The race clock only bounds the *claim*; the time a race was actually
        // played is the span the server watched the moves land in. A racer who
        // streamed a real, human-paced solve could still hand in `time_ms: 1`
        // and keep the 1 ms on the podium, in the live-watch modal and in every
        // result card. A time shorter than the stream it is made of is not a
        // time the run took, so the watched span floors it - and an honest claim
        // (first move to finish, which is longer) is kept unchanged.
        let watched_floor_ms = watched_ms.unwrap_or(0);
        m.time_ms = time_ms.min(elapsed_ms.max(1)).max(watched_floor_ms);
        m.moves = move_count;
        // A proven solve can still be an impossible pace: posting an offline
        // solution at the gun caps the stored time at ~1 ms for ~20 moves. That
        // finish exists, but it ranks behind every paced finish from here on.
        // The pace is measured on the moves the server watched land, so waiting
        // out `moves * 80 ms` and then posting the solution is not a paced win
        // either - it has no witness at all.
        m.witnessed = watched_ms.is_some();
        m.paced = matches!(watched_ms, Some(ms) if paced_span_ok(move_count, ms));
        m.assisted = claimed_assisted || round_solver;
        let paced = m.paced;
        let assisted = m.assisted;
        let time_ms_stored = m.time_ms;
        refresh_room(room, at);
        let rc = room.clone();
        let rv = room_view(st, &rc);
        // A race can be finished through this endpoint or through a `room`
        // session completion, and both hand the server the same proof: the race
        // board's tokens, replayed on it. This endpoint used to answer with the
        // room alone and pay nothing, so the reward for an honest race depended
        // on which of the two endpoints the client had picked, and the racer was
        // never told where they placed. The payout and the standing come from the
        // same helpers the session path uses.
        let (rank, total) = {
            let order = room_ranking(&rc);
            (order.iter().position(|x| x == &u.id).map(|i| i + 1), order.len())
        };
        let mut user = st.users.get(&u.id).cloned().ok_or_else(ApiError::unauthorized)?;
        let level_before = level_for(user.xp);
        let pay = pay_race(&mut user, at, def.difficulty as u64, assisted, paced);
        let mut notes: Vec<Note> = Vec::new();
        if let Some(why) = pay.why {
            notes.push(Note::new("room", "notif.room.practice", json!({"why": why}), format!("Balapan latihan ({})", why_id(why)), "Hadiah penuh untuk balapan bersih dan wajar, dibatasi per hari."));
        }
        user.xp += pay.xp;
        user.season_xp += pay.xp;
        user.credits += pay.credits;
        user.stats.solves += 1;
        user.stats.total_moves += move_count as u64;
        user.stats.total_time_ms += time_ms_stored;
        // The prize was already the same through both doors; the *record* was not.
        // A `room` session completion stores a `Run`, writes `stats.best` and takes
        // a place on the board, while this endpoint stored nothing - so the same
        // proven, witnessed, human-paced race left the winner on no board at all,
        // with no row in their Profile history and nothing to replay. The run is
        // stored under the same rule the session path applies: clean, watched and
        // paced, on a board the server drew at the gun at catalog length.
        let catalog_board = scramble.len() >= def.scramble_len as usize;
        let witnessed = watched_ms.is_some();
        let recorded = !assisted && paced && witnessed && catalog_board;
        let previous_best = user.stats.best.get(&puzzle_id).copied().filter(|v| *v != u64::MAX);
        let mut best_now = previous_best;
        if recorded {
            let best = user.stats.best.entry(puzzle_id.clone()).or_insert(u64::MAX);
            if time_ms_stored < *best {
                *best = time_ms_stored;
            }
            best_now = Some(*best);
        }
        let improved = recorded && best_now.is_some_and(|b| previous_best.map_or(true, |p| b < p));
        // The distance to a record the race did not beat, stated by the server that
        // judged the run, exactly like the solo result card.
        let gap_ms = if improved || !recorded {
            None
        } else {
            best_now.map(|b| time_ms_stored.saturating_sub(b)).filter(|g| *g > 0)
        };
        let run = Run {
            id: st.next_id("run"),
            user_id: user.id.clone(),
            user_name: user.display_name.clone(),
            puzzle_id: puzzle_id.clone(),
            mode: "room".into(),
            ref_id: Some(id.clone()),
            challenge_id: None,
            time_ms: time_ms_stored,
            moves: move_count,
            assisted,
            recorded,
            paced,
            simulated: false,
            scramble: scramble.clone(),
            solution: tokens.clone(),
            created_at: at,
            stars: 0,
        };
        st.runs.push(run.clone());
        trim_runs(st, MAX_RUNS);
        // Where the race landed on the board it is allowed to appear on. A race win
        // is a competitive claim too, and the Arena board is the one screen that can
        // confirm it.
        let leaderboard_place = if recorded {
            let board: Vec<&Run> = st.runs.iter().filter(|r| !r.assisted && r.recorded && r.puzzle_id == puzzle_id).collect();
            let rows = leaderboard_rows(st, board, usize::MAX);
            let total_rows = rows.len();
            let place = rows.iter().position(|r| r["user_id"] == json!(user.id)).map(|i| i + 1);
            json!({"scope": "alltime", "puzzle_id": puzzle_id.clone(), "rank": place, "total": total_rows})
        } else {
            Value::Null
        };
        let new_ach = evaluate_achievements(st, &mut user, at);
        let (level_up, level_after) = pay_level_up(&mut user, level_before, &mut notes);
        let races_today = user.room_prize_count;
        for n in &notes {
            add_notification_keyed(&mut user, &n.kind, &n.key, n.vars.clone(), &n.title, &n.body, at);
        }
        let public = public_user(&user);
        st.users.insert(user.id.clone(), user);
        Ok(json!({
            "room": rv,
            "run": run,
            "recorded": recorded,
            "witnessed": witnessed,
            "achievements": new_ach,
            "personal_best": {
                "puzzle_id": puzzle_id.clone(),
                "improved": improved,
                "time_ms": best_now,
                "previous_ms": previous_best,
                "gap_ms": gap_ms,
            },
            "leaderboard_place": leaderboard_place,
            "podium": {
                "rank": rank,
                "total": total,
                "time_ms": time_ms_stored,
                "moves": move_count,
                "paced": paced,
                "witnessed": watched_ms.is_some(),
                "assisted": assisted,
            },
            "room_progress": {
                "room_id": id,
                "counted": pay.counted,
                "prize_paid": pay.prize_paid,
                "races_today": races_today,
                "assisted": assisted,
                "paced": paced,
            },
            "rewards": {
                "xp": pay.xp,
                "credits": pay.credits,
                "level_up": level_up,
                "level": level_after,
                "rank": rank_for(level_after),
                "rank_key": rank_key_for(level_after),
            },
            "user": public,
        }))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_quick(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let puzzle_id = s_val(&body, "puzzle_id");
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        prune_stale_rooms(st, at);
        let mut chosen: Option<String> = None;
        let mut best = 0usize;
        for (id, r) in st.rooms.iter() {
            if r.status != "waiting" || r.members.iter().filter(|m| !m.left).count() >= 8 || r.simulated {
                continue;
            }
            if !r.members.iter().any(|m| !m.simulated) {
                continue;
            }
            if let Some(pid) = &puzzle_id {
                if &r.puzzle_id != pid {
                    continue;
                }
            }
            if r.members.iter().any(|m| m.user_id == u.id && !m.left) {
                chosen = Some(id.clone());
                break;
            }
            if r.members.len() > best {
                best = r.members.len();
                chosen = Some(id.clone());
            }
        }
        let (room_id, created) = match chosen {
            Some(id) => (id, false),
            None => {
                let pid = puzzle_id.clone().unwrap_or_else(|| "cube-3".into());
                let def = find_puzzle(&pid).ok_or_else(|| ApiError::not_found("Puzzle tidak ditemukan.").keyed("err.puzzle.not_found"))?;
                let puzzle = Puzzle::new(def.kind.clone()).map_err(ApiError::bad)?;
                let id = st.next_id("room");
                let code = format!("{:04X}", seed_from(&["room-code", &id, &at.to_string()]) & 0xffff);
                let seed = seed_from(&["room", &id, &at.to_string()]);
                let scramble = scramble_tokens(&puzzle, def.scramble_len as usize, seed);
                let room = Room {
                    id: id.clone(),
                    code,
                    name: format!("Quick Match · {}", def.name),
                    host_id: u.id.clone(),
                    host_name: u.display_name.clone(),
                    puzzle_id: pid,
                    seed,
                    status: "waiting".into(),
                    members: vec![RoomMember { user_id: u.id.clone(), name: u.display_name.clone(), ready: true, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: false, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false }],
                    created_at: at,
                    started_at: 0,
                    started_at_ms: 0,
                    simulated: false,
                    chat: vec![],
                    scramble,
                    round: 0,
                    round_solver: vec![],
                    round_wins: vec![],
                };
                st.rooms.insert(id.clone(), room);
                (id, true)
            }
        };
        let rc = {
            let room = st.rooms.get_mut(&room_id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
            if !created && !room.members.iter().any(|m| m.user_id == u.id && !m.left) {
                if room.members.iter().filter(|m| !m.left).count() >= 8 {
                    return Err(ApiError::conflict("Room sudah penuh (maksimal 8 penjelajah).").keyed("err.room.full"));
                }
                room.members.push(RoomMember { user_id: u.id.clone(), name: u.display_name.clone(), ready: true, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: false, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false });
            }
            refresh_room(room, at);
            room.clone()
        };
        let rv = room_view(st, &rc);
        Ok(json!({"room": rv, "created": created}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_rematch(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let at = now();
    let out = state.write(|st| -> Result<Value, ApiError> {
        let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
        if room.host_id != u.id {
            return Err(ApiError::forbidden("Hanya host yang dapat memulai rematch.").keyed("err.room.host_only_rematch"));
        }
        if room.status == "racing" {
            return Err(ApiError::conflict("Balapan masih berlangsung.").keyed("err.race.running"));
        }
        let host = room.host_id.clone();
        // Close the round before resetting it: a live race is usually a series, and
        // a rematch used to wipe every trace of who had won what. The point goes to
        // the clean, paced winner only.
        if let Some(w) = round_winner(room) {
            let win = RoundWin { round: room.round, winner_id: w.user_id.clone(), winner_name: w.name.clone(), time_ms: w.time_ms };
            room.round_wins.push(win);
            if room.round_wins.len() > 32 {
                room.round_wins.remove(0);
            }
        }
        // A new round seats only the racers still in the room: the departed
        // result rows of the round just closed are done.
        room.members.retain(|m| !m.left);
        room.round += 1;
        room.seed = seed_from(&["room-rematch", &room.id, &at.to_string(), &room.round.to_string()]);
        let (kind, scramble_len) = find_puzzle(&room.puzzle_id)
            .map(|d| (d.kind, d.scramble_len as usize))
            .unwrap_or((rubhysant_core::PuzzleKind::Hypercube { dims: vec![3, 3, 3] }, 20));
        let puzzle = Puzzle::new(kind).map_err(ApiError::bad)?;
        room.scramble = scramble_tokens(&puzzle, scramble_len, room.seed);
        room.status = "waiting".into();
        room.started_at = 0;
        room.started_at_ms = 0;
        for m in room.members.iter_mut() {
            m.progress = 0;
            m.finished = false;
            m.time_ms = 0;
            m.moves = 0;
            m.target_ms = 0;
            m.assisted = false;
            m.paced = true;
            m.witnessed = true;
            m.ready = m.user_id == host;
        }
        room.round_solver.clear();
        let rc = room.clone();
        Ok(json!({"room": room_view(st, &rc)}))
    })?;
    broadcast_rooms(&state);
    state.broadcast(json!({"type": "room", "room": out["room"].clone()}));
    Ok(Json(out))
}

pub async fn room_chat(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let text: String = body.get("body").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(300).collect();
    if text.is_empty() {
        return Err(ApiError::bad("Pesan tidak boleh kosong.").keyed("err.message.empty"));
    }
    let at = now();
    let msg = state.write(|st| -> Result<ChatMessage, ApiError> {
        let mid = st.next_id("rchat");
        let room = st.rooms.get_mut(&id).ok_or_else(|| ApiError::not_found("Room tidak ditemukan.").keyed("err.room.not_found"))?;
        if !room.members.iter().any(|m| m.user_id == u.id && !m.left) {
            return Err(ApiError::forbidden("Kamu bukan anggota room ini.").keyed("err.room.not_member"));
        }
        let m = ChatMessage {
            id: mid,
            user_id: u.id.clone(),
            name: u.display_name.clone(),
            title: u.title.clone(),
            title_key: u.title_key.clone(),
            body: text.clone(),
            key: String::new(),
            vars: serde_json::Value::Null,
            at,
            simulated: false,
        };
        room.chat.push(m.clone());
        if room.chat.len() > 60 {
            let excess = room.chat.len() - 60;
            room.chat.drain(0..excess);
        }
        Ok(m)
    })?;
    state.broadcast(json!({"type": "room_chat", "room_id": id, "message": msg}));
    Ok(Json(json!({"message": msg})))
}

// ── community feedback → owner inbox ────────────────────────────────────

const FEEDBACK_KINDS: [&str; 4] = ["feature", "bug", "idea", "other"];
const FEEDBACK_STATUSES: [&str; 7] = ["new", "triaged", "planned", "in_progress", "fixed", "closed", "declined"];
const FEEDBACK_PRIORITIES: [&str; 4] = ["low", "normal", "high", "critical"];

fn url_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn github_issue_url(kind: &str, title: &str, body: &str) -> String {
    let template = if kind == "bug" { "bug_report.yml" } else { "feature_request.yml" };
    format!(
        "https://github.com/tonhabits/rubhysant/issues/new?template={}&title={}&body={}",
        template,
        url_encode(title),
        url_encode(body)
    )
}

fn feedback_issue_body(f: &Feedback) -> String {
    let author = if f.user_name.is_empty() { "Anonim" } else { f.user_name.as_str() };
    format!(
        "{}\n\n— {}\nHalaman: {}\nKontak: {}",
        f.body, author, f.page, f.contact
    )
}

fn feedback_webhook_payload(f: &Feedback) -> Value {
    let issue_body = feedback_issue_body(f);
    let github_url = github_issue_url(&f.kind, &f.title, &issue_body);
    json!({
        "id": &f.id,
        "kind": &f.kind,
        "title": &f.title,
        "body": &f.body,
        "contact": &f.contact,
        "user_name": &f.user_name,
        "page": &f.page,
        "puzzle_id": &f.puzzle_id,
        "source": &f.source,
        "created_at": f.created_at,
        "github_url": github_url,
    })
}

fn feedback_view(f: &Feedback, viewer: Option<&User>, is_owner: bool) -> Value {
    let voted = viewer.map(|u| f.votes.iter().any(|v| v == &u.id)).unwrap_or(false);
    let mine = viewer.map(|u| f.user_id.as_deref() == Some(u.id.as_str())).unwrap_or(false);
    let author = if f.user_name.is_empty() { "Anonim".to_string() } else { f.user_name.clone() };
    let issue_body = feedback_issue_body(f);
    let mut v = json!({
        "id": f.id,
        "kind": f.kind,
        "title": f.title,
        "body": f.body,
        "user_name": author,
        "page": f.page,
        "puzzle_id": f.puzzle_id,
        "source": f.source,
        "status": f.status,
        "priority": f.priority,
        "votes": f.votes.len(),
        "voted": voted,
        "mine": mine,
        "owner_note": f.owner_note,
        "seen_by_owner": f.seen_by_owner,
        "archived": f.archived,
        "created_at": f.created_at,
        "updated_at": f.updated_at,
        "resolved_at": f.resolved_at,
        "history": f.history,
        "github_url": github_issue_url(&f.kind, &f.title, &issue_body),
    });
    if is_owner || mine {
        v["contact"] = json!(f.contact);
        v["user_id"] = json!(f.user_id);
    }
    if is_owner {
        v["delivery"] = json!(f.delivery);
    }
    v
}

fn feedback_counts(st: &UniverseState) -> Value {
    let active: Vec<&Feedback> = st.feedback.iter().filter(|f| !f.archived).collect();
    let archived = st.feedback.len() - active.len();
    let total = active.len();
    let unread = active.iter().filter(|f| !f.seen_by_owner).count();
    let fresh = active.iter().filter(|f| f.status == "new").count();
    let open = active.iter().filter(|f| !matches!(f.status.as_str(), "fixed" | "closed" | "declined")).count();
    let mut by_status = serde_json::Map::new();
    for s in FEEDBACK_STATUSES {
        by_status.insert(s.to_string(), json!(active.iter().filter(|f| f.status == s).count()));
    }
    let mut by_kind = serde_json::Map::new();
    for k in FEEDBACK_KINDS {
        by_kind.insert(k.to_string(), json!(active.iter().filter(|f| f.kind == k).count()));
    }
    json!({"total": total, "unread": unread, "new": fresh, "open": open, "archived": archived, "by_status": by_status, "by_kind": by_kind})
}

pub async fn feedback_create(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let viewer = auth_opt(&state, &headers);
    let kind_raw = s_val(&body, "kind").unwrap_or_else(|| "feature".into()).to_lowercase();
    let kind = if FEEDBACK_KINDS.contains(&kind_raw.as_str()) { kind_raw } else { "feature".into() };
    let title: String = s_val(&body, "title").unwrap_or_default().chars().take(120).collect();
    let text: String = body.get("body").and_then(|v| v.as_str()).unwrap_or("").trim().chars().take(4000).collect();
    if title.chars().count() < 3 {
        return Err(ApiError::bad("Judul masukan minimal 3 karakter.").keyed("err.feedback.title_min"));
    }
    if text.chars().count() < 5 {
        return Err(ApiError::bad("Deskripsi masukan minimal 5 karakter.").keyed("err.feedback.desc_min"));
    }
    let contact: String = s_val(&body, "contact").unwrap_or_default().chars().take(120).collect();
    let page: String = s_val(&body, "page").unwrap_or_default().chars().take(160).collect();
    let puzzle_id = s_val(&body, "puzzle_id");
    let source = s_val(&body, "source").unwrap_or_else(|| "app".into());
    let priority_raw = s_val(&body, "priority").unwrap_or_else(|| "normal".into());
    let priority = if FEEDBACK_PRIORITIES.contains(&priority_raw.as_str()) { priority_raw } else { "normal".into() };
    let at = now();
    let user_name = viewer.as_ref().map(|u| u.display_name.clone()).unwrap_or_else(|| "Anonim".into());
    let webhook_url = feedback_webhook_url();
    let webhook_configured = webhook_url.is_some();
    let delivery = FeedbackDelivery {
        configured: webhook_configured,
        status: if webhook_configured { "pending".into() } else { "skipped".into() },
        ..Default::default()
    };
    let (fb, owner_notified) = state.write(|st| -> (Feedback, bool) {
        let id = st.next_id("fb");
        let fb = Feedback {
            id,
            kind: kind.clone(),
            title: title.clone(),
            body: text.clone(),
            contact: contact.clone(),
            user_id: viewer.as_ref().map(|u| u.id.clone()),
            user_name: user_name.clone(),
            page: page.clone(),
            puzzle_id: puzzle_id.clone(),
            source: source.clone(),
            status: "new".into(),
            priority: priority.clone(),
            votes: vec![],
            owner_note: String::new(),
            seen_by_owner: false,
            archived: false,
            delivery,
            created_at: at,
            updated_at: at,
            resolved_at: None,
            history: vec![FeedbackEvent {
                at,
                status: "new".into(),
                priority: priority.clone(),
                note: String::new(),
                by: user_name.clone(),
            }],
        };
        st.feedback.push(fb.clone());
        if st.feedback.len() > 2000 {
            let excess = st.feedback.len() - 2000;
            st.feedback.drain(0..excess);
        }
        let owner_ids: Vec<String> = st.users.values().filter(|u| u.is_owner).map(|u| u.id.clone()).collect();
        let preview: String = text.chars().take(140).collect();
        for oid in &owner_ids {
            if let Some(owner) = st.users.get_mut(oid) {
                add_notification_keyed(owner, "feedback", "notif.feedback.new", json!({"title": title, "kind": kind, "name": fb.user_name, "preview": preview}), format!("Masukan baru: {}", title), format!("[{}] {} — {}", kind, fb.user_name, preview), at);
            }
        }
        (fb, !owner_ids.is_empty())
    });
    let public_view = feedback_view(&fb, None, false);
    state.broadcast(json!({"type": "feedback", "feedback": public_view, "owner": true}));
    let webhook_payload = feedback_webhook_payload(&fb);
    deliver_feedback_webhook(&state, &webhook_payload, webhook_url);
    let view = feedback_view(&fb, viewer.as_ref(), viewer.as_ref().map(|u| u.is_owner).unwrap_or(false));
    Ok(Json(json!({
        "feedback": view,
        "delivered": {"stored": true, "webhook": webhook_configured, "owner_notified": owner_notified},
        "github_url": public_view["github_url"],
    })))
}

pub async fn feedback_list(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Result<Json<Value>, ApiError> {
    let viewer = auth_opt(&state, &headers);
    let is_owner = viewer.as_ref().map(|u| u.is_owner).unwrap_or(false);
    let box_inbox = q.get("box").map(|b| b == "inbox").unwrap_or(false);
    if box_inbox && !is_owner {
        return Err(ApiError::forbidden("Hanya pemilik semesta yang dapat membuka kotak masuk.").keyed("err.owner.inbox_only"));
    }
    let kind = q.get("kind").cloned().filter(|k| !k.is_empty() && k != "all");
    let status = q.get("status").cloned().filter(|s| !s.is_empty() && s != "all");
    let mine = q.get("mine").map(|m| m == "1" || m == "true").unwrap_or(false);
    let search = q.get("q").map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());
    let sort = q.get("sort").cloned().unwrap_or_else(|| "new".into());
    let include_archived = is_owner && q.get("include_archived").map(|v| v == "1" || v == "true").unwrap_or(false);
    let v = state.read(|st| {
        let mut items: Vec<&Feedback> = st.feedback.iter().collect();
        if !include_archived {
            items.retain(|f| !f.archived);
        }
        if let Some(k) = &kind {
            items.retain(|f| &f.kind == k);
        }
        if let Some(s) = &status {
            items.retain(|f| &f.status == s);
        }
        if mine && !box_inbox {
            let uid = viewer.as_ref().map(|u| u.id.clone());
            items.retain(|f| f.user_id == uid);
        }
        if let Some(term) = &search {
            items.retain(|f| {
                f.title.to_lowercase().contains(term)
                    || f.body.to_lowercase().contains(term)
                    || f.user_name.to_lowercase().contains(term)
                    || f.owner_note.to_lowercase().contains(term)
            });
        }
        if sort == "votes" {
            items.sort_by(|a, b| b.votes.len().cmp(&a.votes.len()).then(b.created_at.cmp(&a.created_at)));
        } else {
            items.sort_by_key(|a| std::cmp::Reverse(a.created_at));
        }
        let rows: Vec<Value> = items.iter().map(|f| feedback_view(f, viewer.as_ref(), is_owner)).collect();
        json!({
            "items": rows,
            "counts": feedback_counts(st),
            "is_owner": is_owner,
            "owner_name": st.owner_id.as_ref().and_then(|id| st.users.get(id)).map(|u| u.display_name.clone()),
            "kinds": FEEDBACK_KINDS,
            "statuses": FEEDBACK_STATUSES,
            "priorities": FEEDBACK_PRIORITIES,
        })
    });
    Ok(Json(v))
}

pub async fn feedback_inbox(State(state): State<AppState>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let viewer = auth(&state, &headers)?;
    if !viewer.is_owner {
        return Err(ApiError::forbidden("Hanya pemilik semesta yang dapat membuka kotak masuk.").keyed("err.owner.inbox_only"));
    }
    let v = state.read(|st| {
        let mut items: Vec<&Feedback> = st.feedback.iter().filter(|f| !f.archived).collect();
        items.sort_by_key(|a| std::cmp::Reverse(a.created_at));
        let rows: Vec<Value> = items.iter().map(|f| feedback_view(f, Some(&viewer), true)).collect();
        json!({"items": rows, "counts": feedback_counts(st)})
    });
    Ok(Json(v))
}

pub async fn feedback_seen_all(State(state): State<AppState>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya pemilik semesta yang dapat menandai kotak masuk.").keyed("err.owner.inbox_mark"));
    }
    let at = now();
    let out = state.write(|st| -> Value {
        let mut changed = 0usize;
        for f in st.feedback.iter_mut() {
            if !f.seen_by_owner {
                f.seen_by_owner = true;
                f.updated_at = at;
                changed += 1;
            }
        }
        json!({"changed": changed, "counts": feedback_counts(st)})
    });
    state.broadcast(json!({"type": "feedback", "refresh": true, "owner": false}));
    Ok(Json(out))
}

pub async fn feedback_vote(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    let (view, public_view) = state.write(|st| -> Result<(Value, Value), ApiError> {
        let f = st.feedback.iter_mut().find(|f| f.id == id).ok_or_else(|| ApiError::not_found("Masukan tidak ditemukan.").keyed("err.feedback.not_found"))?;
        if let Some(pos) = f.votes.iter().position(|v| v == &u.id) {
            f.votes.remove(pos);
        } else {
            f.votes.push(u.id.clone());
        }
        f.updated_at = now();
        let view = feedback_view(f, Some(&u), u.is_owner);
        let public_view = feedback_view(f, None, false);
        Ok((view, public_view))
    })?;
    state.broadcast(json!({"type": "feedback", "feedback": public_view, "owner": false}));
    Ok(Json(json!({"feedback": view})))
}

fn feedback_status_label(status: &str) -> &'static str {
    match status {
        "new" => "Baru",
        "triaged" => "Ditriase",
        "planned" => "Direncanakan",
        "in_progress" => "Sedang dikerjakan",
        "fixed" => "Diperbaiki",
        "closed" => "Ditutup",
        "declined" => "Ditolak",
        _ => "Baru",
    }
}

fn feedback_priority_label(priority: &str) -> &'static str {
    match priority {
        "low" => "Rendah",
        "normal" => "Normal",
        "high" => "Tinggi",
        "critical" => "Kritis",
        _ => "Normal",
    }
}

struct FeedbackChange {
    changed: bool,
    status_changed: bool,
    note_changed: bool,
}

fn apply_feedback_update(
    f: &mut Feedback,
    status: Option<&str>,
    priority: Option<&str>,
    owner_note: Option<&str>,
    seen_by_owner: Option<bool>,
    by: &str,
    at: i64,
) -> FeedbackChange {
    let old_status = f.status.clone();
    let old_priority = f.priority.clone();
    let old_note = f.owner_note.clone();
    if let Some(s) = status {
        f.status = s.to_string();
    }
    if let Some(p) = priority {
        f.priority = p.to_string();
    }
    if let Some(n) = owner_note {
        f.owner_note = n.chars().take(1000).collect();
    }
    f.seen_by_owner = seen_by_owner.unwrap_or(true);
    if f.status != old_status {
        f.resolved_at = if matches!(f.status.as_str(), "fixed" | "closed" | "declined") { Some(at) } else { None };
    }
    let status_changed = f.status != old_status;
    let priority_changed = f.priority != old_priority;
    let note_changed = f.owner_note != old_note;
    let changed = status_changed || priority_changed || note_changed;
    if changed {
        f.history.push(FeedbackEvent {
            at,
            status: f.status.clone(),
            priority: f.priority.clone(),
            note: f.owner_note.clone(),
            by: by.to_string(),
        });
        if f.history.len() > 50 {
            let excess = f.history.len() - 50;
            f.history.drain(0..excess);
        }
    }
    f.updated_at = at;
    FeedbackChange { changed, status_changed, note_changed }
}

fn feedback_update_notification(f: &Feedback, change: &FeedbackChange) -> String {
    if change.status_changed || change.note_changed {
        let status_label = feedback_status_label(&f.status);
        if f.owner_note.is_empty() {
            format!("Status masukan kamu sekarang: {}.", status_label)
        } else {
            format!("Status: {}. Catatan pemilik: {}", status_label, f.owner_note)
        }
    } else {
        format!("Prioritas masukan kamu sekarang: {}.", feedback_priority_label(&f.priority))
    }
}

pub async fn feedback_patch(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya pemilik semesta yang dapat mengubah status masukan.").keyed("err.owner.status_only"));
    }
    let status = s_val(&body, "status");
    if let Some(s) = &status {
        if !FEEDBACK_STATUSES.contains(&s.as_str()) {
            return Err(ApiError::bad("Status masukan tidak dikenal.").keyed("err.feedback.status_unknown"));
        }
    }
    let priority = s_val(&body, "priority");
    if let Some(p) = &priority {
        if !FEEDBACK_PRIORITIES.contains(&p.as_str()) {
            return Err(ApiError::bad("Prioritas masukan tidak dikenal.").keyed("err.feedback.priority_unknown"));
        }
    }
    let owner_note = body.get("owner_note").and_then(|v| v.as_str()).map(|s| s.to_string());
    let seen_by_owner = body.get("seen_by_owner").and_then(|v| v.as_bool());
    let at = now();
    let (view, public_view) = state.write(|st| -> Result<(Value, Value), ApiError> {
        let (view, public_view, submitter, title, body_text) = {
            let f = st.feedback.iter_mut().find(|f| f.id == id).ok_or_else(|| ApiError::not_found("Masukan tidak ditemukan.").keyed("err.feedback.not_found"))?;
            let change = apply_feedback_update(
                f,
                status.as_deref(),
                priority.as_deref(),
                owner_note.as_deref(),
                seen_by_owner,
                &u.display_name,
                at,
            );
            let submitter = if change.changed { f.user_id.clone() } else { None };
            let body_text = if change.changed { Some(feedback_update_notification(f, &change)) } else { None };
            let view = feedback_view(f, Some(&u), true);
            let public_view = feedback_view(f, None, false);
            (view, public_view, submitter, f.title.clone(), body_text)
        };
        if let (Some(uid), Some(body_text)) = (submitter, body_text) {
            if let Some(user) = st.users.get_mut(&uid) {
                add_notification_keyed(user, "feedback", "notif.feedback.reply", json!({"title": title}), format!("Masukan kamu: {}", title), body_text, at);
            }
        }
        Ok((view, public_view))
    })?;
    state.broadcast(json!({"type": "feedback", "feedback": public_view, "owner": false}));
    Ok(Json(json!({"feedback": view})))
}


pub async fn feedback_webhook_retry(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya pemilik semesta yang dapat mengirim ulang webhook.").keyed("err.owner.webhook_resend"));
    }
    retry_feedback_webhook(&state, &u, &id, feedback_webhook_url())
}

pub(crate) fn retry_feedback_webhook(state: &AppState, viewer: &User, id: &str, url: Option<String>) -> Result<Json<Value>, ApiError> {
    let url = url.ok_or_else(|| ApiError::bad("Webhook belum dikonfigurasi (RUBHYSANT_FEEDBACK_WEBHOOK kosong).").keyed("err.owner.webhook_missing"))?;
    let (fb, view) = state.write(|st| -> Result<(Feedback, Value), ApiError> {
        let f = st.feedback.iter_mut().find(|f| f.id == id).ok_or_else(|| ApiError::not_found("Masukan tidak ditemukan.").keyed("err.feedback.not_found"))?;
        if f.delivery.status == "pending" {
            return Err(ApiError::bad("Webhook untuk masukan ini sedang dikirim.").keyed("err.owner.webhook_in_flight"));
        }
        let history = std::mem::take(&mut f.delivery.history);
        f.delivery = FeedbackDelivery { configured: true, status: "pending".into(), history, ..Default::default() };
        let fb = f.clone();
        let view = feedback_view(f, Some(viewer), true);
        Ok((fb, view))
    })?;
    state.broadcast(json!({"type": "feedback", "refresh": true, "owner": false}));
    deliver_feedback_webhook(state, &feedback_webhook_payload(&fb), Some(url));
    Ok(Json(json!({"feedback": view, "queued": true})))
}

pub async fn feedback_bulk(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<Value>) -> Result<Json<Value>, ApiError> {
    let u = auth(&state, &headers)?;
    if !u.is_owner {
        return Err(ApiError::forbidden("Hanya pemilik semesta yang dapat mengubah status masukan.").keyed("err.owner.status_only"));
    }
    let ids: HashSet<String> = body
        .get("ids")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    if ids.is_empty() {
        return Err(ApiError::bad("Pilih minimal satu masukan.").keyed("err.feedback.select_one"));
    }
    let status = s_val(&body, "status");
    if let Some(s) = &status {
        if !FEEDBACK_STATUSES.contains(&s.as_str()) {
            return Err(ApiError::bad("Status masukan tidak dikenal.").keyed("err.feedback.status_unknown"));
        }
    }
    let priority = s_val(&body, "priority");
    if let Some(p) = &priority {
        if !FEEDBACK_PRIORITIES.contains(&p.as_str()) {
            return Err(ApiError::bad("Prioritas masukan tidak dikenal.").keyed("err.feedback.priority_unknown"));
        }
    }
    let owner_note = body.get("owner_note").and_then(|v| v.as_str()).map(|s| s.trim().to_string());
    let archived = body.get("archived").and_then(|v| v.as_bool());
    if status.is_none() && priority.is_none() && owner_note.is_none() && archived.is_none() {
        return Err(ApiError::bad("Pilih status, prioritas, catatan, atau arsip yang ingin diubah.").keyed("err.feedback.nothing_to_change"));
    }
    let at = now();
    let out = state.write(|st| -> Value {
        let mut matched = 0usize;
        let mut updated = 0usize;
        let mut items: Vec<Value> = vec![];
        let mut notifications: Vec<(String, String, String)> = vec![];
        for f in st.feedback.iter_mut() {
            if !ids.contains(&f.id) {
                continue;
            }
            matched += 1;
            let change = apply_feedback_update(
                f,
                status.as_deref(),
                priority.as_deref(),
                owner_note.as_deref(),
                None,
                &u.display_name,
                at,
            );
            let mut archived_changed = false;
            if let Some(a) = archived {
                if f.archived != a {
                    f.archived = a;
                    f.updated_at = at;
                    archived_changed = true;
                }
            }
            if change.changed || archived_changed {
                updated += 1;
                if change.changed {
                    if let Some(uid) = f.user_id.clone() {
                        notifications.push((uid, f.title.clone(), feedback_update_notification(f, &change)));
                    }
                }
                items.push(feedback_view(f, Some(&u), true));
            }
        }
        for (uid, title, body_text) in notifications {
            if let Some(user) = st.users.get_mut(&uid) {
                add_notification_keyed(user, "feedback", "notif.feedback.reply", json!({"title": title}), format!("Masukan kamu: {}", title), body_text, at);
            }
        }
        json!({
            "matched": matched,
            "updated": updated,
            "items": items,
            "counts": feedback_counts(st),
        })
    });
    if out["updated"].as_u64().unwrap_or(0) > 0 {
        state.broadcast(json!({"type": "feedback", "refresh": true, "owner": false}));
    }
    Ok(Json(out))
}
