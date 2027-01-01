//! RUBHYSANT universe server: Axum HTTP + WebSocket API, persistent world
//! state, seeded Archivists, marketplace, community, studio, events and live
//! race rooms. Also serves the embedded web client.

pub mod api;
pub mod manager;
pub mod model;
pub mod seed;
pub mod ws;

use axum::{
    body::Body,
    extract::{Request, State},
    http::{header, HeaderValue, Method, StatusCode, Uri},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use include_dir::{include_dir, Dir};
use model::*;
use rubhysant_core::{
    achievements_ref, catalog, catalog_ref, seed_from, trials_ref, MosaicTopology, Puzzle, PuzzleDef, PuzzleKind,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::sync::broadcast;

static WEB: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/../../web");
pub static DOCS: Dir<'static> = include_dir!("$CARGO_MANIFEST_DIR/../../docs");

pub const DEFAULT_PALETTE: [&str; 20] = [
    "#ff8a3d", "#ff3b5c", "#ffd23f", "#f4f7ff", "#2f7bff", "#35e07a", "#22d3ee", "#ff4fd8", "#a78bfa", "#c6ff4a",
    "#ff9ecb", "#7dd3fc", "#fca5a5", "#fde68a", "#86efac", "#93c5fd", "#d8b4fe", "#f0abfc", "#5eead4", "#fb923c",
];

pub fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Millisecond wall clock used for sub-second elapsed clamps on sessions and rooms.
pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Server-observed elapsed time in milliseconds. Prefers the millisecond start
/// when present and falls back to the legacy second timestamp for old state.
///
/// Both readings come from the same instant (`at` seconds plus the matching
/// `at_ms`), never from a live clock read inside this helper. The old version
/// mixed them - the millisecond branch called `now_ms()` while the second
/// branch used the caller's `at` - and took the larger of the two, so the
/// second-granular path (which overstates by up to 999 ms) could win. A state
/// file with a backdated second timestamp, or a clock that crossed a second
/// boundary between the start and the finish, therefore handed the finish a
/// stall window of two seconds it never had. Tests saw it as a flaky clamp.
pub fn elapsed_since_ms(started_at: i64, started_at_ms: i64, at: i64, at_ms: i64) -> u64 {
    if started_at_ms > 0 {
        (at_ms - started_at_ms).max(0) as u64
    } else {
        ((at - started_at).max(0) as u64) * 1000
    }
}

pub fn today_utc(ts: i64) -> String {
    let dt = time::OffsetDateTime::from_unix_timestamp(ts).unwrap_or(time::OffsetDateTime::UNIX_EPOCH);
    format!("{:04}-{:02}-{:02}", dt.year(), u8::from(dt.month()), dt.day())
}

/// A UTC day string (`YYYY-MM-DD`) as a day number, so runs of consecutive days
/// can be counted without a calendar dependency at the call sites.
fn day_number(date: &str) -> Option<i64> {
    let mut parts = date.split('-');
    let y: i32 = parts.next()?.parse().ok()?;
    let m: u8 = parts.next()?.parse().ok()?;
    let d: u8 = parts.next()?.parse().ok()?;
    time::Date::from_calendar_date(y, time::Month::try_from(m).ok()?, d)
        .ok()
        .map(|dt| dt.to_julian_day() as i64)
}

/// The two numbers a daily ritual is made of: how many UTC days in a row this
/// player has cleared the daily board, and the longest run they ever built.
///
/// `User.daily` is written only by a clean, server-watched daily clear, so its
/// keys are exactly the days that count. Today stays open until UTC midnight,
/// so a run that ended yesterday is a live streak - the count starts at
/// yesterday while today is still unplayed - and a broken streak still shows
/// `best`, how far the player got. Nothing here pays anything: it is the number
/// the player earned, read back to them.
pub fn daily_streak(u: &User, at: i64) -> (u32, u32) {
    let today = today_utc(at);
    let mut current = 0u32;
    let mut offset: i64 = if u.daily.contains_key(&today) { 0 } else { 1 };
    while offset < 5000 && u.daily.contains_key(&today_utc(at - offset * 86_400)) {
        current += 1;
        offset += 1;
    }
    let mut days: Vec<i64> = u.daily.keys().filter_map(|d| day_number(d)).collect();
    days.sort_unstable();
    let (mut best, mut run, mut prev) = (0u32, 0u32, None::<i64>);
    for d in days {
        run = match prev {
            Some(p) if d == p + 1 => run + 1,
            _ => 1,
        };
        if run > best {
            best = run;
        }
        prev = Some(d);
    }
    (current, best.max(current))
}

pub fn iso(ts: i64) -> String {
    let dt = time::OffsetDateTime::from_unix_timestamp(ts).unwrap_or(time::OffsetDateTime::UNIX_EPOCH);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        dt.year(),
        u8::from(dt.month()),
        dt.day(),
        dt.hour(),
        dt.minute(),
        dt.second()
    )
}

pub fn daily_puzzle(date: &str) -> PuzzleDef {
    let defs = catalog();
    let pool: Vec<&PuzzleDef> = defs.iter().filter(|d| (2..=8).contains(&d.difficulty)).collect();
    let idx = (seed_from(&["daily-puzzle", date]) % pool.len() as u64) as usize;
    pool[idx].clone()
}

pub fn xp_for_level(level: u32) -> u64 {
    if level <= 1 {
        0
    } else {
        120u64 * (level as u64 - 1) * (level as u64 - 1)
    }
}

pub fn level_for(xp: u64) -> u32 {
    let mut l = 1u32;
    while xp_for_level(l + 1) <= xp && l < 200 {
        l += 1;
    }
    l
}

pub fn rank_for(level: u32) -> &'static str {
    match level {
        0..=2 => "Pengembara",
        3..=5 => "Penjelajah",
        6..=9 => "Arsitek Dimensi",
        10..=14 => "Penjaga Prisma",
        15..=19 => "Arsiparis",
        _ => "Legenda Semesta",
    }
}

/// The rank title as a language-neutral key. `rank_for` keeps the Indonesian
/// sentence as the stored fallback; the web client renders the key through
/// `rankText()` so the title follows the language toggle.
pub fn rank_key_for(level: u32) -> &'static str {
    match level {
        0..=2 => "rank.wanderer",
        3..=5 => "rank.explorer",
        6..=9 => "rank.architect",
        10..=14 => "rank.guardian",
        15..=19 => "rank.archivist",
        _ => "rank.legend",
    }
}

fn hsl_hex(h: f64, s: f64, l: f64) -> String {
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let hp = (h.rem_euclid(360.0)) / 60.0;
    let x = c * (1.0 - (hp % 2.0 - 1.0).abs());
    let (r, g, b) = match hp as u32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    let m = l - c / 2.0;
    let to = |v: f64| ((v + m) * 255.0).round() as u8;
    format!("#{:02x}{:02x}{:02x}", to(r), to(g), to(b))
}

pub fn palette_for(def: &PuzzleDef) -> Vec<String> {
    match &def.kind {
        PuzzleKind::Mosaic { size, .. } => {
            let n = *size as usize;
            let mut out = Vec::with_capacity(n * n);
            for y in 0..n {
                for x in 0..n {
                    let h = (x as f64 / n as f64) * 300.0 + (y as f64 / n as f64) * 60.0;
                    out.push(hsl_hex(h, 0.78, 0.62));
                }
            }
            out
        }
        _ => DEFAULT_PALETTE.iter().map(|s| s.to_string()).collect(),
    }
}

pub fn enrich_puzzle(def: &PuzzleDef) -> Value {
    let p = Puzzle::new(def.kind.clone()).expect("catalog puzzle");
    let mut v = serde_json::to_value(def).expect("puzzle def serializes");
    v["sticker_count"] = json!(p.sticker_count);
    v["dims"] = json!(p.dims);
    v["topology"] = json!(match p.topology {
        MosaicTopology::Plane => "plane",
        MosaicTopology::Torus => "torus",
        MosaicTopology::Klein => "klein",
    });
    v["cubies"] = json!(match &def.kind {
        PuzzleKind::Hypercube { dims } => dims.iter().map(|&d| d as usize).product::<usize>(),
        PuzzleKind::Torus { dim, size } => (*size as usize).pow(*dim as u32),
        PuzzleKind::Mosaic { size, .. } => *size as usize * *size as usize,
    });
    v
}

pub fn public_user(u: &User) -> Value {
    let level = level_for(u.xp);
    let next = xp_for_level(level + 1);
    json!({
        "id": u.id,
        "username": u.username,
        "display_name": u.display_name,
        "title": u.title,
        "title_key": u.title_key,
        "bio": u.bio,
        "is_guest": u.is_guest,
        "simulated": u.simulated,
        "is_owner": u.is_owner,
        "xp": u.xp,
        "level": level,
        "rank": rank_for(level),
        "rank_key": rank_key_for(level),
        "xp_to_next": next.saturating_sub(u.xp),
        "xp_for_next": next,
        "credits": u.credits,
        "season_xp": u.season_xp,
        "created_at": u.created_at,
        "last_seen": u.last_seen,
        "inventory": u.inventory,
        "equipped": u.equipped,
        "progress": u.progress,
        "achievements": u.achievements,
        "stats": u.stats,
        "season_claimed": u.season_claimed,
        "event_progress": u.event_progress,
        "daily": u.daily,
        "notifications": u.notifications,
    })
}

pub fn add_notification(u: &mut User, kind: &str, title: impl Into<String>, body: impl Into<String>, at: i64) {
    add_notification_keyed(u, kind, "", Value::Null, title, body, at);
}

/// A notification whose text the client renders in the player's language.
/// `key` names the title string (`notif.*` in web/js/i18n.js) and the body is
/// `key + ".body"`; `vars` carries the numbers the sentence is built from, and
/// `title`/`body` stay as the Indonesian fallback for old clients and exports.
pub fn add_notification_keyed(
    u: &mut User,
    kind: &str,
    key: &str,
    vars: Value,
    title: impl Into<String>,
    body: impl Into<String>,
    at: i64,
) {
    u.notifications.insert(
        0,
        Notification {
            id: format!("ntf_{}_{}", at, u.notifications.len()),
            kind: kind.into(),
            key: key.to_string(),
            vars,
            title: title.into(),
            body: body.into(),
            created_at: at,
            read: false,
        },
    );
    u.notifications.truncate(40);
}

/// One pending notification a completion wants to announce: the text it has
/// always carried plus the key and vars the client translates instead.
#[derive(Clone, Debug)]
pub struct Note {
    pub kind: String,
    pub key: String,
    pub vars: Value,
    pub title: String,
    pub body: String,
}

impl Note {
    pub fn new(kind: &str, key: &str, vars: Value, title: impl Into<String>, body: impl Into<String>) -> Note {
        Note { kind: kind.into(), key: key.into(), vars, title: title.into(), body: body.into() }
    }
}

/// Evaluate every achievement condition for `u` and return newly unlocked ones.
pub fn evaluate_achievements(st: &UniverseState, u: &mut User, at: i64) -> Vec<rubhysant_core::AchievementDef> {
    let defs = catalog_ref();
    let trs = trials_ref();
    let mut unlocked: Vec<rubhysant_core::AchievementDef> = Vec::new();
    let has = |u: &User, id: &str| u.achievements.iter().any(|a| a == id);
    let dim_of = |id: &str| defs.iter().find(|d| d.id == id).map(|d| d.dim).unwrap_or(0);
    let family_of = |id: &str| defs.iter().find(|d| d.id == id).map(|d| d.family.clone()).unwrap_or_default();
    let mut want: Vec<&str> = Vec::new();
    if u.stats.solves >= 1 {
        want.push("first-light");
    }
    if u.stats.best.contains_key("mosaic-4") {
        want.push("mosaic-master");
    }
    if u.stats.best.contains_key("cube-3") {
        want.push("cube-cartographer");
    }
    if u.stats.best.get("cube-3").map(|&t| t <= 30_000).unwrap_or(false) {
        want.push("speed-of-thought");
    }
    if u.stats.best.keys().any(|k| dim_of(k) == 4) {
        want.push("fourth-dimension");
    }
    if u.stats.best.keys().any(|k| dim_of(k) >= 5) {
        want.push("fifth-dimension");
    }
    if u.stats.best.keys().any(|k| dim_of(k) >= 7) {
        want.push("unreachable");
    }
    if u.stats.best.keys().any(|k| k.contains("klein")) {
        want.push("klein-knot");
    }
    if u.stats.best.keys().any(|k| k.contains("torus")) {
        want.push("torus-walker");
    }
    if u.stats.best.keys().filter(|k| family_of(k) == "cuboid").count() >= 3 {
        want.push("cuboid-king");
    }
    if u.stats.solves >= 25 {
        want.push("marathon");
    }
    if st.market.iter().any(|i| i.creator_id == u.id) {
        want.push("curator");
    }
    if st.expeditions.iter().any(|e| e.author_id == u.id) {
        want.push("architect");
    }
    if st.posts.iter().any(|p| p.author_id == u.id) {
        want.push("voice");
    }
    if u.event_progress.values().any(|ep| !ep.completed.is_empty()) {
        want.push("seasoned");
    }
    if u.inventory.len() >= 5 {
        want.push("collector");
    }
    if trs.iter().filter(|t| t.act == 1).all(|t| u.progress.contains_key(&t.id)) {
        want.push("dawn-passed");
    }
    if trs.iter().filter(|t| t.act == 3).all(|t| u.progress.contains_key(&t.id)) {
        want.push("gate-opened");
    }
    for id in want {
        if has(u, id) {
            continue;
        }
        if let Some(def) = achievements_ref().iter().find(|a| a.id == id).cloned() {
            u.achievements.push(def.id.clone());
            u.xp += def.xp as u64;
            u.season_xp += def.xp as u64;
            add_notification_keyed(
                u,
                "achievement",
                "notif.achievement",
                json!({"ach": def.id, "name": def.name, "desc": def.desc, "xp": def.xp}),
                format!("Pencapaian: {}", def.name),
                &def.desc,
                at,
            );
            unlocked.push(def);
        }
    }
    unlocked
}

#[derive(Clone)]
pub struct AppState {
    pub inner: Arc<Inner>,
}

pub struct Inner {
    pub data: Mutex<UniverseState>,
    pub data_dir: Option<PathBuf>,
    pub hub: broadcast::Sender<Value>,
    pub web_dir: Option<PathBuf>,
    pub dirty: AtomicBool,
    pub solutions: Mutex<HashMap<String, Vec<String>>>,
    pub catalog_json: OnceLock<String>,
}

fn write_state_file(dir: &Option<PathBuf>, st: &UniverseState) {
    let Some(dir) = dir else { return };
    let _ = std::fs::create_dir_all(dir);
    if let Ok(json) = serde_json::to_string(st) {
        let tmp = dir.join("universe.json.tmp");
        let path = dir.join("universe.json");
        if std::fs::write(&tmp, json).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

impl Drop for Inner {
    fn drop(&mut self) {
        if self.data_dir.is_some() {
            let guard = self.data.lock().unwrap_or_else(|e| e.into_inner());
            write_state_file(&self.data_dir, &guard);
        }
    }
}

/// The owner is the first registered (non-guest, non-simulated) explorer, or
/// the username named by the RUBHYSANT_OWNER environment variable.
pub fn ensure_owner(st: &mut UniverseState) {
    if let Ok(name) = std::env::var("RUBHYSANT_OWNER") {
        let name = name.trim().to_lowercase();
        if !name.is_empty() {
            if let Some(uid) = st.usernames.get(&name).cloned() {
                st.owner_id = Some(uid.clone());
                for u in st.users.values_mut() {
                    u.is_owner = u.id == uid;
                }
                return;
            }
        }
    }
    let valid = st.owner_id.as_ref().and_then(|id| st.users.get(id)).map(|u| !u.simulated && !u.is_guest).unwrap_or(false);
    if !valid {
        let candidate = st
            .users
            .values()
            .filter(|u| !u.simulated && !u.is_guest)
            .min_by_key(|u| (u.created_at, u.id.clone()))
            .map(|u| u.id.clone());
        st.owner_id = candidate;
    }
    let owner = st.owner_id.clone();
    for u in st.users.values_mut() {
        u.is_owner = Some(&u.id) == owner.as_ref();
    }
}

pub fn feedback_webhook_url() -> Option<String> {
    std::env::var("RUBHYSANT_FEEDBACK_WEBHOOK")
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

pub fn feedback_webhook_configured() -> bool {
    feedback_webhook_url().is_some()
}

fn http_post_plain_status(url: &str, body: &str) -> Option<u16> {
    use std::io::{Read, Write as _};
    let rest = url.strip_prefix("http://")?;
    let (host_port, path) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/"),
    };
    let addr = if host_port.contains(':') { host_port.to_string() } else { format!("{}:80", host_port) };
    let sock = addr.parse::<std::net::SocketAddr>().ok()?;
    let mut stream = std::net::TcpStream::connect_timeout(&sock, std::time::Duration::from_secs(5)).ok()?;
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
    let req = format!(
        "POST {} HTTP/1.1\r\nHost: {}\r\nUser-Agent: RUBHYSANT/0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        path,
        host_port,
        body.len(),
        body
    );
    stream.write_all(req.as_bytes()).ok()?;
    let mut buf = [0u8; 128];
    let n = stream.read(&mut buf).ok()?;
    let head = String::from_utf8_lossy(&buf[..n]);
    head.lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|code| code.parse::<u16>().ok())
}

#[cfg(test)]
fn http_post_plain(url: &str, body: &str) -> bool {
    http_post_plain_status(url, body).map(|s| (200..300).contains(&s)).unwrap_or(false)
}

fn post_webhook_once(url: &str, body: &str) -> (bool, Option<u16>) {
    if url.starts_with("http://") {
        let status = http_post_plain_status(url, body);
        return (status.map(|s| (200..300).contains(&s)).unwrap_or(false), status);
    }
    let mut child = match Command::new("curl")
        .args([
            "-sS",
            "-m",
            "10",
            "-o",
            "/dev/null",
            "-w",
            "%{http_code}",
            "-X",
            "POST",
            "-H",
            "Content-Type: application/json",
            "-H",
            "User-Agent: RUBHYSANT/0.1",
            "--data-binary",
            "@-",
            url,
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(c) => c,
        Err(_) => return (false, None),
    };
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(body.as_bytes());
    }
    let Ok(out) = child.wait_with_output() else { return (false, None) };
    let status = String::from_utf8_lossy(&out.stdout).trim().parse::<u16>().ok().filter(|&s| s > 0);
    let ok = out.status.success() && status.map(|s| (200..300).contains(&s)).unwrap_or(false);
    (ok, status)
}

fn run_webhook_attempts(url: &str, body: &str, max_attempts: u32, backoff_ms: u64) -> (bool, u32, Option<u16>) {
    let mut attempts = 0u32;
    let mut last_status = None;
    for attempt in 0..max_attempts {
        attempts = attempt + 1;
        let (ok, status) = post_webhook_once(url, body);
        if status.is_some() {
            last_status = status;
        }
        if ok {
            return (true, attempts, status);
        }
        if attempt + 1 < max_attempts && backoff_ms > 0 {
            std::thread::sleep(std::time::Duration::from_millis(backoff_ms * (attempt as u64 + 1)));
        }
    }
    (false, attempts, last_status)
}

/// Push a feedback payload to the configured webhook (Discord, Slack, ntfy or
/// any generic JSON endpoint). Runs on a detached thread so the HTTP request
/// never slows down the submitter, persists the delivery outcome on the
/// feedback item and refreshes open inboxes once the attempt finishes.
pub fn deliver_feedback_webhook(state: &AppState, feedback: &Value, url: Option<String>) {
    let Some(url) = url else { return };
    let title = feedback.get("title").and_then(|v| v.as_str()).unwrap_or("Feedback");
    let kind = feedback.get("kind").and_then(|v| v.as_str()).unwrap_or("feature");
    let body = feedback.get("body").and_then(|v| v.as_str()).unwrap_or("");
    let author = feedback.get("user_name").and_then(|v| v.as_str()).unwrap_or("Anonim");
    let contact = feedback.get("contact").and_then(|v| v.as_str()).unwrap_or("");
    let page = feedback.get("page").and_then(|v| v.as_str()).unwrap_or("");
    let id = feedback.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let text = format!(
        "RUBHYSANT feedback [{kind}] {title}\nDari: {author}{}\nHalaman: {page}\n\n{body}",
        if contact.is_empty() { String::new() } else { format!(" ({contact})") }
    );
    let payload = if url.contains("discord.com") || url.contains("discordapp.com") {
        json!({ "content": text.chars().take(1900).collect::<String>(), "feedback": feedback })
    } else if url.contains("hooks.slack.com") {
        json!({ "text": text, "feedback": feedback })
    } else if url.contains("ntfy.sh") || url.contains("/ntfy") {
        json!({ "title": format!("RUBHYSANT · {kind}"), "message": text, "feedback": feedback })
    } else {
        json!({ "text": text, "content": text, "message": text, "feedback": feedback })
    };
    let body = payload.to_string();
    let state = state.clone();
    std::thread::spawn(move || {
        let (ok, attempts, http_status) = run_webhook_attempts(&url, &body, 3, 500);
        let at = now();
        state.write(|st| {
            if let Some(f) = st.feedback.iter_mut().find(|f| f.id == id) {
                record_feedback_delivery(&mut f.delivery, ok, attempts, http_status, at);
            }
        });
        state.broadcast(json!({"type": "feedback", "refresh": true, "owner": false}));
    });
}

fn record_feedback_delivery(
    delivery: &mut FeedbackDelivery,
    ok: bool,
    attempts: u32,
    http_status: Option<u16>,
    at: i64,
) {
    delivery.configured = true;
    delivery.status = if ok { "delivered".into() } else { "failed".into() };
    delivery.attempts = attempts;
    delivery.http_status = http_status;
    delivery.last_attempt_at = Some(at);
    delivery.delivered_at = if ok { Some(at) } else { None };
    delivery.history.push(FeedbackDeliveryAttempt {
        at,
        status: delivery.status.clone(),
        attempts,
        http_status,
    });
    if delivery.history.len() > 10 {
        let excess = delivery.history.len() - 10;
        delivery.history.drain(0..excess);
    }
}

/// Bring an older universe.json up to the current schema. The existing file is
/// copied to `universe.json.bak-v<old>` before any write so a downgrade or
/// interrupted upgrade never loses user data.
pub fn migrate_state(st: &mut UniverseState, data_dir: Option<&PathBuf>) {
    let old = if st.schema_version == 0 { 1 } else { st.schema_version };
    if old < model::SCHEMA_VERSION {
        if let Some(dir) = data_dir {
            let src = dir.join("universe.json");
            if src.exists() {
                let _ = std::fs::copy(&src, dir.join(format!("universe.json.bak-v{old}")));
            }
        }
        st.schema_version = model::SCHEMA_VERSION;
    }
    // The Archivists' archived chat lines were stored as bare Indonesian
    // sentences, so a universe.json written before this cycle shows them in
    // Indonesian even in English mode. Give the five seeded lines their
    // `chat.seed.*` key; anything a player typed keeps `key: ""`.
    for m in st.chat.iter_mut() {
        if m.key.is_empty() {
            if let Some(key) = seed::seed_chat_key(&m.body) {
                m.key = key.to_string();
            }
        }
        if m.title_key.is_empty() {
            if let Some(key) = seed::seed_title_key(&m.title) {
                m.title_key = key.to_string();
            }
        }
    }
    // The Archivists' role titles were stored as bare Indonesian strings, so a
    // universe.json written before this cycle still shows them in Indonesian in
    // English mode. Give the simulated residents their `bot.title.*` key; a
    // title a player typed keeps `title_key: ""` and is shown as written.
    for u in st.users.values_mut() {
        if u.simulated && u.title_key.is_empty() {
            if let Some(key) = seed::seed_title_key(&u.title) {
                u.title_key = key.to_string();
            }
        }
    }
}

impl AppState {
    pub fn new(data_dir: Option<PathBuf>, seed_if_empty: bool) -> Self {
        let at = now();
        let loaded = data_dir.as_ref().and_then(|dir| {
            let path = dir.join("universe.json");
            std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str::<UniverseState>(&s).ok())
        });
        let mut st = match loaded {
            Some(s) if !s.users.is_empty() => s,
            _ if seed_if_empty => seed::seed_state(at),
            _ => UniverseState { created_at: at, ..Default::default() },
        };
        migrate_state(&mut st, data_dir.as_ref());
        ensure_owner(&mut st);
        // A universe that keeps running still gets an official board each UTC
        // week; the three seeded events all end inside ten days of the seed.
        if !st.users.is_empty() {
            seed::ensure_weekly_event(&mut st, at);
        }
        let (hub, _) = broadcast::channel(512);
        let web_dir = std::env::var("RUBHYSANT_WEB_DIR").ok().map(PathBuf::from).filter(|p| p.exists());
        let state = Self {
            inner: Arc::new(Inner {
                data: Mutex::new(st),
                data_dir,
                hub,
                web_dir,
                dirty: AtomicBool::new(false),
                solutions: Mutex::new(HashMap::new()),
                catalog_json: OnceLock::new(),
            }),
        };
        state.save_current();
        if state.inner.data_dir.is_some() {
            let weak = Arc::downgrade(&state.inner);
            let _ = std::thread::Builder::new().name("rubhysant-persist".into()).spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_millis(600));
                let Some(inner) = weak.upgrade() else { break };
                if inner.dirty.swap(false, Ordering::SeqCst) {
                    let guard = inner.data.lock().unwrap_or_else(|e| e.into_inner());
                    write_state_file(&inner.data_dir, &guard);
                }
            });
        }
        state
    }

    /// Whether a write has happened since the persist thread last saved the
    /// state file. Reads that change nothing must leave this false.
    pub fn is_dirty(&self) -> bool {
        self.inner.dirty.load(Ordering::SeqCst)
    }

    pub fn read<R>(&self, f: impl FnOnce(&UniverseState) -> R) -> R {
        let guard = self.inner.data.lock().unwrap_or_else(|e| e.into_inner());
        f(&guard)
    }

    pub fn write<R>(&self, f: impl FnOnce(&mut UniverseState) -> R) -> R {
        let mut guard = self.inner.data.lock().unwrap_or_else(|e| e.into_inner());
        let out = f(&mut guard);
        if self.inner.data_dir.is_some() {
            self.inner.dirty.store(true, Ordering::SeqCst);
        }
        out
    }

    pub fn save_current(&self) {
        let guard = self.inner.data.lock().unwrap_or_else(|e| e.into_inner());
        write_state_file(&self.inner.data_dir, &guard);
        self.inner.dirty.store(false, Ordering::SeqCst);
    }

    pub fn flush(&self) {
        self.save_current();
    }

    pub fn broadcast(&self, v: Value) {
        let _ = self.inner.hub.send(v);
    }

    pub fn subscribe(&self) -> broadcast::Receiver<Value> {
        self.inner.hub.subscribe()
    }
}

pub struct ApiError {
    pub status: StatusCode,
    pub message: String,
    /// Language-neutral key for the message: the client renders `error_key`
    /// with t(key) so an error toast follows the language toggle, while
    /// `error` stays the Indonesian sentence and the fallback for a client that
    /// does not know the key. `None` on the messages that are built from a
    /// runtime value (a download failure, a solver error), which stay as sent.
    pub key: Option<String>,
    pub extra: Option<Value>,
}

impl ApiError {
    pub fn new(status: StatusCode, msg: impl Into<String>) -> Self {
        Self { status, message: msg.into(), key: None, extra: None }
    }
    /// Attach the `err.*` key the client translates this message from.
    pub fn keyed(mut self, key: &str) -> Self {
        self.key = Some(key.to_string());
        self
    }
    pub fn bad(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, msg)
    }
    pub fn unauthorized() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "Sesi tidak valid. Silakan masuk kembali.").keyed("err.auth.session_invalid")
    }
    pub fn forbidden(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::FORBIDDEN, msg)
    }
    pub fn not_found(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::NOT_FOUND, msg)
    }
    pub fn conflict(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::CONFLICT, msg)
    }
    pub fn payment(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::PAYMENT_REQUIRED, msg)
    }
    pub fn unprocessable(msg: impl Into<String>) -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, msg)
    }
    pub fn with_extra(mut self, extra: Value) -> Self {
        self.extra = Some(extra);
        self
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut body = json!({ "error": self.message });
        if let Some(key) = &self.key {
            if let Some(obj) = body.as_object_mut() {
                obj.insert("error_key".into(), Value::String(key.clone()));
            }
        }
        if let Some(Value::Object(map)) = self.extra {
            if let Some(obj) = body.as_object_mut() {
                for (k, v) in map {
                    obj.insert(k, v);
                }
            }
        }
        (self.status, Json(body)).into_response()
    }
}

pub fn bearer(headers: &axum::http::HeaderMap) -> Option<String> {
    let raw = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    raw.strip_prefix("Bearer ").map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

pub fn auth(state: &AppState, headers: &axum::http::HeaderMap) -> Result<User, ApiError> {
    let token = bearer(headers).ok_or_else(ApiError::unauthorized)?;
    state.read(|st| {
        let uid = st.tokens.get(&token).ok_or_else(ApiError::unauthorized)?;
        st.users.get(uid).cloned().ok_or_else(ApiError::unauthorized)
    })
}

pub fn auth_opt(state: &AppState, headers: &axum::http::HeaderMap) -> Option<User> {
    let token = bearer(headers)?;
    state.read(|st| st.tokens.get(&token).and_then(|uid| st.users.get(uid).cloned()))
}

pub fn online_counts(st: &UniverseState, at: i64) -> (usize, usize) {
    let real = st
        .online
        .iter()
        .filter(|(uid, &ts)| at - ts <= 180 && st.users.get(*uid).map(|u| !u.simulated).unwrap_or(false))
        .count();
    let archivists = 4usize;
    (real, archivists)
}

pub fn refresh_room(room: &mut Room, at: i64) {
    if room.status == "racing" {
        let elapsed = (at - room.started_at).max(0) as u64 * 1000;
        for m in room.members.iter_mut() {
            // A racer who left keeps their result row but is no longer racing.
            if m.left {
                continue;
            }
            if m.simulated && !m.finished && m.target_ms > 0 {
                if elapsed >= m.target_ms {
                    m.finished = true;
                    m.time_ms = m.target_ms;
                    m.moves = 28 + (m.target_ms / 1000) as u32;
                    m.progress = 100;
                } else {
                    m.progress = ((elapsed * 100 / m.target_ms) as u32).min(99);
                }
            }
        }
        // The round closes when the racers *still in the room* are done: a
        // departed result row no longer holds the race open, and one player
        // walking out cannot end it for everyone else either.
        let mut active = 0usize;
        let mut pending = 0usize;
        for m in room.members.iter() {
            if m.left {
                continue;
            }
            active += 1;
            if !m.finished {
                pending += 1;
            }
        }
        if active > 0 && pending == 0 {
            room.status = "finished".into();
        }
    }
}

fn content_type(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "txt" => "text/plain; charset=utf-8",
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}

fn etag_for(bytes: &[u8]) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("\"{:016x}\"", h)
}

fn serve_bytes(bytes: Vec<u8>, ct: &str, cache: &str, headers: &axum::http::HeaderMap) -> Response {
    let etag = etag_for(&bytes);
    if headers.get(header::IF_NONE_MATCH).and_then(|v| v.to_str().ok()).map(|v| v == etag).unwrap_or(false) {
        return Response::builder()
            .status(StatusCode::NOT_MODIFIED)
            .header(header::ETAG, etag)
            .header(header::CACHE_CONTROL, cache)
            .body(Body::empty())
            .unwrap_or_else(|_| StatusCode::NOT_MODIFIED.into_response());
    }
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, ct)
        .header(header::CACHE_CONTROL, cache)
        .header(header::ETAG, etag)
        .body(Body::from(bytes))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

pub async fn serve_web(State(state): State<AppState>, uri: Uri, headers: axum::http::HeaderMap) -> Response {
    let raw = uri.path().trim_start_matches('/');
    let path = if raw.is_empty() { "index.html" } else { raw };
    let has_ext = path.rsplit('/').next().map(|s| s.contains('.')).unwrap_or(false);
    if let Some(dir) = &state.inner.web_dir {
        let mut candidate = dir.join(path);
        if !candidate.exists() && !has_ext {
            candidate = dir.join("index.html");
        }
        if let Ok(bytes) = std::fs::read(&candidate) {
            let ct = content_type(candidate.to_string_lossy().as_ref());
            let cache = if path.starts_with("assets/") { "public, max-age=86400" } else { "no-cache" };
            return serve_bytes(bytes, ct, cache, &headers);
        }
    }
    let file = WEB.get_file(path).or_else(|| if !has_ext { WEB.get_file("index.html") } else { None });
    match file {
        Some(f) => {
            let ct = content_type(path);
            let cache = if path.starts_with("assets/") { "public, max-age=86400" } else { "no-cache" };
            serve_bytes(f.contents().to_vec(), ct, cache, &headers)
        }
        None => (StatusCode::NOT_FOUND, "RUBHYSANT: aset tidak ditemukan").into_response(),
    }
}

async fn cors(req: Request, next: Next) -> Response {
    if req.method() == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "authorization, content-type")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, POST, PATCH, DELETE, OPTIONS")
            .body(Body::empty())
            .unwrap_or_else(|_| StatusCode::NO_CONTENT.into_response());
    }
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    h.insert(header::ACCESS_CONTROL_ALLOW_HEADERS, HeaderValue::from_static("authorization, content-type"));
    h.insert(header::ACCESS_CONTROL_ALLOW_METHODS, HeaderValue::from_static("GET, POST, PATCH, DELETE, OPTIONS"));
    res
}

pub fn build_router(state: AppState) -> Router {
    Router::new()
        .nest("/api", api::router())
        .route("/ws", get(ws::ws_handler))
        .fallback(serve_web)
        .layer(middleware::from_fn(cors))
        .with_state(state)
}

/// Start the HTTP server on `addr` (e.g. `127.0.0.1:8787`).
pub async fn serve(state: AppState, addr: &str) -> Result<(), String> {
    let listener = tokio::net::TcpListener::bind(addr).await.map_err(|e| format!("gagal bind {}: {}", addr, e))?;
    let local = listener.local_addr().map(|a| a.to_string()).unwrap_or_else(|_| addr.to_string());
    println!("RUBHYSANT universe server listening on http://{}", local);
    axum::serve(listener, build_router(state)).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::{watched_span_ms, MIN_MS_PER_MOVE};
    use axum::body::to_bytes;
    use axum::http::Request as HttpRequest;
    use tower::ServiceExt;

    async fn call(app: &Router, method: &str, path: &str, token: Option<&str>, body: Option<Value>) -> (StatusCode, Value) {
        let mut b = HttpRequest::builder().method(method).uri(path);
        if let Some(t) = token {
            b = b.header("authorization", format!("Bearer {}", t));
        }
        let req = if let Some(v) = body {
            b.header("content-type", "application/json").body(Body::from(v.to_string())).unwrap()
        } else {
            b.body(Body::empty()).unwrap()
        };
        let res = app.clone().oneshot(req).await.unwrap();
        let status = res.status();
        let bytes = to_bytes(res.into_body(), 4 * 1024 * 1024).await.unwrap();
        let val = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({"raw": String::from_utf8_lossy(&bytes)}));
        (status, val)
    }

    /// The moves that solve the room's current scramble, computed locally from the
    /// core crate so a test can prove a finish without asking the API solver (which
    /// would mark the runner assisted).
    fn room_proof(state: &AppState, rid: &str) -> Vec<Value> {
        use rubhysant_core::{find_puzzle, parse_token, solve_tokens, Puzzle};
        let (puzzle_id, scramble) = state.read(|st| {
            let r = st.rooms.get(rid).expect("room exists");
            (r.puzzle_id.clone(), r.scramble.clone())
        });
        let def = find_puzzle(&puzzle_id).expect("puzzle def");
        let puzzle = Puzzle::new(def.kind.clone()).expect("puzzle builds");
        let mut arr = puzzle.solved_state();
        for tok in &scramble {
            for mv in parse_token(&puzzle, tok).expect("scramble token parses") {
                puzzle.apply_move(&mut arr, &mv).expect("scramble applies");
            }
        }
        solve_tokens(&puzzle, &arr).expect("scramble solves").into_iter().map(|t| json!(t)).collect()
    }

    #[tokio::test]
    async fn universe_smoke_flow() {
        let state = AppState::new(None, true);
        let mut rx = state.subscribe();
        let app = build_router(state.clone());
        let (s, v) = call(&app, "GET", "/api/health", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["ok"], true);

        let (s, v) = call(&app, "GET", "/api/catalog", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["puzzles"].as_array().unwrap().len() >= 30);

        let (s, v) = call(&app, "GET", "/api/universe", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["stats"]["puzzles"].as_u64().unwrap() >= 30);

        // Register
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "tester_1", "password": "rahasia123", "display_name": "Penguji"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // Create a 3x3 session and solve it via the solver endpoint
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-3", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let solution: Vec<String> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].as_str().unwrap().to_string()).collect();
        assert!(!solution.is_empty());

        // Wrong solution should be rejected
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": [], "elapsed_ms": 1000}))).await;
        assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY);

        // Complete with the real solution
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": solution, "elapsed_ms": 12345}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["accepted"], true);
        assert!(v["rewards"]["xp"].as_u64().unwrap() > 0);
        assert!(v["achievements"].as_array().unwrap().iter().any(|a| a["id"] == "first-light"));

        // Leaderboard should include the run
        let (s, v) = call(&app, "GET", "/api/leaderboards?puzzle_id=cube-3&scope=alltime", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["rows"].as_array().unwrap().iter().any(|r| r["user_id"] == v["rows"][0]["user_id"] || r["name"] == "Penguji"));

        // Market acquire
        let (s, v) = call(&app, "POST", "/api/market/skin-aurora/acquire", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["user"]["inventory"].as_array().unwrap().iter().any(|i| i == "skin-aurora"));

        // Community post
        let (s, v) = call(&app, "POST", "/api/community/posts", Some(&token), Some(json!({"channel": "tanya", "title": "Halo semesta", "body": "Transmisi pertama saya.", "tags": ["halo"]}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let pid = v["post"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/community/posts/{}/like", pid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);

        // Daily
        let (s, v) = call(&app, "GET", "/api/daily", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["scramble"].as_array().unwrap().len() > 0);

        // Room create + start
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Uji Room", "simulated": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], "racing");

        // Feedback → owner inbox flow
        while rx.try_recv().is_ok() {}
        let (s, v) = call(&app, "POST", "/api/feedback", Some(&token), Some(json!({"kind": "feature", "title": "Mode latihan buta", "body": "Tambahkan mode latihan tanpa melihat.", "contact": "tester@example.com", "page": "play/cube-3"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let fid = v["feedback"]["id"].as_str().unwrap().to_string();
        assert_eq!(v["feedback"]["status"], "new");
        assert_eq!(v["delivered"]["stored"], true);
        assert_eq!(v["delivered"]["owner_notified"], true);
        assert!(v["feedback"]["delivery"].is_object());
        assert!(v["feedback"]["delivery"]["configured"].is_boolean());
        assert!(v["feedback"]["delivery"]["status"].is_string());
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["is_owner"], true);
        assert_eq!(v["feedback_inbox"]["new"], 1);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["items"][0]["id"], fid.as_str());
        assert_eq!(v["items"][0]["contact"], "tester@example.com");
        let (s, v) = call(&app, "POST", "/api/feedback/seen", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["changed"], 1);
        assert_eq!(v["counts"]["unread"], 0);
        let (s, v) = call(&app, "POST", "/api/feedback/seen", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["changed"], 0);
        // Second explorer can vote but cannot open the owner inbox
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "tester_2", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token2 = v["token"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "GET", "/api/feedback?box=inbox", Some(&token2), None).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, _) = call(&app, "POST", "/api/feedback/seen", Some(&token2), None).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, _) = call(&app, "POST", &format!("/api/feedback/{}/webhook-retry", fid), Some(&token2), None).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, v) = call(&app, "POST", &format!("/api/feedback/{}/vote", fid), Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["feedback"]["votes"], 1);
        let (s, v) = call(&app, "GET", "/api/feedback", Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["items"][0].get("delivery").is_none());
        // Owner triages and the submitter gets a notification
        let (s, v) = call(&app, "PATCH", &format!("/api/feedback/{}", fid), Some(&token), Some(json!({"status": "planned", "priority": "high", "owner_note": "Masuk roadmap."}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["feedback"]["status"], "planned");
        let history = v["feedback"]["history"].as_array().unwrap();
        assert_eq!(history.len(), 2);
        assert_eq!(history[0]["status"], "new");
        assert_eq!(history[1]["status"], "planned");
        assert_eq!(history[1]["priority"], "high");
        assert_eq!(history[1]["note"], "Masuk roadmap.");
        let (s, v) = call(&app, "GET", "/api/feedback?q=buta", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 1);
        let (s, v) = call(&app, "GET", "/api/feedback?q=tidak-ada", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 0);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox&status=planned", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 1);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox&status=new", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 0);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["user"]["notifications"].as_array().unwrap().iter().any(|n| n["kind"] == "feedback"));
        // Bulk triage: owner only, validated, atomic, idempotent.
        let (s, v) = call(&app, "POST", "/api/feedback", Some(&token2), Some(json!({"kind": "bug", "title": "Bug kedua", "body": "Tombol tidak merespons saat ditekan.", "contact": "tester2@example.com"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let fid2 = v["feedback"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/feedback", Some(&token2), Some(json!({"kind": "idea", "title": "Ide ketiga", "body": "Tambahkan pintasan papan ketik."}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let fid3 = v["feedback"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", "/api/feedback/bulk", Some(&token2), Some(json!({"ids": [fid2], "status": "triaged"}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, _) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [], "status": "triaged"}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, _) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid2]}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, _) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid2], "status": "nope"}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, _) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid2], "priority": "nope"}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid2, fid3, "fb_missing"], "status": "in_progress", "priority": "high"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["matched"], 2);
        assert_eq!(v["updated"], 2);
        assert_eq!(v["items"].as_array().unwrap().len(), 2);
        assert!(v["items"].as_array().unwrap().iter().all(|x| x["status"] == "in_progress" && x["priority"] == "high"));
        assert_eq!(v["counts"]["by_status"]["in_progress"], 2);
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid2, fid3], "status": "in_progress", "priority": "high"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["updated"], 0);
        assert_eq!(v["items"].as_array().unwrap().len(), 0);
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "priority": "critical"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["updated"], 1);
        assert_eq!(v["items"][0]["status"], "in_progress");
        assert_eq!(v["items"][0]["priority"], "critical");
        let hist = v["items"][0]["history"].as_array().unwrap();
        assert_eq!(hist.len(), 3);
        assert_eq!(hist[2]["priority"], "critical");
        assert_eq!(hist[2]["by"], "Penguji");
        // Bulk owner note: applied once, recorded in history, notifies submitter, idempotent.
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "owner_note": "  Dipantau di rilis berikutnya.  "}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["matched"], 1);
        assert_eq!(v["updated"], 1);
        assert_eq!(v["items"][0]["owner_note"], "Dipantau di rilis berikutnya.");
        let hist = v["items"][0]["history"].as_array().unwrap();
        assert_eq!(hist.len(), 4);
        assert_eq!(hist[3]["note"], "Dipantau di rilis berikutnya.");
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "owner_note": "Dipantau di rilis berikutnya."}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["updated"], 0);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["user"]["notifications"].as_array().unwrap().iter().any(|n| n["body"].as_str().unwrap_or("").contains("Dipantau di rilis berikutnya.")));
        // Bulk archive hides items from the board and inbox without losing them, and the owner can restore them.
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "archived": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["updated"], 1);
        assert_eq!(v["items"][0]["archived"], true);
        assert_eq!(v["counts"]["archived"], 1);
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "archived": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["updated"], 0);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox&q=ketiga", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 0);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox&q=ketiga&include_archived=1", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 1);
        assert_eq!(v["items"][0]["archived"], true);
        let (s, v) = call(&app, "GET", "/api/feedback/inbox", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["items"].as_array().unwrap().iter().all(|x| x["id"] != fid3));
        let (s, v) = call(&app, "GET", "/api/feedback?q=ketiga", Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 0);
        let (s, v) = call(&app, "GET", "/api/feedback?q=ketiga&include_archived=1", Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 0);
        let (s, v) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "archived": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["updated"], 1);
        assert_eq!(v["items"][0]["archived"], false);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox&q=ketiga", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"].as_array().unwrap().len(), 1);
        let (s, _) = call(&app, "POST", "/api/feedback/bulk", Some(&token), Some(json!({"ids": [fid3], "archived": "yes"}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK);
        let notes_before = v["user"]["notifications"].as_array().unwrap().len();
        let (s, v) = call(&app, "PATCH", &format!("/api/feedback/{}", fid2), Some(&token), Some(json!({"status": "in_progress", "priority": "high", "owner_note": ""}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["feedback"]["history"].as_array().unwrap().len(), 2);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["user"]["notifications"].as_array().unwrap().len(), notes_before);
        let (s, _) = call(&app, "PATCH", &format!("/api/feedback/{}", fid2), Some(&token), Some(json!({"status": "fixed", "priority": "nope"}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, v) = call(&app, "GET", "/api/feedback?box=inbox&q=kedua", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["items"][0]["status"], "in_progress");
        let mut leaked = false;
        while let Ok(ev) = rx.try_recv() {
            if ev["feedback"].get("contact").is_some() || ev["feedback"].get("user_id").is_some() || ev["feedback"].get("delivery").is_some() {
                leaked = true;
            }
        }
        assert!(!leaked, "public feedback broadcast leaked private fields");
        // Room quick match + chat + finish + rematch
        let (s, v) = call(&app, "POST", "/api/rooms/quick", Some(&token2), Some(json!({"puzzle_id": "cube-2"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let qid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/chat", qid), Some(&token2), Some(json!({"body": "Halo room!"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["message"]["body"], "Halo room!");
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", qid), Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let q_proof = room_proof(&state, &qid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", qid), Some(&token2), Some(json!({"tokens": q_proof.clone(), "time_ms": 5000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", qid), Some(&token2), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], "waiting");
        assert_eq!(v["room"]["round"], 1);
    }
    #[test]
    fn refresh_room_advances_simulated_racers_in_milliseconds() {
        let mut room = Room {
            status: "racing".into(),
            started_at: 1_000,
            started_at_ms: 0,
            members: vec![RoomMember { user_id: "bot".into(), name: "Arsiparis".into(), simulated: true, target_ms: 16_000, ..Default::default() }],
            ..Default::default()
        };
        refresh_room(&mut room, 1_010);
        assert!(!room.members[0].finished);
        assert_eq!(room.members[0].progress, 62);
        refresh_room(&mut room, 1_016);
        assert!(room.members[0].finished);
        assert_eq!(room.members[0].time_ms, 16_000);
        assert_eq!(room.members[0].progress, 100);
        assert_eq!(room.status, "finished");
    }

    #[test]
    fn room_ranking_puts_clean_finishes_before_assisted() {
        let room = Room {
            members: vec![
                RoomMember { user_id: "solver".into(), finished: true, time_ms: 1_000, assisted: true, ..Default::default() },
                RoomMember { user_id: "slow".into(), finished: true, time_ms: 9_000, ..Default::default() },
                RoomMember { user_id: "fast".into(), finished: true, time_ms: 4_000, ..Default::default() },
                RoomMember { user_id: "racing".into(), progress: 80, ..Default::default() },
                RoomMember { user_id: "waiting".into(), progress: 10, ..Default::default() },
            ],
            ..Default::default()
        };
        assert_eq!(api::room_ranking(&room), vec!["fast", "slow", "solver", "racing", "waiting"]);
    }

    #[test]
    fn room_ranking_puts_paced_finishes_before_impossible_paces() {
        let room = Room {
            members: vec![
                RoomMember { user_id: "bot".into(), finished: true, time_ms: 1, moves: 19, paced: false, ..Default::default() },
                RoomMember { user_id: "honest".into(), finished: true, time_ms: 30_000, moves: 19, ..Default::default() },
                RoomMember { user_id: "racing".into(), progress: 90, ..Default::default() },
            ],
            ..Default::default()
        };
        assert_eq!(api::room_ranking(&room), vec!["honest", "bot", "racing"]);
    }

    #[tokio::test]
    async fn room_finish_time_clamped_to_elapsed() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "clamp_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Clamp", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        // Backdate the race clock by five seconds in *both* clocks (the second
        // timestamp and the millisecond one), so the server-observed elapsed time
        // is ~5000 ms no matter where the wall clock sits when the finish lands.
        // Backdating only `started_at` used to leave the clamp at the mercy of a
        // second boundary the rest of the test happened to cross.
        //
        // The margin is 5 s rather than 1 s because the assertion is a reading of
        // the wall clock: the full suite in parallel once stored 981 ms for a race
        // backdated exactly 1 000 ms (the two `SystemTime::now()` reads disagreed by
        // 19 ms on a loaded box), which turned a knife-edge `>= 1_000` red at random.
        // The invariant under test is "the 9000 ms claim is clamped to what the
        // server watched", not a specific millisecond, so the floor keeps a full
        // second of slack below the backdated span.
        backdate_room(&state, &rid, 5_000);
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&token), Some(json!({"tokens": proof, "time_ms": 9000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let stored = v["room"]["members"].as_array().unwrap().iter().find_map(|m| m["time_ms"].as_u64()).expect("member row");
        assert!(stored >= 4_000, "the finish keeps the seconds the server has seen, got {}: {}", stored, v);
        assert!(stored < 9_000, "a 9000 ms claim is clamped to the race clock, got {}: {}", stored, v);
    }

    #[tokio::test]
    async fn room_chat_requires_membership() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "chat_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "chat_outsider", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let outsider = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Obrolan", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/chat", rid), Some(&outsider), Some(json!({"body": "nyelonong"}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/chat", rid), Some(&host), Some(json!({"body": "halo room"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["message"]["body"], "halo room");
    }

    #[tokio::test]
    async fn room_chat_unknown_room_is_not_found() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "chat_ghost", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms/room-tidak-ada/chat", Some(&token), Some(json!({"body": "halo?"}))).await;
        assert_eq!(s, StatusCode::NOT_FOUND, "{:?}", v);
    }

    #[tokio::test]
    async fn session_complete_clamps_solo_time_to_server_elapsed() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "solo_clamp", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        backdate_session(&state, &sid, 10_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let moves: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": moves, "elapsed_ms": 999_999}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["accepted"], true);
        let t = v["run"]["time_ms"].as_u64().unwrap();
        assert!(t >= 9_000, "run time_ms {t} was not clamped to server elapsed");
        assert!(t <= 20_000, "run time_ms {t} unexpectedly large");
    }

    #[tokio::test]
    async fn solo_fast_solve_keeps_subsecond_server_time() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "solo_fast", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        // Created 400ms ago in the same wall-clock second: the clamp must not round
        // a fast solve down to the whole-second floor (or to 1ms).
        let created_ms = now_ms() - 400;
        let created_s = created_ms / 1000;
        state.write(|st| {
            if let Some(s) = st.sessions.get_mut(&sid) {
                s.started_at = created_s;
                s.started_at_ms = created_ms;
            }
        });
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let moves: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": moves, "elapsed_ms": 999_999}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let t = v["run"]["time_ms"].as_u64().unwrap();
        assert!(t >= 400, "sub-second elapsed was rounded down: {t}ms");
        assert!(t <= 2_000, "unexpectedly large clamp: {t}ms");
    }

    #[tokio::test]
    async fn room_race_fast_finish_keeps_subsecond_start() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "room_fast", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Cepat", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        let started_ms = now_ms() - 300;
        state.write(|st| {
            if let Some(r) = st.rooms.get_mut(&rid) {
                r.started_at = started_ms / 1000;
                r.started_at_ms = started_ms;
            }
        });
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&token), Some(json!({"tokens": proof, "time_ms": 9000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let t = v["room"]["members"].as_array().unwrap().iter().find(|m| m["finished"] == true).unwrap()["time_ms"].as_u64().unwrap();
        assert!(t >= 300, "room finish time was rounded down: {t}ms");
        assert!(t <= 2_000, "unexpectedly large clamp: {t}ms");
    }

    #[tokio::test]
    async fn room_session_complete_clamps_time_to_server_elapsed() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "clamp_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Clamp", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10_000);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let moves: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": moves, "elapsed_ms": 999_999}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["accepted"], true);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        let row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == uid.as_str()).cloned().unwrap();
        let t = row["time_ms"].as_u64().unwrap();
        assert!(t >= 9_000, "time_ms {t} was not clamped to server elapsed");
        assert!(t <= 20_000, "time_ms {t} unexpectedly large");
    }

    #[tokio::test]
    async fn manager_endpoints_report_state_and_guard_switches() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "GET", "/api/manager", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["ok"], true);
        assert_eq!(v["data_safe"], true);
        assert!(v["installed"].is_array());
        assert!(v["versions_dir"].as_str().unwrap().contains("versions"));
        assert!(v["data_dir"].as_str().unwrap().contains("data"));
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "mgr_user", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", "/api/manager/use", None, Some(json!({"tag": "v0.1.0"}))).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        let (s, _) = call(&app, "POST", "/api/manager/use", Some(&token), Some(json!({"tag": "../etc"}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        // `.` and `..` pass a plain charset check but resolve to the home or
        // versions directory, so they must be rejected as bad tags, not 404s.
        let (s, _) = call(&app, "POST", "/api/manager/use", Some(&token), Some(json!({"tag": ".."}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, _) = call(&app, "POST", "/api/manager/use", Some(&token), Some(json!({"tag": "."}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
        let (s, _) = call(&app, "POST", "/api/manager/use", Some(&token), Some(json!({"tag": "v0.0.0-not-installed"}))).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        // A second account is not the machine owner and cannot switch builds.
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "mgr_guest", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest = v["token"].as_str().unwrap().to_string();
        let (s, me) = call(&app, "GET", "/api/me", Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", me);
        assert_eq!(me["is_owner"], false);
        let (s, _) = call(&app, "POST", "/api/manager/use", Some(&guest), Some(json!({"tag": "v0.1.0"}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        // In-app install uses the same owner + safe-tag guards before touching the network.
        let (s, _) = call(&app, "POST", "/api/manager/install", None, Some(json!({"tag": "v0.1.0"}))).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        let (s, _) = call(&app, "POST", "/api/manager/install", Some(&guest), Some(json!({"tag": "v0.1.0"}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        for bad in ["", ".", "..", "../etc", "a/b"] {
            let (s, _) = call(&app, "POST", "/api/manager/install", Some(&token), Some(json!({"tag": bad}))).await;
            assert_eq!(s, StatusCode::BAD_REQUEST, "tag {bad:?} must be rejected");
        }
    }

    #[tokio::test]
    async fn manager_data_dir_guards_reject_bad_paths_before_storing_anything() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        // The status now says where this process is actually writing, next to the
        // directory the next launch would use.
        let (s, v) = call(&app, "GET", "/api/manager", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["data_dir"].as_str().unwrap().contains("data"));
        assert!(v["data_dir_custom"].is_boolean(), "{:?}", v);
        assert!(v.get("running_data_dir").is_some(), "the running data dir is reported: {:?}", v);

        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "datadir_owner", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "datadir_guest", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest = v["token"].as_str().unwrap().to_string();

        // Anonymous and non-owner callers cannot move the user data.
        let (s, _) = call(&app, "POST", "/api/manager/data-dir", None, Some(json!({"path": "/tmp/rubhysant-nope"}))).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
        let (s, v) = call(&app, "POST", "/api/manager/data-dir", Some(&guest), Some(json!({"path": "/tmp/rubhysant-nope"}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN, "{:?}", v);
        assert_eq!(v["error_key"], json!("err.manager.owner_only_data_dir"));

        // Every bad path is refused with a key, and nothing is written.
        let versions = crate::manager::versions_root();
        let inside_versions = versions.join("v0.4.7").display().to_string();
        let manager_home = crate::manager::data_home().display().to_string();
        // A developer machine may already have a data directory of its own
        // stored in the real manager home, so the guard is "unchanged", not
        // "empty": nothing below may write over an existing choice.
        let stored_before = crate::manager::read_data_dir_in(&crate::manager::data_home());
        for (path, key) in [
            ("", "err.manager.data_dir_required"),
            ("rubhysant-data", "err.manager.data_dir_absolute"),
            ("/tmp/../etc/rubhysant", "err.manager.data_dir_parent"),
            (inside_versions.as_str(), "err.manager.data_dir_versions"),
            (manager_home.as_str(), "err.manager.data_dir_manager_home"),
        ] {
            let (s, v) = call(&app, "POST", "/api/manager/data-dir", Some(&token), Some(json!({"path": path}))).await;
            assert_eq!(s, StatusCode::BAD_REQUEST, "path {path:?} must be rejected: {:?}", v);
            assert_eq!(v["error_key"], json!(key), "path {path:?} names its error key");
        }
        // A missing `path` field is the same refusal as an empty one.
        let (s, v) = call(&app, "POST", "/api/manager/data-dir", Some(&token), Some(json!({}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST, "{:?}", v);
        assert_eq!(v["error_key"], json!("err.manager.data_dir_required"));
        // Nothing above may have created or changed a settings file in the
        // manager home.
        assert_eq!(
            crate::manager::read_data_dir_in(&crate::manager::data_home()),
            stored_before,
            "a rejected path must not be stored"
        );
    }

    #[tokio::test]
    async fn version_and_docs_endpoints_are_public_and_stable() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "GET", "/api/version", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["api_version"], "1");
        assert_eq!(v["version"], env!("CARGO_PKG_VERSION"));
        assert_eq!(v["schema_version"].as_u64().unwrap() as u32, crate::model::SCHEMA_VERSION);
        let (s, v) = call(&app, "GET", "/api/docs", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let names: Vec<&str> = v["docs"].as_array().unwrap().iter().filter_map(|d| d["name"].as_str()).collect();
        assert!(names.contains(&"README.md"));
        assert!(names.contains(&"CHANGELOG.md"));
        assert!(names.contains(&"docs/LOOP.md"));
        let (s, v) = call(&app, "GET", "/api/docs/README.md", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["content"].as_str().unwrap().contains("RUBHYSANT"));
        let (s, v) = call(&app, "GET", "/api/docs/docs/PLAYING.md", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(!v["content"].as_str().unwrap().is_empty());
        let (s, _) = call(&app, "GET", "/api/docs/docs/nope.md", None, None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
        let (s, _) = call(&app, "GET", "/api/docs/docs/..%2FCargo.toml", None, None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }

    /// The rules card in the app reads these numbers, so the endpoint has to be
    /// public and has to publish the constants the completion code branches on -
    /// not a copy that can drift away from it.
    #[tokio::test]
    async fn rules_endpoint_publishes_the_enforced_numbers() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "GET", "/api/rules", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["min_ms_per_move"].as_u64().unwrap(), crate::api::MIN_MS_PER_MOVE);
        assert_eq!(v["max_consolations_per_day"].as_u64().unwrap() as u32, crate::model::MAX_CONSOLATIONS_PER_DAY);
        assert_eq!(v["max_room_prizes_per_day"].as_u64().unwrap() as u32, crate::model::MAX_ROOM_PRIZES_PER_DAY);
        assert_eq!(v["free_prizes_per_puzzle_per_day"].as_u64().unwrap(), 1);
        assert_eq!(v["daily_reset_utc_hour"].as_u64().unwrap(), 0);
        // The rules card prints the vendored community allowances and both halves
        // of the weekly cadence beside the daily reset, so the endpoint has to keep
        // publishing them: the card has no copy of these numbers of its own.
        assert_eq!(v["max_boards_per_day"].as_u64().unwrap() as u32, crate::model::MAX_BOARDS_PER_DAY);
        assert_eq!(v["max_community_prizes_per_day"].as_u64().unwrap() as u32, crate::model::MAX_COMMUNITY_PRIZES_PER_DAY);
        assert_eq!(v["weekly_event_reset_day"].as_str().unwrap(), "monday");
        assert_eq!(v["weekly_event_reset_utc_hour"].as_u64().unwrap(), 0);
        let needs: Vec<&str> = v["record_requires"].as_array().unwrap().iter().filter_map(|x| x.as_str()).collect();
        for need in ["clean", "server_board", "catalogue_length", "watched_pace", "paced"] {
            assert!(needs.contains(&need), "record rule {} missing from {:?}", need, needs);
        }
        // The version handshake advertises the endpoint so a client can find it.
        let (s, v) = call(&app, "GET", "/api/version", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let feats: Vec<&str> = v["features"].as_array().unwrap().iter().filter_map(|x| x.as_str()).collect();
        assert!(feats.contains(&"rules"), "version features do not advertise rules: {:?}", feats);
    }

    #[test]
    fn legacy_universe_is_backed_up_and_migrated() {
        let dir = std::env::temp_dir().join(format!("rubhysant-mig-{}", now()));
        let _ = std::fs::create_dir_all(&dir);
        let legacy = json!({"users": {}, "usernames": {}, "tokens": {}});
        std::fs::write(dir.join("universe.json"), legacy.to_string()).unwrap();
        let mut st: UniverseState = serde_json::from_str(&legacy.to_string()).unwrap();
        assert_eq!(st.schema_version, 0);
        migrate_state(&mut st, Some(&dir));
        assert_eq!(st.schema_version, crate::model::SCHEMA_VERSION);
        assert!(dir.join("universe.json.bak-v1").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn archivists_chat_carries_a_translatable_key() {
        // Every archived line the seed writes names a `chat.seed.*` key so the
        // client can render it in the current language, and keeps the
        // Indonesian sentence as the fallback.
        let st = seed::seed_state(now());
        assert_eq!(st.chat.len(), seed::CHAT_SEED.len());
        for m in &st.chat {
            assert!(m.key.starts_with("chat.seed."), "seeded line has no key: {:?}", m);
            assert!(!m.body.is_empty(), "seeded line has no fallback sentence: {:?}", m);
            assert_eq!(seed::seed_chat_key(&m.body), Some(m.key.as_str()), "key and sentence disagree: {:?}", m);
        }

        // A universe.json written before the keys existed gets them backfilled
        // on load, while a line a player typed keeps no key at all.
        let mut legacy: UniverseState = serde_json::from_value(json!({"users": {}, "usernames": {}, "tokens": {}, "chat": [
            {"id": "chat_1", "user_id": "u_halcyon", "name": "Halcyon", "title": "Penjaga Fajar",
             "body": "Selamat pagi, semesta. Prisma bersinar terang hari ini.", "at": 1, "simulated": true},
            {"id": "chat_9", "user_id": "u_1", "name": "Andi", "title": "", "body": "halo semua", "at": 2}
        ]}))
        .unwrap();
        assert!(legacy.chat[0].key.is_empty());
        migrate_state(&mut legacy, None);
        assert_eq!(legacy.chat[0].key, "chat.seed.welcome");
        assert!(legacy.chat[1].key.is_empty(), "a player-written line must not be claimed by a seed key");
    }

    #[test]
    fn archivists_titles_carry_a_translatable_key() {
        // Every Archivist's role title the seed writes names a `bot.title.*` key
        // so the client can render it in the current language, and keeps the
        // Indonesian string as the fallback.
        let st = seed::seed_state(now());
        let bots: Vec<&User> = st.users.values().filter(|u| u.simulated).collect();
        assert_eq!(bots.len(), seed::TITLE_SEED.len());
        for b in &bots {
            assert!(b.title_key.starts_with("bot.title."), "Archivist has no title key: {:?}", b);
            assert!(!b.title.is_empty(), "Archivist has no title fallback: {:?}", b);
            assert_eq!(seed::seed_title_key(&b.title), Some(b.title_key.as_str()), "title key and string disagree: {:?}", b);
        }
        // The archived chat lines written by Archivists carry the same key.
        for m in &st.chat {
            assert!(m.title_key.starts_with("bot.title."), "seeded chat line has no title key: {:?}", m);
        }

        // A universe.json written before the keys existed gets them backfilled
        // on load, while a title a player typed keeps no key at all.
        let mut legacy: UniverseState = serde_json::from_value(json!({
            "users": {
                "u_halcyon": {"id": "u_halcyon", "username": "halcyon", "display_name": "Halcyon", "simulated": true, "title": "Penjaga Fajar"},
                "u_1": {"id": "u_1", "username": "andi", "display_name": "Andi", "title": "Penjaga Fajar"}
            },
            "usernames": {}, "tokens": {}, "chat": []
        }))
        .unwrap();
        assert!(legacy.users["u_halcyon"].title_key.is_empty());
        migrate_state(&mut legacy, None);
        assert_eq!(legacy.users["u_halcyon"].title_key, "bot.title.halcyon");
        assert!(legacy.users["u_1"].title_key.is_empty(), "a title a player typed must not be claimed by a seed key");
    }

    #[test]
    fn weekly_official_event_rolls_with_the_utc_week() {
        // 1970-01-01 was a Thursday, so the Monday of that week is 1969-12-29.
        assert_eq!(seed::week_monday(0), -259_200);
        // Every seeded official event has ended by 2027, so a universe that
        // keeps running needs a board of its own each UTC week.
        let at: i64 = 1_800_000_000;
        let monday = seed::week_monday(at);
        assert_eq!(monday % 604_800, seed::week_monday(0).rem_euclid(604_800), "the week starts on a Monday");
        assert!(monday <= at && at < monday + 604_800);

        let mut st = seed::seed_state(now());
        let ev = seed::ensure_weekly_event(&mut st, at).expect("the first read of a week draws its board");
        assert_eq!(ev.kind, "weekly");
        assert!(ev.official, "the weekly board is an official event");
        assert_eq!(ev.starts_at, monday, "the board opens at 00:00 UTC on Monday");
        assert_eq!(ev.ends_at, monday + 604_800, "and closes a week later");
        assert!(ev.title.starts_with("Sprint Mingguan: "), "{:?}", ev.title);
        assert!(ev.title_en.starts_with("Weekly Sprint: "), "{:?}", ev.title_en);
        assert!(ev.description_en.contains("leaderboard"), "{:?}", ev.description_en);
        assert_eq!(ev.challenges.len(), 1);
        let ch = &ev.challenges[0];
        let def = rubhysant_core::find_puzzle(&ch.puzzle_id).expect("the weekly puzzle is a catalogue board");
        assert_ne!(ch.seed, 0);
        assert_eq!(ch.par_moves, def.par_moves);
        assert!(ch.reward_credits > 0 && ch.reward_xp > 0);
        assert!(ev.participants.len() <= 3, "a few Archivists join the weekly board");

        // The same week is never drawn twice, and the next week gets its own id.
        assert!(seed::ensure_weekly_event(&mut st, at + 3_600).is_none());
        assert_eq!(st.events.iter().filter(|e| e.id == ev.id).count(), 1);
        let next = seed::ensure_weekly_event(&mut st, at + 604_800).expect("the next week draws its own board");
        assert_ne!(next.id, ev.id);

        // The state stays bounded: only the last WEEKLY_KEEP + 1 weekly boards
        // survive, so a year of uptime does not hoard fifty events.
        for w in 2..=(seed::WEEKLY_KEEP + 2) {
            seed::ensure_weekly_event(&mut st, at + w * 604_800);
        }
        let weekly = st.events.iter().filter(|e| e.kind == "weekly").count() as i64;
        assert_eq!(weekly, seed::WEEKLY_KEEP + 1);
        assert!(st.events.iter().any(|e| e.id == seed::weekly_event_id(at + (seed::WEEKLY_KEEP + 2) * 604_800)));

        // A universe.json written before the rotation existed gets its board
        // on the first read rather than an empty Events tab.
        let mut legacy: UniverseState = serde_json::from_value(json!({
            "users": {"u_1": {"id": "u_1", "username": "andi", "display_name": "Andi"}},
            "usernames": {}, "tokens": {}, "chat": []
        }))
        .unwrap();
        assert!(legacy.events.is_empty());
        assert!(seed::ensure_weekly_event(&mut legacy, at).is_some());
        assert!(legacy.events.iter().any(|e| e.official && e.kind == "weekly"));
    }

    #[tokio::test]
    async fn last_weeks_official_board_stays_on_screen() {
        // The weekly board is a cadence, so the Observatory keeps the board that
        // just closed and its champion next to the live one, and every active
        // event says what kind it is so the client can label the official weekly
        // board instead of calling it a community event.
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "weekly_viewer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // Nothing has closed yet, so there is no history line.
        let (s, v) = call(&app, "GET", "/api/universe", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(v["weekly_last"].is_null(), "no weekly board has ended yet: {:?}", v["weekly_last"]);
        let active = v["events"].as_array().expect("the overview lists the live events");
        assert!(active.iter().all(|e| e["kind"].is_string()), "every event says its kind: {:?}", active);
        assert!(
            active.iter().any(|e| e["kind"] == "weekly" && e["official"] == json!(true)),
            "this week's official board is live: {:?}",
            active
        );

        // The dashboard is the page that shows the cadence, so its own read must
        // roll the week over: a server that sat through a UTC week boundary
        // cannot wait for someone to open the Arena's Events tab before the
        // Observatory shows this week's board or last week's result.
        let at = now();
        let this_week = seed::weekly_event_id(at);
        let last_week = seed::weekly_event_id(at - 604_800);
        state.write(|st| {
            seed::ensure_weekly_event(st, at - 604_800);
            st.events.retain(|e| e.id != this_week);
        });
        assert!(
            state.read(|st| st.events.iter().all(|e| e.id != this_week)),
            "this week's board is missing before the dashboard is read"
        );
        let (s, v) = call(&app, "GET", "/api/universe", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(
            v["events"].as_array().unwrap().iter().any(|e| e["id"] == json!(this_week) && e["kind"] == "weekly"),
            "a dashboard read draws this week's official board: {:?}",
            v["events"]
        );
        assert_eq!(
            v["weekly_last"]["id"],
            json!(last_week),
            "and the board that just closed becomes the history line: {:?}",
            v["weekly_last"]
        );
        assert!(v["weekly_last"]["leader"].is_null(), "nobody played it yet");

        // Last week's board, with the account that took it.
        let last_id = state.write(|st| {
            let at_last = now() - 604_800;
            let ev = st
                .events
                .iter()
                .find(|e| e.id == last_week)
                .cloned()
                .expect("last week's board is on file");
            let ch = ev.challenges[0].clone();
            let uid = st.usernames.get("weekly_viewer").cloned().expect("the registered account");
            st.runs.push(Run {
                id: "run_weekly_last".into(),
                user_id: uid,
                user_name: "weekly_viewer".into(),
                puzzle_id: ch.puzzle_id.clone(),
                mode: "event".into(),
                ref_id: Some(ev.id.clone()),
                challenge_id: Some(ch.id.clone()),
                time_ms: 12_000,
                moves: 20,
                recorded: true,
                paced: true,
                created_at: at_last,
                ..Default::default()
            });
            ev.id
        });
        let (s, v) = call(&app, "GET", "/api/universe", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        let last = &v["weekly_last"];
        assert_eq!(last["id"], json!(last_id), "the board that just closed is the one shown: {:?}", last);
        assert!(last["title"].as_str().unwrap().starts_with("Sprint Mingguan: "), "{:?}", last["title"]);
        assert!(last["title_en"].as_str().unwrap().starts_with("Weekly Sprint: "), "{:?}", last["title_en"]);
        assert_eq!(last["leader"]["name"], json!("weekly_viewer"), "{:?}", last["leader"]);
        assert_eq!(last["leader"]["completed"], json!(1));
        assert_eq!(last["leader"]["total_time_ms"], json!(12_000));
        assert!(last["starts_at"].as_i64().unwrap() < last["ends_at"].as_i64().unwrap());

        // A board nobody finished keeps the line, with no champion.
        state.write(|st| {
            st.runs.retain(|r| r.id != "run_weekly_last");
        });
        let (_, v) = call(&app, "GET", "/api/universe", Some(&token), None).await;
        assert_eq!(v["weekly_last"]["id"], json!(last_id));
        assert!(v["weekly_last"]["leader"].is_null(), "{:?}", v["weekly_last"]);
    }

    #[tokio::test]
    async fn polling_the_boards_does_not_rewrite_the_state_file() {
        // `universe` and `events_list` roll the weekly board over, and every open
        // client polls them. The rollover must therefore stay a no-op once the
        // week has its board: `AppState::write` marks the state dirty and the
        // persist thread would rewrite universe.json every 600 ms for a poll.
        let dir = std::env::temp_dir().join(format!(
            "rubhysant-poll-{}-{}",
            std::process::id(),
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
        ));
        let state = AppState::new(Some(dir.clone()), true);
        let app = build_router(state.clone());
        assert!(!state.is_dirty(), "a fresh state is already on disk");

        // This week's board exists from the seed, so both reads change nothing.
        let (s, _) = call(&app, "GET", "/api/universe", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "GET", "/api/events", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(
            !state.is_dirty(),
            "polling the dashboard and the events list must not dirty the state file"
        );

        // A week without its board is the case that does write.
        let this_week = seed::weekly_event_id(now());
        let _ = state.write(|st| st.events.retain(|e| e.id != this_week));
        state.save_current();
        assert!(!state.is_dirty());
        let (s, v) = call(&app, "GET", "/api/universe", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(
            v["events"].as_array().unwrap().iter().any(|e| e["id"] == json!(this_week)),
            "the missing board is drawn: {:?}",
            v["events"]
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn room_ready_requires_membership() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "ready_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host = v["token"].as_str().unwrap().to_string();
        let host_id = v["user"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "ready_outsider", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let outsider = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Siap", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/ready", rid), Some(&outsider), Some(json!({"ready": true}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/ready", rid), Some(&host), Some(json!({"ready": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(row["ready"], true);
    }

    #[tokio::test]
    async fn room_host_transfer_prefers_real_member() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "room_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host_token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "room_guest", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_token = v["token"].as_str().unwrap().to_string();
        let guest_id = v["user"]["id"].as_str().unwrap().to_string();

        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host_token), Some(json!({"puzzle_id": "cube-2", "name": "Uji Host", "simulated": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        assert!(v["room"]["members"].as_array().unwrap().iter().any(|m| m["simulated"] == true));

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest_token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["members"].as_array().unwrap().len(), 4);

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/leave", rid), Some(&host_token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["host_id"], guest_id.as_str());
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&guest_token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], "racing");

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/leave", rid), Some(&guest_token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_ne!(v["room"]["host_id"], guest_id.as_str());
        assert!(v["room"]["members"].as_array().unwrap().iter().any(|m| m["user_id"] == v["room"]["host_id"] && m["simulated"] == true));
    }

    #[tokio::test]
    async fn stale_and_ghost_rooms_are_pruned_from_arena() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "prune_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Rusak", "simulated": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let old_sim = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Lama", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let old_plain = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-3", "name": "Baru", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let fresh = v["room"]["id"].as_str().unwrap().to_string();

        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["rooms"].as_array().unwrap().len(), 3);

        let old = now() - api::ROOM_IDLE_TTL - 60;
        state.write(|st| {
            for id in [&old_sim, &old_plain] {
                if let Some(r) = st.rooms.get_mut(id) {
                    r.created_at = old;
                }
            }
        });

        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ids: Vec<String> = v["rooms"].as_array().unwrap().iter().map(|r| r["id"].as_str().unwrap().to_string()).collect();
        assert_eq!(ids, vec![fresh]);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", old_plain), Some(&token), None).await;
        assert_eq!(s, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn room_with_only_simulated_members_is_pruned() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "ghost_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Hantu", "simulated": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/leave", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["rooms"].as_array().unwrap().iter().all(|r| r["id"] != rid.as_str()));
        assert!(state.read(|st| !st.rooms.contains_key(&rid)));
    }

    #[tokio::test]
    async fn room_race_integrity_rejects_early_repeat_and_nonmember_results() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("race_host").await;
        let (guest, _) = register("race_guest").await;
        let (outsider, _) = register("race_outsider").await;

        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Integritas", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["members"].as_array().unwrap().len(), 2);

        // Nothing may be posted before the host starts the race.
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/progress", rid), Some(&host), Some(json!({"progress": 40, "moves": 4}))).await;
        assert_eq!(s, StatusCode::CONFLICT);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": room_proof(&state, &rid), "time_ms": 4000}))).await;
        assert_eq!(s, StatusCode::CONFLICT);

        // A room session created in the lobby cannot be completed before the race starts.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", host_sid), Some(&host), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        assert!(!host_solution.is_empty());
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/complete", host_sid), Some(&host), Some(json!({"moves": host_solution, "elapsed_ms": 4321}))).await;
        assert_eq!(s, StatusCode::CONFLICT);

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], "racing");
        backdate_room(&state, &rid, 30000);

        // Non-members cannot report progress, finish, or complete room sessions for rewards.
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/progress", rid), Some(&outsider), Some(json!({"progress": 50, "moves": 5}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&outsider), Some(json!({"tokens": room_proof(&state, &rid), "time_ms": 1000}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&outsider), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let outsider_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", outsider_sid), Some(&outsider), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let outsider_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "GET", "/api/me", Some(&outsider), None).await;
        assert_eq!(s, StatusCode::OK);
        let outsider_xp = v["user"]["xp"].as_u64().unwrap();
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/complete", outsider_sid), Some(&outsider), Some(json!({"moves": outsider_solution, "elapsed_ms": 1000}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN);
        let (s, v) = call(&app, "GET", "/api/me", Some(&outsider), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["user"]["xp"].as_u64().unwrap(), outsider_xp);

        // The host's first finish stands; retrying it cannot rewrite the podium time.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": room_proof(&state, &rid), "time_ms": 9000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], "racing");
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": room_proof(&state, &rid), "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::CONFLICT);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        let host_row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(host_row["finished"], true);
        assert_eq!(host_row["time_ms"], 9000);
        let race_proof_len = room_proof(&state, &rid).len() as u64;
        assert_eq!(host_row["moves"], race_proof_len, "the recorded move count comes from the race proof, not the lobby board: {:?}", host_row);

        // A second completion path for an already-finished member is rejected without rewards.
        let (s, v) = call(&app, "GET", "/api/me", Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        let host_xp = v["user"]["xp"].as_u64().unwrap();
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/complete", host_sid), Some(&host), Some(json!({"moves": host_solution, "elapsed_ms": 1234}))).await;
        assert_eq!(s, StatusCode::CONFLICT);
        let (s, v) = call(&app, "GET", "/api/me", Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["user"]["xp"].as_u64().unwrap(), host_xp);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        let host_row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(host_row["time_ms"], 9000);

        // The guest completes the race via a room session; the room then finishes.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", guest_sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", guest_sid), Some(&guest), Some(json!({"moves": guest_solution, "elapsed_ms": 7500}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["accepted"], true);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["status"], "finished");
        assert_eq!(room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).unwrap()["time_ms"], 9000);

        // A finished room rejects late joins and further race mutations.
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&outsider), None).await;
        assert_eq!(s, StatusCode::CONFLICT);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/progress", rid), Some(&guest), Some(json!({"progress": 50, "moves": 2}))).await;
        assert_eq!(s, StatusCode::CONFLICT);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": room_proof(&state, &rid), "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn room_assisted_finish_is_marked_and_ranked_last() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("assist_host").await;
        let (guest, guest_id) = register("assist_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Solver", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 60000);

        // The guest wins on the clock but leans on the solver: fastest, still marked.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", guest_sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", guest_sid), Some(&guest), Some(json!({"moves": guest_solution.clone(), "elapsed_ms": 1500, "assisted": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);

        // The host finishes slower and never asks the solver, so the host takes the
        // top of the podium. Every room session shares the room scramble, so the
        // guest's tokens solve the host's session too - no solver call needed.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", host_sid), Some(&host), Some(json!({"moves": guest_solution, "elapsed_ms": 9000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);

        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["status"], "finished");
        let guest_row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        let host_row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(guest_row["assisted"], true, "solver win must be flagged: {:?}", guest_row);
        assert_eq!(host_row["assisted"], false);
        assert_eq!(guest_row["time_ms"], 1500);
        let ranking: Vec<String> = room["ranking"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(ranking, vec![host_id.clone(), guest_id.clone()], "clean finish outranks a faster solver finish: {:?}", ranking);

        // A rematch clears the flag so the next round starts honest.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["room"]["members"].as_array().unwrap().iter().all(|m| m["assisted"] == false), "rematch leaks the old solver flag: {:?}", v);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 4000, "assisted": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host_row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(host_row["assisted"], true, "the finish endpoint must record the assisted flag too: {:?}", host_row);
        let ranking: Vec<String> = v["room"]["ranking"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(ranking, vec![host_id.clone(), guest_id.clone()], "a finisher still ranks above an unfinished racer: {:?}", ranking);
    }

    #[tokio::test]
    async fn solver_help_forces_assisted_even_when_client_reports_clean() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "clean_claim", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();

        // The client presses Solver and then dishonestly submits assisted: false.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["assisted"], true, "the solver response must announce the run as assisted: {:?}", v);
        let solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": solution, "elapsed_ms": 2500, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], true, "the server records the solver use, not the client claim: {:?}", v);
        assert!(v["run"]["time_ms"].as_u64().unwrap() >= 1, "the run still carries the server-clamped time: {:?}", v);

        // An assisted run never reaches a leaderboard row.
        let (s, v) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["rows"].as_array().unwrap().iter().all(|r| r["user_id"] != uid.as_str()), "a solver-assisted run must not rank: {:?}", v);
    }

    /// The solver answers a board, not a session id: copying the catalog board's
    /// seed into a practice session and asking there must not let the untouched
    /// catalog session stream the answer as a clean, paced record.
    #[tokio::test]
    async fn solver_help_cannot_be_laundered_through_a_copied_board() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "launder_solver", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let tokens_of = |v: &Value| -> Vec<Value> {
            v["session"]["scramble"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect()
        };

        // The board the player wants a clean record on.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let clean_sid = v["session"]["id"].as_str().unwrap().to_string();
        let seed = v["session"]["seed"].as_u64().unwrap();
        let clean_scramble = tokens_of(&v);

        // A practice copy of the same board (same seed and scramble length).
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free", "seed": seed, "scramble_len": clean_scramble.len()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let copy_sid = v["session"]["id"].as_str().unwrap().to_string();
        assert_eq!(v["session"]["custom_board"], json!(true), "the copy is a practice board: {:?}", v["session"]);
        assert_eq!(tokens_of(&v), clean_scramble, "the copied board must be the same scramble");

        // Another open catalog board with a different scramble must stay clean.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let other_sid = v["session"]["id"].as_str().unwrap().to_string();
        assert_ne!(tokens_of(&v), clean_scramble, "the server draws a fresh board");

        // Ask the solver on the practice copy.
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", copy_sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        state.read(|st| {
            assert!(st.sessions.get(&clean_sid).unwrap().solver_used, "asking on the copy answers the original board too");
            assert!(st.sessions.get(&copy_sid).unwrap().solver_used);
            assert!(!st.sessions.get(&other_sid).unwrap().solver_used, "a different board is not marked");
        });

        // Streaming that answer into the clean session still completes it as assisted.
        stream_moves(&app, &state, &token, &clean_sid, &solution).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", clean_sid), Some(&token), Some(json!({"moves": solution, "elapsed_ms": 30_000, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], true, "the solver help follows the board: {:?}", v);
        assert_eq!(v["recorded"], json!(false), "a solver-assisted run cannot record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "no stats.best for the laundered solve: {:?}", me["user"]["stats"]["best"]);
    }

    #[tokio::test]
    async fn assisted_clear_never_writes_personal_records() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let reg = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                v["token"].as_str().unwrap().to_string()
            }
        };
        let tokens = reg("record_leak").await;
        let clean_token = reg("record_clean").await;

        // The deterministic trial and daily scrambles let a second, honest account
        // play the exact same board without ever touching the Solver endpoint. The
        // cube-2 trial is the one board the automated solver can always solve.
        let trial = rubhysant_core::trials_ref().iter().find(|t| t.puzzle_id == "cube-2").cloned().expect("cube-2 trial");
        let tid = trial.id.clone();
        state.write(|st| {
            for u in st.users.values_mut() {
                for req in &trial.requires {
                    u.progress.entry(req.clone()).or_insert(TrialProgress { stars: 1, best_time_ms: 60_000, best_moves: 40, cleared_at: 0 });
                }
            }
        });
        let solve = |tok: String, body: Value| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/sessions", Some(&tok), Some(body)).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                let sid = v["session"]["id"].as_str().unwrap().to_string();
                let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&tok), Some(json!({"moves": []}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                let solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
                (sid, solution)
            }
        };

        // 1. A free run solved with the Solver and submitted as if it were clean.
        let (sid, solution) = solve(tokens.clone(), json!({"puzzle_id": "cube-2", "mode": "free"})).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&tokens), Some(json!({"moves": solution.clone(), "elapsed_ms": 1200, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], true, "{:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&tokens), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "an assisted clear must not set stats.best: {:?}", me["user"]["stats"]["best"]);
        assert!(me["user"]["achievements"].as_array().unwrap().iter().all(|a| a != "mosaic-master" && a != "speed-of-thought"), "record achievements must stay locked: {:?}", me["user"]["achievements"]);

        // 2. An assisted trial clear pays a quarter but earns no stars and no clear.
        let (sid, solution) = solve(tokens.clone(), json!({"mode": "trial", "trial_id": tid.clone()})).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&tokens), Some(json!({"moves": solution.clone(), "elapsed_ms": 1200, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["trial_progress"]["counted"], false, "the trial record must refuse an assisted clear: {:?}", v["trial_progress"]);
        assert_eq!(v["trial_progress"]["stars"], 0, "{:?}", v["trial_progress"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&tokens), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["progress"].get(&tid).is_none(), "an assisted clear must not create a trial record: {:?}", me["user"]["progress"]);

        // 3. The same trial board played without the Solver still records normally.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&clean_token), Some(json!({"mode": "trial", "trial_id": tid.clone()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let clean_sid = v["session"]["id"].as_str().unwrap().to_string();
        backdate_session(&state, &clean_sid, 600_000);
        stream_moves(&app, &state, &clean_token, &clean_sid, &solution).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", clean_sid), Some(&clean_token), Some(json!({"moves": solution.clone(), "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], false, "{:?}", v);
        assert_eq!(v["paced"], json!(true), "a 30 s clear is a plausible pace: {:?}", v);
        assert!(v["trial_progress"]["stars"].as_u64().unwrap() >= 1, "a clean trial clear still earns stars: {:?}", v["trial_progress"]);
        assert_eq!(v["trial_progress"]["counted"], json!(true), "{:?}", v["trial_progress"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&clean_token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["progress"].get(&tid).is_some(), "a clean clear still writes the trial record: {:?}", me["user"]["progress"]);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_some(), "a clean clear still writes stats.best: {:?}", me["user"]["stats"]["best"]);

        // 4. An assisted daily run leaves the day's personal best alone. Today's
        // daily board has no automated solver, so the solver mark is set the way the
        // solve endpoint sets it and the board is finished from a solved state.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&tokens), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let daily_sid = v["session"]["id"].as_str().unwrap().to_string();
        state.write(|st| {
            if let Some(sess) = st.sessions.get_mut(&daily_sid) {
                sess.scramble.clear();
                sess.solver_used = true;
            }
        });
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", daily_sid), Some(&tokens), Some(json!({"moves": [], "elapsed_ms": 1200, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], true, "{:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&tokens), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["daily"].as_object().unwrap().is_empty(), "an assisted daily must not write a personal best: {:?}", me["user"]["daily"]);

        // 5. The same daily board played without the solver still records the best.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&clean_token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let clean_sid = v["session"]["id"].as_str().unwrap().to_string();
        let clean_proof = play_one_move_board(&app, &state, &clean_token, &clean_sid).await;
        backdate_session(&state, &clean_sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", clean_sid), Some(&clean_token), Some(json!({"moves": clean_proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], false, "{:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&clean_token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(!me["user"]["daily"].as_object().unwrap().is_empty(), "a clean daily still writes its best: {:?}", me["user"]["daily"]);
    }

    /// Stream a solution the way the browser does: the server keeps its own arrival
    /// clock for the tokens it watched land, and the span between the *first* and the
    /// *last* stamped move is what decides whether a run was paced. A test cannot wait
    /// out a human gap, so the moves already in the log are shifted one gap into the
    /// past before the next one lands: that is exactly what a slow player's log looks
    /// like to the server, and it keeps the gap between two real flushes.
    async fn stream_moves(app: &Router, state: &AppState, token: &str, sid: &str, moves: &[Value]) {
        for i in 1..=moves.len() {
            if i > 1 {
                let gap = (MIN_MS_PER_MOVE + 20) as i64;
                state.write(|st| {
                    if let Some(s) = st.sessions.get_mut(sid) {
                        for m in s.move_log.iter_mut() {
                            m.at_ms -= gap;
                        }
                    }
                });
            }
            let (s, v) = call(app, "POST", &format!("/api/sessions/{}/move", sid), Some(token), Some(json!({"moves": moves[..i].to_vec()}))).await;
            assert_eq!(s, StatusCode::OK, "the move stream was rejected: {}", v);
            assert_eq!(v["logged"], json!(i), "the server did not log every streamed move: {}", v);
        }
    }

    /// Stream a whole solution in one request, as a script posting what it solved
    /// offline would: every token lands on the same millisecond.
    async fn stream_moves_burst(app: &Router, token: &str, sid: &str, moves: &[Value]) {
        let (s, v) = call(app, "POST", &format!("/api/sessions/{}/move", sid), Some(token), Some(json!({"moves": moves}))).await;
        assert_eq!(s, StatusCode::OK, "the move stream was rejected: {}", v);
        assert_eq!(v["logged"], json!(moves.len()), "the server did not log every streamed move: {}", v);
    }

    /// Pretend the session was opened `ms` ago, so a completion posted right away
    /// is judged at the pace a real player would have held. The tests drive the API
    /// as fast as a script would, which the pacing rule rightly refuses to record.
    fn backdate_session(state: &AppState, sid: &str, ms: i64) {
        state.write(|st| {
            if let Some(s) = st.sessions.get_mut(sid) {
                s.started_at_ms -= ms;
                s.started_at -= ms / 1000;
            }
        });
    }

    /// Move a race clock back `ms` milliseconds in *both* clocks. The clamp reads
    /// the millisecond start when it exists, so a test that only backdates the
    /// second timestamp would be judging the race by ~0 ms of elapsed time.
    fn backdate_room(state: &AppState, rid: &str, ms: i64) {
        state.write(|st| {
            if let Some(r) = st.rooms.get_mut(rid) {
                r.started_at_ms -= ms;
                r.started_at -= ms / 1000;
            }
        });
    }

    /// Play a session the way the browser does on the smallest board there is:
    /// give it a one-move scramble, stream the one move that solves it and return
    /// the proof. A prize now needs a pace the server watched, so a test that is
    /// not measuring the pace still has to stream something; a one-move board has
    /// no gap to measure, which keeps these tests about the rewards.
    async fn play_one_move_board(app: &Router, state: &AppState, token: &str, sid: &str) -> Vec<Value> {
        use rubhysant_core::{canonical_token, find_puzzle, parse_token, scramble_tokens, Puzzle};
        let (puzzle_id, seed) = state.read(|st| {
            let s = st.sessions.get(sid).expect("session exists");
            (s.puzzle_id.clone(), s.seed)
        });
        let def = find_puzzle(&puzzle_id).expect("puzzle def");
        let puzzle = Puzzle::new(def.kind.clone()).expect("puzzle builds");
        // One generator move as the answer; the scramble is its inverse, so the
        // board is solved by the one move without needing an automated solver
        // (the daily puzzle has none).
        let answer = scramble_tokens(&puzzle, 1, seed.wrapping_add(7)).remove(0);
        let mv = parse_token(&puzzle, &answer).expect("generator token parses").remove(0);
        let scr = canonical_token(&mv.inverse());
        state.write(|st| {
            if let Some(s) = st.sessions.get_mut(sid) {
                s.scramble = vec![scr];
            }
        });
        let proof = vec![json!(answer)];
        stream_moves(app, state, token, sid, &proof).await;
        proof
    }

    /// The moves that solve a session's own scramble, computed locally from the
    /// core crate so a test can finish a run without touching the API solver.
    fn session_proof(state: &AppState, sid: &str) -> Vec<Value> {
        use rubhysant_core::{find_puzzle, parse_token, solve_tokens, Puzzle};
        let (puzzle_id, scramble) = state.read(|st| {
            let s = st.sessions.get(sid).expect("session exists");
            (s.puzzle_id.clone(), s.scramble.clone())
        });
        let def = find_puzzle(&puzzle_id).expect("puzzle def");
        let puzzle = Puzzle::new(def.kind.clone()).expect("puzzle builds");
        let mut arr = puzzle.solved_state();
        for tok in &scramble {
            for mv in parse_token(&puzzle, tok).expect("scramble token parses") {
                puzzle.apply_move(&mut arr, &mv).expect("scramble applies");
            }
        }
        solve_tokens(&puzzle, &arr).expect("scramble solves").into_iter().map(|t| json!(t)).collect()
    }

    #[tokio::test]
    async fn client_drawn_board_cannot_write_a_personal_record() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "board_drawer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();

        // 1. A free session that overrides seed and scramble_len: the client picked
        // a one-move cube-2 board, so its 1 ms "record" must not survive.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free", "scramble_len": 1, "seed": 7}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["custom_board"], json!(true), "{:?}", v["session"]);
        assert_eq!(v["session"]["scramble"].as_array().unwrap().len(), 1);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], json!(false), "a hand-picked board is still a clean run: {:?}", v);
        assert_eq!(v["recorded"], json!(false), "a hand-picked board must not record: {:?}", v);
        assert_eq!(v["run"]["recorded"], json!(false), "{:?}", v["run"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "a hand-picked board must not set stats.best: {:?}", me["user"]["stats"]["best"]);
        assert!(me["user"]["achievements"].as_array().unwrap().iter().all(|a| a != "mosaic-master"), "a hand-picked board must not unlock a record achievement: {:?}", me["user"]["achievements"]);
        let (s, lb) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(lb["rows"].as_array().unwrap().iter().all(|r| r["user_id"] != uid.as_str()), "a hand-picked board must not reach the leaderboard: {:?}", lb["rows"]);

        // 2. The same leak one field over: a catalog-length board with a client-chosen
        // seed can be pre-solved offline and replayed for a clean fast run.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free", "seed": 11}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["custom_board"], json!(true), "{:?}", v["session"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "a client-chosen seed must not record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "a client-chosen seed must not set stats.best: {:?}", me["user"]["stats"]["best"]);

        // 3. A user-built expedition shorter than the catalog board is the same
        // hole, and the solver-free finish on it must not record either.
        let (s, v) = call(&app, "POST", "/api/expeditions", Some(&token), Some(json!({"title": "Papan Sepele", "puzzle_id": "cube-2", "scramble_len": 1, "par_moves": 4, "par_time_ms": 60_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let xid = v["expedition"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "expedition", "expedition_id": xid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "a sub-catalog expedition board must not record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "a sub-catalog expedition board must not set stats.best: {:?}", me["user"]["stats"]["best"]);

        // 4. A plain free run - the board the server drew, at catalog length - still
        // records its best time and takes its leaderboard place.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["custom_board"], json!(false), "{:?}", v["session"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "{:?}", v);
        assert_eq!(v["paced"], json!(true), "{:?}", v);
        assert_eq!(v["witnessed"], json!(true), "a record needs a pace the server watched: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        let best = me["user"]["stats"]["best"].get("cube-2").cloned().expect("a server-drawn clean run still writes stats.best");
        let best_ms = best.as_u64().unwrap();
        assert!(best_ms >= 1 && best_ms <= 30_000, "the record is the server-clamped time: {:?}", best);
        let (s, lb) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(lb["rows"].as_array().unwrap().iter().any(|r| r["user_id"] == uid.as_str() && r["time_ms"] == json!(best_ms)), "a server-drawn clean run still reaches the leaderboard: {:?}", lb["rows"]);
    }

    #[tokio::test]
    async fn a_hand_drawn_free_board_pays_a_practice_consolation() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "board_farmer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // 1. A one-move cube-3 the client drew itself: pre-solved, the same inverted
        // token replayed forever. It cannot record (previous cycle), and it must not
        // be a prize either: a tenth of the XP and no credits.
        let mut drawn_xp = 0u64;
        let mut drawn_credits = 0u64;
        for _ in 0..3 {
            let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-3", "mode": "free", "scramble_len": 1, "seed": 424242}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            assert_eq!(v["session"]["custom_board"], json!(true), "{:?}", v["session"]);
            let sid = v["session"]["id"].as_str().unwrap().to_string();
            let proof = session_proof(&state, &sid);
            backdate_session(&state, &sid, 600_000);
            let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 3000}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            assert_eq!(v["recorded"], json!(false), "{:?}", v);
            assert_eq!(v["custom_board"], json!(true), "{:?}", v);
            assert_eq!(v["rewards"]["xp"], json!(2), "a drawn board pays a tenth of 10 + 5*3: {:?}", v["rewards"]);
            assert_eq!(v["rewards"]["credits"], json!(0), "a drawn board pays no credits: {:?}", v["rewards"]);
            drawn_xp += v["rewards"]["xp"].as_u64().unwrap();
            drawn_credits += v["rewards"]["credits"].as_u64().unwrap();
        }
        assert_eq!(drawn_xp, 6, "three hand-drawn clears must not be a faucet");
        assert_eq!(drawn_credits, 0, "three hand-drawn clears must not mint credits");

        // 2. The board the server drew, same puzzle, still pays the full prize.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["custom_board"], json!(false), "{:?}", v["session"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "{:?}", v);
        assert_eq!(v["custom_board"], json!(false), "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(20), "a server-drawn free run still pays 10 + 5*2: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(9), "a server-drawn free run still pays 5 + 2*2: {:?}", v["rewards"]);
    }

    /// A notification is stored with the Indonesian sentence it has always
    /// carried *and* the language-neutral key + vars the client renders instead,
    /// so a player who switched the app to English no longer reads Indonesian in
    /// the bell menu. The keys themselves are gated by scripts/check-i18n.mjs.
    #[tokio::test]
    async fn notifications_carry_a_translatable_key_and_its_vars() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "notif_lang", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // The welcome note names its key and keeps the stored fallback text.
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let notes = v["user"]["notifications"].as_array().unwrap().clone();
        let welcome = notes.iter().find(|n| n["kind"] == json!("welcome")).expect("a welcome notification");
        assert_eq!(welcome["key"], json!("notif.welcome"), "{:?}", welcome);
        assert_eq!(welcome["title"], json!("Selamat datang di RUBHYSANT"), "the fallback text stays: {:?}", welcome);
        assert!(welcome["vars"].is_object(), "{:?}", welcome);

        // An unwitnessed free lap announces itself with a reason key, not a
        // sentence: the client translates both the title and the reason.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "{:?}", v);

        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let notes = v["user"]["notifications"].as_array().unwrap().clone();
        let lap = notes.iter().find(|n| n["key"] == json!("notif.practice.lap")).expect("a practice-lap notification");
        assert_eq!(lap["vars"]["why"], json!("notif.why.unlogged"), "the reason travels as a key: {:?}", lap);
        assert_eq!(lap["kind"], json!("practice"), "{:?}", lap);
        assert!(
            lap["title"].as_str().unwrap().starts_with("Putaran latihan"),
            "the stored fallback sentence is unchanged: {:?}",
            lap["title"]
        );
    }

    /// The live activity feed is server-written text too: every row carries a
    /// language-neutral `key` and the values the sentence is built from, next to
    /// the Indonesian sentence the older clients still read from `text`.
    #[tokio::test]
    async fn activity_rows_carry_a_translatable_key_and_its_vars() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let mut hub = state.subscribe();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "act_lang", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // A clean paced free run broadcasts an activity row with a key.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);

        let mut seen_finish = false;
        while let Ok(ev) = hub.try_recv() {
            if ev["type"] == json!("activity") {
                assert_eq!(ev["key"], json!("act.finish"), "every activity broadcast names a key: {:?}", ev);
                assert!(ev["vars"]["name"].as_str().unwrap().starts_with("act_lang"), "{:?}", ev);
                assert_eq!(ev["puzzle_id"], json!("cube-2"), "{:?}", ev);
                assert!(ev["text"].as_str().unwrap().contains("menyelesaikan"), "the fallback sentence stays: {:?}", ev);
                seen_finish = true;
            }
        }
        assert!(seen_finish, "the completion broadcast an activity row");

        // Publishing a community event broadcasts the same shape.
        let (s, v) = call(&app, "POST", "/api/events", Some(&token), Some(json!({"title": "Pacu Aktivitas", "puzzle_id": "cube-2", "duration_hours": 4}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let mut seen_event = false;
        while let Ok(ev) = hub.try_recv() {
            if ev["type"] == json!("activity") {
                assert_eq!(ev["key"], json!("act.event"), "{:?}", ev);
                assert_eq!(ev["vars"]["title"], json!("Pacu Aktivitas"), "{:?}", ev);
                seen_event = true;
            }
        }
        assert!(seen_event, "the event creation broadcast an activity row");

        // The feed in GET /api/universe carries the same key and vars, so the
        // Observatory renders it in the player's language.
        let (s, v) = call(&app, "GET", "/api/universe", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["activity"].as_array().unwrap().iter().find(|a| a["key"] == json!("act.solve")).expect("a solve row in the feed").clone();
        assert!(row["vars"]["name"].as_str().unwrap().starts_with("act_lang"), "{:?}", row);
        assert_eq!(row["vars"]["time"], json!("30.0"), "{:?}", row);
        assert_eq!(row["puzzle_id"], json!("cube-2"), "{:?}", row);
        assert!(row["text"].as_str().unwrap().contains("menaklukkan"), "the fallback sentence stays: {:?}", row);
    }

    /// A rank title is server-written text: the level-up notification, the
    /// completion rewards, `public_user` and the XP ladder all carried the
    /// Indonesian sentence only, so an English-mode player read `Gelar:
    /// Penjelajah` in the bell and `Penjelajah` under the level chip. Every one
    /// of those shapes now reports the key next to the sentence, and the client
    /// renders it through rankText(). The keys are gated by check-i18n.mjs.
    #[tokio::test]
    async fn rank_titles_carry_a_translatable_key() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "rank_lang", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // public_user reports the sentence and the key.
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["user"]["rank"], json!("Pengembara"), "{:?}", v["user"]);
        assert_eq!(v["user"]["rank_key"], json!("rank.wanderer"), "{:?}", v["user"]);
        let uid = v["user"]["id"].as_str().unwrap().to_string();

        // One XP short of level 3: a free cube-2 clear levels the player up and
        // the title becomes Penjelajah - announced by key, not by sentence.
        state.write(|st| {
            if let Some(u) = st.users.get_mut(&uid) {
                u.xp = 479;
            }
        });
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = play_one_move_board(&app, &state, &token, &sid).await;
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["level_up"], json!(true), "{:?}", v["rewards"]);
        assert_eq!(v["rewards"]["rank"], json!("Penjelajah"), "{:?}", v["rewards"]);
        assert_eq!(v["rewards"]["rank_key"], json!("rank.explorer"), "{:?}", v["rewards"]);

        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let notes = v["user"]["notifications"].as_array().unwrap().clone();
        let up = notes.iter().find(|n| n["key"] == json!("notif.level.up")).expect("a level-up notification");
        assert_eq!(up["vars"]["rank"], json!("rank.explorer"), "the new title travels as a key: {:?}", up);
        assert!(up["body"].as_str().unwrap().contains("Penjelajah"), "the stored fallback keeps the sentence: {:?}", up);

        // The XP ladder carries the same pair for every row.
        let (s, v) = call(&app, "GET", "/api/leaderboards?scope=xp", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["rows"].as_array().unwrap().iter().find(|r| r["user_id"] == json!(uid)).expect("the player on the xp ladder").clone();
        assert_eq!(row["rank_title"], json!("Penjelajah"), "{:?}", row);
        assert_eq!(row["rank_title_key"], json!("rank.explorer"), "{:?}", row);
    }

    /// The last server-written text a player still saw in Indonesian was the API
    /// error itself: every toast in the client printed the raw `error` sentence,
    /// so an English-mode player reported a bug and read `Papan tidak ditemukan`.
    /// Every message the server writes itself now carries an `err.*` key next to
    /// the sentence (rendered by errorText() in the client), while a message built
    /// from a runtime value keeps the sentence alone - the client falls back to it.
    #[tokio::test]
    async fn api_errors_carry_a_translatable_key() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "err_lang", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // A message the server writes itself comes with its key.
        let (s, v) = call(&app, "GET", "/api/puzzles/nope", Some(&token), None).await;
        assert_eq!(s, StatusCode::NOT_FOUND, "{:?}", v);
        assert_eq!(v["error"], json!("Puzzle tidak ditemukan"), "the sentence stays as the fallback: {:?}", v);
        assert_eq!(v["error_key"], json!("err.puzzle.not_found"), "{:?}", v);

        // The same for a guard clause and the invalid-session sentinel.
        let (s, v) = call(&app, "GET", "/api/me", None, None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED, "{:?}", v);
        assert_eq!(v["error_key"], json!("err.auth.session_invalid"), "{:?}", v);
        assert_eq!(v["error"], json!("Sesi tidak valid. Silakan masuk kembali."), "{:?}", v);

        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "err_lang", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "{:?}", v);
        assert_eq!(v["error_key"], json!("err.auth.username_taken"), "{:?}", v);

        // A message built from a runtime value carries no key: the client shows
        // the sentence, because there is nothing stable to translate from.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": ["ZZZZZZ"], "elapsed_ms": 5000}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST, "{:?}", v);
        assert!(v["error"].as_str().unwrap().contains("Gerakan tidak valid"), "{:?}", v);
        assert!(v.get("error_key").is_none(), "a dynamic message carries no key: {:?}", v);
    }

    /// The free board is drawn server-side, but the moves only arrive with the
    /// finish: a script could create a free session, solve the drawn board with the
    /// bundled solver and complete it in a loop for 20 XP and 9 credits each time.
    /// The prize is now one clean, paced clear of a puzzle per UTC day.
    #[tokio::test]
    async fn a_free_board_pays_its_prize_once_per_puzzle_per_day() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "free_farmer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // 1. First clean, paced clear of a server-drawn cube-2 (difficulty 2) pays
        // 10 + 5*2 XP and 5 + 2*2 credits.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(20), "the first free clear of the day pays the prize: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(9), "{:?}", v["rewards"]);
        assert_eq!(v["free_progress"]["first_clear"], json!(true), "{:?}", v["free_progress"]);
        assert_eq!(v["free_progress"]["prize_paid"], json!(true), "{:?}", v["free_progress"]);
        assert_eq!(v["free_progress"]["counted"], json!(true), "{:?}", v["free_progress"]);

        // 2. A second clean, paced clear of the same puzzle on the same day is a
        // practice lap: a tenth of the XP, no credits, but it still records a best.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid2);
        backdate_session(&state, &sid2, 600_000);
        stream_moves(&app, &state, &token, &sid2, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 20_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(2), "a same-day free repeat pays a tenth: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "a same-day free repeat pays no credits: {:?}", v["rewards"]);
        assert_eq!(v["free_progress"]["first_clear"], json!(false), "{:?}", v["free_progress"]);
        assert_eq!(v["free_progress"]["prize_paid"], json!(false), "{:?}", v["free_progress"]);
        assert_eq!(v["recorded"], json!(true), "a paced repeat is still a clean record: {:?}", v);

        // 3. A different puzzle on the same day still pays its own full prize.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-3", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid3 = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid3);
        backdate_session(&state, &sid3, 600_000);
        stream_moves(&app, &state, &token, &sid3, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid3), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 40_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(25), "a different puzzle pays 10 + 5*3: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(11), "a different puzzle pays 5 + 2*3: {:?}", v["rewards"]);
        assert_eq!(v["free_progress"]["prize_paid"], json!(true), "{:?}", v["free_progress"]);

        // 4. Yesterday's prize does not block today's: a stored earlier day pays again.
        state.write(|st| {
            if let Some(u) = st.users.values_mut().find(|u| u.username == "free_farmer") {
                u.free_prize_day.insert("cube-2".into(), "2001-01-01".into());
            }
        });
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid4 = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid4);
        backdate_session(&state, &sid4, 600_000);
        stream_moves(&app, &state, &token, &sid4, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid4), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 25_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(20), "a new UTC day pays the prize again: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(9), "{:?}", v["rewards"]);
        assert_eq!(v["free_progress"]["prize_paid"], json!(true), "{:?}", v["free_progress"]);
    }

    /// The prize rules are only ever explained *after* a run - from a chip on the
    /// result card - so a player could spend twenty moves on a board that could no
    /// longer pay and only find out at the end. `GET /api/me` now publishes the
    /// state the completion code branches on, so the Play page can say it before
    /// the first move. This test drives the real prize path and requires the
    /// published numbers to follow it.
    #[tokio::test]
    async fn prize_state_publishes_what_todays_rules_still_allow() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "prize_reader", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let today = crate::today_utc(crate::now());

        // 1. A fresh account: nothing claimed yet and the whole daily budget open.
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ps = &v["prize_state"];
        assert_eq!(ps["date"], json!(today), "{:?}", ps);
        assert_eq!(ps["free_claimed_today"], json!([]), "{:?}", ps);
        assert_eq!(ps["daily_claimed"], json!(false), "{:?}", ps);
        assert_eq!(ps["consolations_left"], json!(crate::model::MAX_CONSOLATIONS_PER_DAY), "{:?}", ps);
        assert_eq!(ps["room_races_left"], json!(crate::model::MAX_ROOM_PRIZES_PER_DAY), "{:?}", ps);
        assert_eq!(ps["min_ms_per_move"], json!(MIN_MS_PER_MOVE), "{:?}", ps);

        // 2. A clean, paced free clear of cube-2 spends that puzzle's prize and
        // nothing else: the published state names the puzzle and no consolation
        // was used.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["free_progress"]["prize_paid"], json!(true), "{:?}", v["free_progress"]);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ps = &v["prize_state"];
        assert_eq!(ps["free_claimed_today"], json!(["cube-2"]), "the puzzle whose prize was paid today: {:?}", ps);
        assert_eq!(ps["daily_claimed"], json!(false), "a free clear does not claim the daily board: {:?}", ps);
        assert_eq!(ps["consolations_left"], json!(crate::model::MAX_CONSOLATIONS_PER_DAY), "the first clear paid the prize, not a consolation: {:?}", ps);

        // 3. A same-day repeat of the same puzzle is a practice lap, so the budget
        // the consolations come out of drops by one.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid2);
        backdate_session(&state, &sid2, 600_000);
        stream_moves(&app, &state, &token, &sid2, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 20_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["free_progress"]["prize_paid"], json!(false), "{:?}", v["free_progress"]);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ps = &v["prize_state"];
        assert_eq!(ps["consolations_left"], json!(crate::model::MAX_CONSOLATIONS_PER_DAY - 1), "a practice lap spends one consolation: {:?}", ps);
        assert_eq!(ps["free_claimed_today"], json!(["cube-2"]), "{:?}", ps);

        // 4. A spent budget and a claimed daily board read as zero:
        // the field is the same counter `claim_consolation` and the daily branch use.
        state.write(|st| {
            if let Some(u) = st.users.values_mut().find(|u| u.username == "prize_reader") {
                u.consolation_day = today.clone();
                u.consolation_count = crate::model::MAX_CONSOLATIONS_PER_DAY;
                u.room_prize_day = today.clone();
                u.room_prize_count = crate::model::MAX_ROOM_PRIZES_PER_DAY;
                u.daily.insert(today.clone(), crate::model::DailyAttempt { best_time_ms: 5000, best_moves: 9 });
            }
        });
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ps = &v["prize_state"];
        assert_eq!(ps["consolations_left"], json!(0), "{:?}", ps);
        assert_eq!(ps["room_races_left"], json!(0), "{:?}", ps);
        assert_eq!(ps["daily_claimed"], json!(true), "{:?}", ps);

        // 5. Yesterday's counters do not carry over: a fresh UTC day opens the budget.
        state.write(|st| {
            if let Some(u) = st.users.values_mut().find(|u| u.username == "prize_reader") {
                u.consolation_day = "2001-01-01".into();
                u.room_prize_day = "2001-01-01".into();
            }
        });
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ps = &v["prize_state"];
        assert_eq!(ps["consolations_left"], json!(crate::model::MAX_CONSOLATIONS_PER_DAY), "a new day opens the consolation budget: {:?}", ps);
        assert_eq!(ps["room_races_left"], json!(crate::model::MAX_ROOM_PRIZES_PER_DAY), "a new day opens the race allowance: {:?}", ps);
    }

    /// A board's rule reached the player only *after* the run, as a chip on the
    /// result card - and the panel's own guess from `prize_state` knew nothing
    /// about a hand-drawn board, an own event, an already cleared event challenge
    /// or an expedition. `POST /api/sessions` now answers with `prize_hint`, built
    /// from the same fields the completion branches on, so this board's rule is on
    /// screen before the first move. This test drives the real boards and requires
    /// the hint to agree with what the completion then does.
    #[tokio::test]
    async fn session_prize_hint_names_the_rule_before_the_first_move() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "hint_author", "password": "hintpw1234"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let author = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "hint_visitor", "password": "hintpw1234"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let visitor = v["token"].as_str().unwrap().to_string();
        let today = crate::today_utc(crate::now());

        // 1. A server-drawn free board on a fresh account: the full prize is open,
        // and the clear really does pay it.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"]["status"], json!("open"), "{:?}", v["prize_hint"]);
        assert!(v["prize_hint"]["reason"].is_null(), "{:?}", v["prize_hint"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &visitor, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&visitor), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["free_progress"]["prize_paid"], json!(true), "the board the hint called open really pays: {:?}", v["free_progress"]);

        // 2. The same board again today is a practice lap, and the session says so
        // instead of leaving it to the result card.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "free_claimed"}), "{:?}", v["prize_hint"]);

        // 3. A board the player drew is a practice lap - the rule the panel's own
        // `prize_state` guess missed, because that board was never claimed at all.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(json!({"puzzle_id": "cube-3", "mode": "free", "seed": 424242, "scramble_len": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["custom_board"], json!(true), "{:?}", v["session"]);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "custom_board"}), "{:?}", v["prize_hint"]);

        // 4. An event: the author's own board, a visitor's first clear, then the
        // same visitor's repeat - the last one is the rule a player could not read
        // anywhere before the run.
        let (s, v) = call(&app, "POST", "/api/events", Some(&author), Some(json!({"title": "Pesta Petunjuk", "puzzle_id": "cube-2", "duration_hours": 4}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let eid = v["event"]["id"].as_str().unwrap().to_string();
        let cid = v["event"]["challenges"][0]["id"].as_str().unwrap().to_string();
        let event_body = json!({"mode": "event", "event_id": eid, "challenge_id": cid});
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&author), Some(event_body.clone())).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "own_event"}), "{:?}", v["prize_hint"]);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(event_body.clone())).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "open", "reason": null}), "{:?}", v["prize_hint"]);
        let v = play_event_challenge(&app, &state, &visitor, &eid, &cid).await;
        assert_eq!(v["event_progress"]["counted"], json!(true), "the challenge the hint called open really counts: {:?}", v["event_progress"]);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(event_body)).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "event_cleared"}), "{:?}", v["prize_hint"]);

        // 5. An expedition: the author's own board, a visitor's first clear, then
        // the visitor's repeat.
        let (s, v) = call(&app, "POST", "/api/expeditions", Some(&author), Some(json!({"title": "Papan Petunjuk", "puzzle_id": "cube-2", "scramble_len": 1, "par_moves": 4, "par_time_ms": 60_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let xid = v["expedition"]["id"].as_str().unwrap().to_string();
        let exp_body = json!({"mode": "expedition", "expedition_id": xid});
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&author), Some(exp_body.clone())).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "own_expedition"}), "{:?}", v["prize_hint"]);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(exp_body.clone())).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "open", "reason": null}), "{:?}", v["prize_hint"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &visitor, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&visitor), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["expedition_progress"]["counted"], json!(true), "the expedition the hint called open really counts: {:?}", v["expedition_progress"]);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(exp_body)).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "expedition_cleared"}), "{:?}", v["prize_hint"]);

        // 6. A spent race allowance: the session that opens after it says the race
        // is a practice lap, from the same counters `claim_room_prize` reads.
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&visitor), Some(json!({"puzzle_id": "cube-3", "name": "Petunjuk", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let room_body = json!({"puzzle_id": "cube-3", "mode": "room", "room_id": rid});
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(room_body.clone())).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "open", "reason": null}), "a fresh race allowance is open: {:?}", v["prize_hint"]);
        state.write(|st| {
            if let Some(u) = st.users.values_mut().find(|u| u.username == "hint_visitor") {
                u.room_prize_day = today.clone();
                u.room_prize_count = crate::model::MAX_ROOM_PRIZES_PER_DAY;
            }
        });
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(room_body)).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "room_allowance"}), "{:?}", v["prize_hint"]);
    }

    /// A practice lap is a courtesy, not an income: the consolation (a tenth of
    /// the prize, no credits) stops after `MAX_CONSOLATIONS_PER_DAY` payments, so a
    /// script cannot loop one solved hand-drawn board for endless XP.
    #[tokio::test]
    async fn practice_consolations_stop_after_the_daily_budget() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "loop_farmer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let budget = crate::model::MAX_CONSOLATIONS_PER_DAY;
        for i in 0..(budget + 2) {
            let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-3", "mode": "free", "scramble_len": 1, "seed": 424242}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            assert_eq!(v["session"]["custom_board"], json!(true), "{:?}", v["session"]);
            let sid = v["session"]["id"].as_str().unwrap().to_string();
            let proof = session_proof(&state, &sid);
            backdate_session(&state, &sid, 600_000);
            let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 3000}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            let xp = v["rewards"]["xp"].as_u64().unwrap();
            let credits = v["rewards"]["credits"].as_u64().unwrap();
            assert_eq!(credits, 0, "a hand-drawn board never pays credits: {:?}", v["rewards"]);
            if i < budget {
                assert_eq!(xp, 2, "consolation #{} still pays a tenth: {:?}", i + 1, v["rewards"]);
            } else {
                assert_eq!(xp, 0, "consolation #{} is past the daily budget: {:?}", i + 1, v["rewards"]);
            }
        }
    }

    #[tokio::test]
    async fn a_room_race_prize_is_a_daily_allowance() {
        // A room can be opened, started and rematched by one account alone, so an
        // uncapped race prize was an XP and credit faucet: race a one-member room
        // in a loop and level up in seconds. The prize is a daily allowance now.
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "solo_racer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-3", "name": "Latihan", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        assert_eq!(v["room"]["members"].as_array().unwrap().len(), 1, "the hole was a one-member room: {:?}", v["room"]);
        let budget = crate::model::MAX_ROOM_PRIZES_PER_DAY;
        for lap in 0..(budget + 2) {
            let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            backdate_room(&state, &rid, 600_000);
            let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-3", "mode": "room", "room_id": rid}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            let sid = v["session"]["id"].as_str().unwrap().to_string();
            let proof = session_proof(&state, &sid);
            stream_moves(&app, &state, &token, &sid, &proof).await;
            let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 4500}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            assert_eq!(v["paced"], json!(true), "the lap is paced: {:?}", v);
            assert_eq!(v["room_progress"]["counted"], json!(true), "{:?}", v["room_progress"]);
            if lap < budget {
                assert_eq!(v["rewards"]["xp"], json!(32), "lap #{} pays the race prize: {:?}", lap + 1, v["rewards"]);
                assert_eq!(v["rewards"]["credits"], json!(19), "{:?}", v["rewards"]);
                assert_eq!(v["room_progress"]["prize_paid"], json!(true), "{:?}", v["room_progress"]);
            } else {
                assert_eq!(v["rewards"]["xp"], json!(3), "lap #{} past the allowance pays a consolation: {:?}", lap + 1, v["rewards"]);
                assert_eq!(v["rewards"]["credits"], json!(0), "a practice lap pays no credits: {:?}", v["rewards"]);
                assert_eq!(v["room_progress"]["prize_paid"], json!(false), "{:?}", v["room_progress"]);
            }
            let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&token), None).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
        }
        // A new UTC day opens the allowance again.
        state.write(|st| {
            if let Some(u) = st.users.values_mut().find(|u| u.username == "solo_racer") {
                u.room_prize_day = "2001-01-01".into();
            }
        });
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        backdate_room(&state, &rid, 600_000);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-3", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 4500}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(32), "a new day pays the race prize again: {:?}", v["rewards"]);
    }

    #[tokio::test]
    async fn impossible_pace_cannot_write_a_personal_record() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "pace_tester", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();

        // 1. The script-shaped solve: create a session, answer the proof within the
        // same instant and claim 1 ms. The server cannot see the moves land, but it
        // can see that 20 moves in ~0 ms was never played on the board.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof.clone(), "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["paced"], json!(false), "a sub-millisecond-per-move solve is not a pace: {:?}", v);
        assert_eq!(v["recorded"], json!(false), "an impossible pace must not record: {:?}", v);
        assert_eq!(v["run"]["paced"], json!(false), "{:?}", v["run"]);
        assert!(v["rewards"]["xp"].as_u64().unwrap() > 0, "the run still pays out: {:?}", v["rewards"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "an impossible pace must not set stats.best: {:?}", me["user"]["stats"]["best"]);
        assert!(me["user"]["achievements"].as_array().unwrap().iter().all(|a| a != "mosaic-master"), "a record achievement must stay locked: {:?}", me["user"]["achievements"]);
        let (s, lb) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2", None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(lb["rows"].as_array().unwrap().iter().all(|r| r["user_id"] != uid.as_str()), "an impossible pace must not reach the leaderboard: {:?}", lb["rows"]);

        // 2. The same board at a pace a player could hold: the clock has to have run
        // for the record to count.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["paced"], json!(true), "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "a plausible pace may record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_some(), "a plausible pace still writes stats.best: {:?}", me["user"]["stats"]["best"]);

        // 3. A trial clear posted in the same instant earns no stars, the same rule
        // the assisted gate already follows.
        let trial = rubhysant_core::trials_ref().iter().find(|t| t.puzzle_id == "cube-2").cloned().expect("cube-2 trial");
        let tid = trial.id.clone();
        state.write(|st| {
            for u in st.users.values_mut() {
                for req in &trial.requires {
                    u.progress.entry(req.clone()).or_insert(TrialProgress { stars: 1, best_time_ms: 60_000, best_moves: 40, cleared_at: 0 });
                }
            }
        });
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "trial", "trial_id": tid.clone()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["trial_progress"]["counted"], json!(false), "an impossible pace must not count as a trial clear: {:?}", v["trial_progress"]);
        assert_eq!(v["trial_progress"]["stars"], 0, "{:?}", v["trial_progress"]);
        assert_eq!(v["trial_progress"]["paced"], json!(false), "{:?}", v["trial_progress"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["progress"].get(&tid).is_none(), "an impossible pace must not create a trial record: {:?}", me["user"]["progress"]);
    }

    #[tokio::test]
    async fn impossible_pace_cannot_claim_an_event_challenge() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        // The event is published by someone else, so the pace is the only thing this
        // test is measuring (an own-event clear is refused for a different reason).
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "event_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "event_pacer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();

        // A one-challenge event: completing the challenge also claims its bonus.
        let (s, v) = call(&app, "POST", "/api/events", Some(&host), Some(json!({"title": "Pacu Cepat", "puzzle_id": "cube-2", "duration_hours": 4}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let eid = v["event"]["id"].as_str().unwrap().to_string();
        let cid = v["event"]["challenges"][0]["id"].as_str().unwrap().to_string();

        // 1. The script-shaped solve: prove the board and claim 1 ms. It pays out, but
        // the challenge must stay open: no `completed`, no event clock, no bonus.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "event", "event_id": eid, "challenge_id": cid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["paced"], json!(false), "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "{:?}", v);
        assert_eq!(v["event_progress"]["counted"], json!(false), "{:?}", v["event_progress"]);
        assert!(v["event_progress"]["completed"].as_array().unwrap().is_empty(), "an impossible pace must not complete the challenge: {:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["bonus_claimed"], json!(false), "an impossible pace must not claim the bonus: {:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["total_time_ms"], json!(0), "an impossible pace must not write the event clock: {:?}", v["event_progress"]);
        let (s, evs) = call(&app, "GET", "/api/events", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        let ev = evs["events"].as_array().unwrap().iter().find(|e| e["id"] == json!(eid)).cloned().expect("event listed");
        assert!(ev["leaderboard"].as_array().unwrap().iter().all(|r| r["user_id"] != json!(uid)), "an impossible pace must not take an event board place: {:?}", ev["leaderboard"]);
        let (s, lb) = call(&app, "GET", &format!("/api/leaderboards?scope=event&ref_id={}", eid), None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(lb["rows"].as_array().unwrap().is_empty(), "the event scope board must stay empty: {:?}", lb["rows"]);

        // 2. The same challenge at a pace a player could hold counts as before, bonus included.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "event", "event_id": eid, "challenge_id": cid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["paced"], json!(true), "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "{:?}", v);
        assert_eq!(v["event_progress"]["counted"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["completed"], json!([cid]), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["bonus_claimed"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["total_time_ms"], json!(30_000), "{:?}", v["event_progress"]);
        let (s, evs) = call(&app, "GET", "/api/events", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        let ev = evs["events"].as_array().unwrap().iter().find(|e| e["id"] == json!(eid)).cloned().expect("event listed");
        let row = ev["leaderboard"].as_array().unwrap().iter().find(|r| r["user_id"] == json!(uid)).cloned();
        let row = row.unwrap_or_else(|| panic!("a plausible pace reaches the event board: {:?}", ev["leaderboard"]));
        assert_eq!(row["rank"], json!(1), "{:?}", row);
        assert_eq!(row["total_time_ms"], json!(30_000), "{:?}", row);
    }

    /// Play an event challenge to a clean, plausibly paced finish and return the
    /// completion response.
    async fn play_event_challenge(app: &Router, state: &AppState, token: &str, eid: &str, cid: &str) -> serde_json::Value {
        let (s, v) = call(app, "POST", "/api/sessions", Some(token), Some(json!({"mode": "event", "event_id": eid, "challenge_id": cid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(state, &sid);
        backdate_session(state, &sid, 600_000);
        stream_moves(app, state, token, &sid, &proof).await;
        let (s, v) = call(app, "POST", &format!("/api/sessions/{}/complete", sid), Some(token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        v
    }

    /// An event is a community board like an expedition: the account that published
    /// it must not be able to author the event and then farm its own reward, challenge
    /// prize and event bonus included, for as many events as it cares to publish.
    #[tokio::test]
    async fn event_author_cannot_claim_their_own_event_reward() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "evt_author", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let author = v["token"].as_str().unwrap().to_string();
        let author_id = v["user"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "evt_visitor", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let visitor = v["token"].as_str().unwrap().to_string();

        // The author publishes a community event: cube-2 (difficulty 2) pays a 76 XP
        // and 52 credit challenge prize plus a 140 XP and 96 credit event bonus.
        let (s, v) = call(&app, "POST", "/api/events", Some(&author), Some(json!({"title": "Pesta Pacu", "puzzle_id": "cube-2", "duration_hours": 4}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let eid = v["event"]["id"].as_str().unwrap().to_string();
        let cid = v["event"]["challenges"][0]["id"].as_str().unwrap().to_string();

        // 1. The author plays their own challenge cleanly and at a plausible pace.
        // It is a board they published themselves, so it pays a consolation, does not
        // complete the challenge, adds nothing to the event clock and claims no bonus.
        let v = play_event_challenge(&app, &state, &author, &eid, &cid).await;
        assert_eq!(v["event_progress"]["own_event"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["counted"], json!(false), "{:?}", v["event_progress"]);
        assert!(v["event_progress"]["completed"].as_array().unwrap().is_empty(), "an author must not complete their own challenge: {:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["bonus_claimed"], json!(false), "an author must not claim the bonus: {:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["total_time_ms"], json!(0), "an author must not write the event clock: {:?}", v["event_progress"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "an author must not be paid credits for their own event: {:?}", v["rewards"]);
        assert!(v["rewards"]["xp"].as_u64().unwrap() <= 76 / 4, "an author gets a consolation, not the prize: {:?}", v["rewards"]);

        // 2. A visitor clearing the same challenge is paid in full, bonus included,
        // so the rule blocks only the self-dealing, not the event.
        let v = play_event_challenge(&app, &state, &visitor, &eid, &cid).await;
        assert_eq!(v["event_progress"]["own_event"], json!(false), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["counted"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["completed"], json!([cid]), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["bonus_claimed"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(76 + 140), "a visitor earns the prize and the bonus: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(52 + 96), "{:?}", v["rewards"]);

        // 3. The author's event board place is untouched by the self-dealing check:
        // only the visitor's clean paced clear is on it.
        let (s, evs) = call(&app, "GET", "/api/events", Some(&author), None).await;
        assert_eq!(s, StatusCode::OK);
        let ev = evs["events"].as_array().unwrap().iter().find(|e| e["id"] == json!(eid)).cloned().expect("event listed");
        assert!(ev["leaderboard"].as_array().unwrap().iter().all(|r| r["user_id"] != json!(author_id)), "the author's own clear must not reach the event board: {:?}", ev["leaderboard"]);
    }

    /// A community board (an event challenge or an expedition) is published by a
    /// player, and nothing bounds how many boards one account can publish: every
    /// "first clear of someone else's board" was therefore a fresh full prize, so
    /// two accounts could turn published boards into an endless faucet (a live
    /// probe paid 216 XP + 148 credits per event, forever). Both halves of that are
    /// bounded here: one publishing allowance a day, and one community prize
    /// allowance a day, shared by events and expeditions.
    #[tokio::test]
    async fn a_community_board_is_not_an_endless_prize_faucet() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "board_author_a", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let author_a = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "board_author_b", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let author_b = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "board_visitor", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let visitor = v["token"].as_str().unwrap().to_string();

        // 1. Publishing is an allowance of its own: four boards a day, and the fifth
        // board - an expedition by the same account - is refused instead of filling
        // the Arena and handing a second account another "first" clear.
        let mut events: Vec<(String, String)> = Vec::new();
        for n in 1..=crate::model::MAX_BOARDS_PER_DAY {
            let (s, v) = call(&app, "POST", "/api/events", Some(&author_a), Some(json!({"title": format!("Panen Komunitas {}", n), "puzzle_id": "cube-2", "duration_hours": 24}))).await;
            assert_eq!(s, StatusCode::OK, "board {} was refused: {:?}", n, v);
            events.push((v["event"]["id"].as_str().unwrap().to_string(), v["event"]["challenges"][0]["id"].as_str().unwrap().to_string()));
        }
        let (s, v) = call(&app, "POST", "/api/events", Some(&author_a), Some(json!({"title": "Panen Komunitas 5", "puzzle_id": "cube-2"}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "a fifth board in one day must be refused: {:?}", v);
        assert_eq!(v["error_key"], json!("err.board.daily_max"), "{:?}", v);
        let (s, v) = call(&app, "POST", "/api/expeditions", Some(&author_a), Some(json!({"title": "Ekspedisi Kelebihan", "puzzle_id": "cube-2"}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "events and expeditions share the one publishing allowance: {:?}", v);

        // A second account still gets its own allowance, so the prize rule below is
        // what has to hold the faucet shut.
        let mut expeditions: Vec<String> = Vec::new();
        for n in 1..=crate::model::MAX_BOARDS_PER_DAY {
            let (s, v) = call(&app, "POST", "/api/expeditions", Some(&author_b), Some(json!({"title": format!("Ekspedisi Panen {}", n), "puzzle_id": "cube-2", "seed": 700_000 + n}))).await;
            assert_eq!(s, StatusCode::OK, "board {} was refused: {:?}", n, v);
            expeditions.push(v["expedition"]["id"].as_str().unwrap().to_string());
        }

        // 2. The day's first six community prizes pay in full: four event challenges
        // (each with its bonus) and two expeditions.
        for (eid, cid) in &events {
            let v = play_event_challenge(&app, &state, &visitor, eid, cid).await;
            assert_eq!(v["event_progress"]["counted"], json!(true), "{:?}", v["event_progress"]);
            assert_eq!(v["rewards"]["xp"], json!(76 + 140), "a counted community prize pays in full: {:?}", v["rewards"]);
        }
        for xid in expeditions.iter().take(2) {
            let v = play_expedition(&app, &state, &visitor, xid).await;
            assert_eq!(v["expedition_progress"]["counted"], json!(true), "{:?}", v["expedition_progress"]);
            assert_eq!(v["rewards"]["credits"], json!(12), "{:?}", v["rewards"]);
        }

        // 3. The allowance is spent: the next board published by anyone is opened as
        // a practice lap (said before the first move) and its clear pays only the
        // consolation - no credits, no completion, no event clock, no record.
        let xid = expeditions[2].clone();
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&visitor), Some(json!({"mode": "expedition", "expedition_id": xid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["prize_hint"], json!({"status": "practice", "reason": "community_allowance"}), "the spent allowance is said before the first move: {:?}", v["prize_hint"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &visitor, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&visitor), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["expedition_progress"]["counted"], json!(false), "past the allowance a community clear is a practice lap: {:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["first_clear"], json!(false), "{:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["completions"], json!(0), "the board must not be marked conquered by a practice lap: {:?}", v["expedition_progress"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "no credits past the allowance: {:?}", v["rewards"]);
        assert!(v["rewards"]["xp"].as_u64().unwrap() <= 21 / 10, "only the consolation: {:?}", v["rewards"]);

        let (s, me) = call(&app, "GET", "/api/me", Some(&visitor), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(me["prize_state"]["community_prizes_left"], json!(0), "the spent allowance is reported: {:?}", me["prize_state"]);
        assert_eq!(me["user"]["xp"].as_u64().unwrap() >= (76 + 140) * 4 + 21 * 2, true, "the six counted prizes were paid: {:?}", me["user"]["xp"]);
    }

    /// A daily board is a ritual, and the number that makes it one is the run of
    /// days behind the player. `daily_streak` reads `User.daily` (written only by
    /// a clean, server-watched daily clear) and both `GET /api/daily` and the
    /// prize state the Play page reads publish it: a run that ended yesterday is
    /// still alive while today is unplayed, today's own clear advances it, and a
    /// missed day ends it without erasing how far the player once got.
    #[tokio::test]
    async fn a_daily_streak_counts_the_days_the_daily_was_really_cleared() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "streak_keeper", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();

        // 0. No daily clear yet: no streak, and the number is published anyway so
        //    the client never has to invent one.
        let (s, v) = call(&app, "GET", "/api/daily", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["streak"], json!({"current": 0, "best": 0, "today_done": false}), "{:?}", v["streak"]);

        // 1. A clear yesterday is a live streak while today is still unplayed - the
        //    day is not over, so the run is not lost until it is.
        let at = now();
        let stamp = |state: &AppState, days: &[i64]| {
            state.write(|st| {
                if let Some(u) = st.users.get_mut(&uid) {
                    for d in days {
                        u.daily.insert(today_utc(at - d * 86_400), DailyAttempt { best_time_ms: 4200, best_moves: 12 });
                    }
                }
            });
        };
        stamp(&state, &[1]);
        let (s, v) = call(&app, "GET", "/api/daily", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["streak"], json!({"current": 1, "best": 1, "today_done": false}), "yesterday's clear keeps the run alive: {:?}", v["streak"]);

        // 2. Today's own clean, paced clear - driven through the real endpoint -
        //    advances the streak, and the Play page's prize state says the same.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = play_one_move_board(&app, &state, &token, &sid).await;
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["daily_progress"]["counted"], json!(true), "{:?}", v["daily_progress"]);
        let (s, v) = call(&app, "GET", "/api/daily", Some(&token), None).await;
        assert_eq!(v["streak"], json!({"current": 2, "best": 2, "today_done": true}), "today's clear advances the streak: {:?}", v["streak"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", me);
        assert_eq!(me["prize_state"]["streak"]["current"], json!(2), "the Play page reads the same number: {:?}", me["prize_state"]);

        // 3. A missed day breaks the run, and the best the player ever built stays
        //    on record: today alone counts 1, while a three-day run six days ago
        //    still reads 3.
        stamp(&state, &[6, 7, 8]);
        state.write(|st| {
            if let Some(u) = st.users.get_mut(&uid) {
                u.daily.remove(&today_utc(at - 86_400));
            }
        });
        let (s, v) = call(&app, "GET", "/api/daily", Some(&token), None).await;
        assert_eq!(v["streak"], json!({"current": 1, "best": 3, "today_done": true}), "a broken run still shows how far it got: {:?}", v["streak"]);
    }

    /// The daily board is one fixed scramble all UTC day: the first clean, paced
    /// clear pays the day's prize, a repeat to improve the best pays a tenth of the
    /// XP and no credits, and an assisted clear pays the same consolation without
    /// touching the day's record.
    #[tokio::test]
    async fn daily_first_clear_pays_the_prize_and_repeats_pay_a_consolation() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "daily_prize", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // 1. First clean, paced clear of the day pays the full daily prize and records the best.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let diff = v["puzzle"]["difficulty"].as_u64().expect("difficulty");
        let base_xp = 25 + diff * 4;
        let base_credits = 15 + diff * 3;
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = play_one_move_board(&app, &state, &token, &sid).await;
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(base_xp), "first daily clear pays the prize: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(base_credits), "{:?}", v["rewards"]);
        assert_eq!(v["daily_progress"]["first_clear"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["prize_paid"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["counted"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["best_time_ms"], json!(1200), "{:?}", v["daily_progress"]);

        // 2. Replaying the same daily board cleanly improves the best but pays only a
        // tenth of the XP and no credits.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof2 = play_one_move_board(&app, &state, &token, &sid2).await;
        backdate_session(&state, &sid2, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token), Some(json!({"moves": proof2, "elapsed_ms": 900}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(base_xp / 10), "a repeat daily pays a consolation: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "a repeat daily pays no credits: {:?}", v["rewards"]);
        assert_eq!(v["daily_progress"]["first_clear"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["prize_paid"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["counted"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["best_time_ms"], json!(900), "a repeat can still improve the best: {:?}", v["daily_progress"]);

        // 3. An assisted clear pays the consolation without touching the day's record.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid3 = v["session"]["id"].as_str().unwrap().to_string();
        state.write(|st| {
            if let Some(sess) = st.sessions.get_mut(&sid3) {
                sess.scramble.clear();
                sess.solver_used = true;
            }
        });
        backdate_session(&state, &sid3, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid3), Some(&token), Some(json!({"moves": [], "elapsed_ms": 500, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], json!(true), "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!((base_xp / 10) / 4), "an assisted daily pays a quarter of the consolation: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "{:?}", v["rewards"]);
        assert_eq!(v["daily_progress"]["counted"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["prize_paid"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["best_time_ms"], json!(900), "an assisted daily must not rewrite the best: {:?}", v["daily_progress"]);
    }

    /// A daily session is dealt a board for one UTC day (`ref_id`). One left open
    /// past midnight used to be judged against the day it was *created*: the
    /// completion wrote `user.daily[yesterday]`, took a place on yesterday's daily
    /// board with a time set today, and - because the consolation budget is
    /// counted per day - stamped the stale date instead of today, so alternating a
    /// stale session with a fresh one reset `consolation_count` on every second
    /// clear and the `MAX_CONSOLATIONS_PER_DAY` cap never applied.
    #[tokio::test]
    async fn a_daily_board_from_another_day_cannot_write_that_day() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "daily_stale", "password": "tolongrahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // A daily board dealt yesterday, finished today.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let diff = v["puzzle"]["difficulty"].as_u64().expect("difficulty");
        let base_xp = 25 + diff * 4;
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = play_one_move_board(&app, &state, &token, &sid).await;
        let yesterday = crate::today_utc(crate::now() - 86_400);
        state.write(|st| {
            if let Some(sess) = st.sessions.get_mut(&sid) {
                sess.ref_id = Some(yesterday.clone());
            }
        });
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "a board from another day cannot record: {:?}", v);
        assert_eq!(v["daily_progress"]["counted"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["stale_day"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["prize_paid"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(base_xp / 10), "a stale board pays only the consolation: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "{:?}", v["rewards"]);

        // Yesterday's board stays empty and yesterday's record stays unwritten.
        let (s, board) = call(&app, "GET", &format!("/api/leaderboards?scope=daily&ref_id={}", yesterday), None, None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(board["rows"].as_array().unwrap().is_empty(), "no place on a board from another day: {:?}", board);
        let (s, runs) = call(&app, "GET", "/api/me/runs", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", runs);
        assert_eq!(runs["runs"][0]["recorded"], json!(false), "{:?}", runs["runs"][0]);

        // The consolation came out of today's budget, not out of the stale day's.
        let (_, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(me["prize_state"]["consolations_left"], json!(crate::MAX_CONSOLATIONS_PER_DAY - 1), "{:?}", me["prize_state"]);
        let (_, me2) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(me2["user"]["daily"], json!({}), "yesterday's record was not written: {:?}", me2["user"]["daily"]);

        // Today's board was not touched by the stale clear, so an honest run on it
        // still pays the day's prize in full.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof2 = play_one_move_board(&app, &state, &token, &sid2).await;
        backdate_session(&state, &sid2, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token), Some(json!({"moves": proof2, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["daily_progress"]["first_clear"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["stale_day"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(base_xp), "today's prize is still there: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(15 + diff * 3), "{:?}", v["rewards"]);
    }

    /// An event is a board that lives for its window only. `session_create` refuses
    /// an event that is not live, but a session opened while it was live could be
    /// finished after the event closed: the ended board still completed the
    /// challenge, added to the event clock, claimed the event bonus and took rank
    /// #1 on a board that had already closed - the official weekly board's champion
    /// with it.
    #[tokio::test]
    async fn an_event_board_from_a_closed_event_cannot_write_that_board() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "event_author_old", "password": "«FREEPI_SECRET:SECRET_230»"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let author = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "event_late_runner", "password": "«FREEPI_SECRET:SECRET_231»"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let runner = v["token"].as_str().unwrap().to_string();

        let (s, v) = call(&app, "POST", "/api/events", Some(&author), Some(json!({"title": "Pesta Kedaluwarsa", "puzzle_id": "cube-2", "duration_hours": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let eid = v["event"]["id"].as_str().unwrap().to_string();
        let cid = v["event"]["challenges"][0]["id"].as_str().unwrap().to_string();
        let prize_xp = v["event"]["challenges"][0]["reward_xp"].as_u64().unwrap();
        let prize_credits = v["event"]["challenges"][0]["reward_credits"].as_u64().unwrap();
        let bonus_xp = v["event"]["reward_xp"].as_u64().unwrap();
        let bonus_credits = v["event"]["reward_credits"].as_u64().unwrap();

        // A session opened while the event is live, finished once it has closed.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&runner), Some(json!({"mode": "event", "event_id": eid, "challenge_id": cid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &runner, &sid, &proof).await;
        state.write(|st| {
            if let Some(ev) = st.events.iter_mut().find(|e| e.id == eid) {
                ev.ends_at = crate::now() - 3_600;
            }
        });
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&runner), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["event_progress"]["stale_event"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["counted"], json!(false), "a closed event cannot count: {:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["completed"], json!([]), "the challenge stays open: {:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["bonus_claimed"], json!(false), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["total_time_ms"], json!(0), "{:?}", v["event_progress"]);
        assert_eq!(v["recorded"], json!(false), "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(prize_xp / 10), "only the consolation: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "{:?}", v["rewards"]);

        // The closed board stays exactly as it was: no row, no prize, no bonus.
        let (s, evs) = call(&app, "GET", "/api/events", Some(&runner), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", evs);
        let ev = evs["events"].as_array().unwrap().iter().find(|e| e["id"] == json!(eid)).cloned().expect("event listed");
        assert!(ev["leaderboard"].as_array().map(|r| r.is_empty()).unwrap_or(true), "a closed board takes no row: {:?}", ev["leaderboard"]);
        let (_, me) = call(&app, "GET", "/api/me", Some(&runner), None).await;
        let prog = &me["user"]["event_progress"][&eid];
        assert_eq!(prog["completed"], json!([]), "the challenge is still open on the account: {:?}", prog);
        assert_eq!(prog["bonus_claimed"], json!(false), "{:?}", prog);
        assert_eq!(prog["total_time_ms"], json!(0), "{:?}", prog);

        // A live event still pays the challenge prize and its bonus in full.
        let (s, v) = call(&app, "POST", "/api/events", Some(&author), Some(json!({"title": "Pesta Masih Hidup", "puzzle_id": "cube-2", "duration_hours": 4}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let eid2 = v["event"]["id"].as_str().unwrap().to_string();
        let cid2 = v["event"]["challenges"][0]["id"].as_str().unwrap().to_string();
        let v = play_event_challenge(&app, &state, &runner, &eid2, &cid2).await;
        assert_eq!(v["event_progress"]["stale_event"], json!(false), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["counted"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["event_progress"]["bonus_claimed"], json!(true), "{:?}", v["event_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(prize_xp + bonus_xp), "{:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(prize_credits + bonus_credits), "{:?}", v["rewards"]);
    }

    /// Play one session of an expedition to the finish with a real proof and a
    /// plausible pace, and return the completion response.
    async fn play_expedition(app: &Router, state: &AppState, token: &str, xid: &str) -> serde_json::Value {
        let (s, v) = call(app, "POST", "/api/sessions", Some(token), Some(json!({"mode": "expedition", "expedition_id": xid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(state, &sid);
        backdate_session(state, &sid, 600_000);
        stream_moves(app, state, token, &sid, &proof).await;
        let (s, v) = call(app, "POST", &format!("/api/sessions/{}/complete", sid), Some(token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        v
    }

    #[tokio::test]
    async fn expedition_own_board_or_repeat_clear_pays_a_consolation() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "exp_author", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let author = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "exp_visitor", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let visitor = v["token"].as_str().unwrap().to_string();

        // The author publishes a one-move cube-2 board. It is a board they drew.
        let (s, v) = call(&app, "POST", "/api/expeditions", Some(&author), Some(json!({"title": "Papan Sepele", "puzzle_id": "cube-2", "scramble_len": 1, "par_moves": 4, "par_time_ms": 60_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let xid = v["expedition"]["id"].as_str().unwrap().to_string();
        // cube-2 difficulty 2: the full expedition reward is 21 XP and 12 credits.
        assert_eq!(15 + 3 * 2, 21);

        // 1. The author farming their own board earns a tenth, no credits, and no
        // completion - no matter how many times they clear it.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&author), Some(json!({"mode": "expedition", "expedition_id": xid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["custom_board"], json!(true), "an author's own expedition is a board they drew: {:?}", v["session"]);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &author, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&author), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rewards"]["xp"], json!(2), "an own-board clear pays a tenth: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "an own-board clear pays no credits: {:?}", v["rewards"]);
        assert_eq!(v["expedition_progress"]["counted"], json!(false), "{:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["own_board"], json!(true), "{:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["completions"], json!(0), "the author cannot inflate the expedition's completions: {:?}", v["expedition_progress"]);
        let v = play_expedition(&app, &state, &author, &xid).await;
        assert_eq!(v["rewards"]["credits"], json!(0), "a second own-board clear pays no credits either: {:?}", v["rewards"]);
        assert_eq!(v["expedition_progress"]["completions"], json!(0), "{:?}", v["expedition_progress"]);

        // 2. A different explorer's first clear of that board is the real thing:
        // full reward, one completion, and it counts.
        let (s, me_before) = call(&app, "GET", "/api/me", Some(&visitor), None).await;
        assert_eq!(s, StatusCode::OK);
        let credits_before = me_before["user"]["credits"].as_u64().unwrap();
        let v = play_expedition(&app, &state, &visitor, &xid).await;
        assert_eq!(v["rewards"]["xp"], json!(21), "a first clear of someone else's expedition pays in full: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(12), "{:?}", v["rewards"]);
        assert_eq!(v["expedition_progress"]["counted"], json!(true), "{:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["first_clear"], json!(true), "{:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["completions"], json!(1), "{:?}", v["expedition_progress"]);
        let (s, me_after) = call(&app, "GET", "/api/me", Some(&visitor), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(me_after["user"]["credits"].as_u64().unwrap(), credits_before + 12, "a real first clear does move the credit balance");

        // 3. The same explorer clearing it again is a practice lap: a tenth, no
        // credits, and the completion count stays where it was.
        let v = play_expedition(&app, &state, &visitor, &xid).await;
        assert_eq!(v["rewards"]["xp"], json!(2), "a repeat clear pays a tenth: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "a repeat clear pays no credits: {:?}", v["rewards"]);
        assert_eq!(v["expedition_progress"]["counted"], json!(false), "{:?}", v["expedition_progress"]);
        assert_eq!(v["expedition_progress"]["completions"], json!(1), "a repeat clear must not inflate completions: {:?}", v["expedition_progress"]);
    }

    #[tokio::test]
    async fn room_member_solver_use_sticks_across_sessions_in_the_round() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "round_helper", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Solver Swap", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 60000);

        // Ask the solver on a throwaway session, then race with a fresh clean one.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let helper_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", helper_sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();

        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let fresh_sid = v["session"]["id"].as_str().unwrap().to_string();
        assert_ne!(helper_sid, fresh_sid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", fresh_sid), Some(&token), Some(json!({"moves": solution, "elapsed_ms": 1200, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], true, "a swapped session keeps the solver mark: {:?}", v);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        let row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == uid.as_str()).cloned().unwrap();
        assert_eq!(row["assisted"], true, "the room board flags the round: {:?}", row);

        // A rematch clears the mark so the next round starts honest again.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == uid.as_str()).cloned().unwrap();
        assert_eq!(row["solver_used"], false, "a rematch must forget last round's solver use: {:?}", row);
    }

    #[tokio::test]
    async fn room_finish_requires_a_proven_solve() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "proof_racer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let uid = v["user"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Bukti", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);

        // A bare claim ("I finished") is not a finish: no moves, no proof.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&token), Some(json!({"moves": 1, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "an unproven finish must be rejected: {:?}", v);
        // Moves that do not solve the room's scramble are refused too.
        let wrong = state.read(|st| st.rooms.get(&rid).unwrap().scramble.clone());
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&token), Some(json!({"tokens": wrong, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "a wrong move list must be rejected: {:?}", v);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        let row = room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == uid.as_str()).cloned().unwrap();
        assert_eq!(row["finished"], false, "a rejected finish must not mark the member finished: {:?}", row);

        // The real solution is accepted and its move count is recorded.
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&token), Some(json!({"tokens": proof.clone(), "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == uid.as_str()).cloned().unwrap();
        assert_eq!(row["finished"], true);
        assert_eq!(row["moves"], proof.len() as u64, "the recorded move count comes from the proof: {:?}", row);
    }

    #[tokio::test]
    async fn impossible_pace_cannot_win_a_room_race() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("pace_host").await;
        let (guest, guest_id) = register("pace_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Pacu", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        // Ten seconds into the race, so the race clock is not the limit here: the
        // claim itself is what has to be believable.
        backdate_room(&state, &rid, 10000);
        let proof = room_proof(&state, &rid);
        // The guest posts the real solution with a 1 ms claim: proven, but faster
        // than the moves can be played.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["finished"], true, "{:?}", row);
        assert_eq!(row["paced"], false, "a 1 ms claim for {} moves is not a pace: {:?}", proof.len(), row);
        // The host plays the same board through a room session and streams the
        // moves as they land, so the server watches the pace itself.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(row["witnessed"], true, "the streamed moves are a witness: {:?}", row);
        assert_eq!(row["paced"], true, "a watched, human-paced finish is paced: {:?}", row);
        let ranking: Vec<String> = v["room"]["ranking"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(ranking, vec![host_id.clone(), guest_id.clone()], "an honest finisher outranks an impossible pace: {:?}", ranking);
        // The impossible-pace finish is still a finish, and a rematch clears it.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["paced"], true, "a rematch resets the pace mark: {:?}", row);
    }

    /// A race can be finished two ways - a `room` session completion and
    /// `POST /api/rooms/{id}/finish` - and both hand the server the same proof.
    /// The finish endpoint used to answer with the room alone and pay nothing,
    /// so an honest, streamed, paced race was worth 32 XP through one endpoint
    /// and 0 XP through the other, and the racer was never told where they
    /// placed. Both now go through the same payout and the finish reports the
    /// podium row it just wrote.
    #[tokio::test]
    async fn a_proven_race_finish_pays_the_prize_and_reports_the_podium() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("payout_host").await;
        let (guest, guest_id) = register("payout_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Hadiah", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);
        let proof = room_proof(&state, &rid);
        // The host plays the race properly: a room session that streams every
        // move as it lands, so the server itself watches the pace.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &sid, &proof).await;
        let xp_before = call(&app, "GET", "/api/me", Some(&host), None).await.1["user"]["xp"].as_u64().unwrap();
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["podium"]["rank"], json!(1), "the first clean finisher leads: {:?}", v["podium"]);
        assert_eq!(v["podium"]["total"], json!(2), "{:?}", v["podium"]);
        assert_eq!(v["podium"]["paced"], json!(true), "{:?}", v["podium"]);
        assert_eq!(v["podium"]["witnessed"], json!(true), "{:?}", v["podium"]);
        assert_eq!(v["room_progress"]["counted"], json!(true), "{:?}", v["room_progress"]);
        assert_eq!(v["room_progress"]["prize_paid"], json!(true), "{:?}", v["room_progress"]);
        // cube-2 is difficulty 2: 20 + 4*2 XP and 10 + 3*2 credits.
        assert_eq!(v["rewards"]["xp"], json!(28), "a clean paced race pays the full prize: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(16), "{:?}", v["rewards"]);
        assert_eq!(v["user"]["credits"].as_u64().unwrap() >= 16, true, "the credits are stored: {:?}", v["user"]["credits"]);
        // The race is a solve, so it counts as one and its first one unlocks the
        // first-solve achievement (+50 XP) like any other first solve.
        assert_eq!(v["user"]["stats"]["solves"], json!(1), "a finished race is a solve: {:?}", v["user"]["stats"]);
        assert_eq!(v["achievements"][0]["id"], json!("first-light"), "the first race unlocks the first solve: {:?}", v["achievements"]);
        assert_eq!(v["user"]["xp"].as_u64().unwrap(), xp_before + 28 + 50, "the payout is stored, not just reported: {:?}", v["user"]);
        // The guest posts the real solution at the gun with no stream behind it:
        // proven, but not a race the server watched.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["podium"]["rank"], json!(2), "an unwatched finish ranks behind the honest one: {:?}", v["podium"]);
        assert_eq!(v["podium"]["paced"], json!(false), "{:?}", v["podium"]);
        assert_eq!(v["room_progress"]["counted"], json!(false), "{:?}", v["room_progress"]);
        assert_eq!(v["room_progress"]["prize_paid"], json!(false), "{:?}", v["room_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(2), "an unpaced finish pays only the practice consolation: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "{:?}", v["rewards"]);
        let _ = (host_id, guest_id);
    }

    /// A race can be finished two ways and both hand the server the same proof.
    /// The prize was already the same through both doors, but the *record* was
    /// not: a `room` session completion stored a `Run`, wrote `stats.best` and
    /// took a place on the Arena board, while `POST /api/rooms/{id}/finish` stored
    /// nothing at all - so an honest, witnessed, human-paced race win left the
    /// winner on no board, in no Profile history and with no replay. The race
    /// board is drawn by the server at the gun, so a clean, watched and paced
    /// finish earns exactly the record the session path gives it.
    #[tokio::test]
    async fn a_proven_race_finish_writes_the_record_it_earned() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, _host_id) = register("record_host").await;
        let (guest, _guest_id) = register("record_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Rekor", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);
        let proof = room_proof(&state, &rid);

        // The host races the board properly: a room session streams every move as
        // it lands, so the server itself watched the pace.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "a clean paced race records: {:?}", v);
        assert_eq!(v["personal_best"]["improved"], json!(true), "the first race is a first record: {:?}", v["personal_best"]);
        assert_eq!(v["personal_best"]["puzzle_id"], json!("cube-2"), "{:?}", v["personal_best"]);
        assert_eq!(v["leaderboard_place"]["rank"], json!(1), "the race win takes a board place: {:?}", v["leaderboard_place"]);
        assert!(v["leaderboard_place"]["total"].as_u64().unwrap() >= 1, "{:?}", v["leaderboard_place"]);
        assert_eq!(v["run"]["mode"], json!("room"), "the race is stored as a room run: {:?}", v["run"]);

        // The records are stored, not just reported: the board, the stats and the
        // Profile history all read the run the finish wrote.
        let (s, v) = call(&app, "GET", "/api/leaderboards?puzzle_id=cube-2", Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let board_before = v["rows"].as_array().unwrap().len();
        assert_eq!(v["rows"][0]["user_id"], json!(_host_id.clone()), "the race win is on the board: {:?}", v["rows"]);
        assert_eq!(v["me"]["rank"], json!(1), "{:?}", v["me"]);
        let (_, me) = call(&app, "GET", "/api/me", Some(&host), None).await;
        assert!(me["user"]["stats"]["best"].get("cube-2").is_some(), "the race wrote stats.best: {:?}", me["user"]["stats"]["best"]);
        let (_, runs) = call(&app, "GET", "/api/me/runs", Some(&host), None).await;
        assert_eq!(runs["counted"], json!(1), "the race is a counted run in the history: {:?}", runs);
        assert_eq!(runs["runs"][0]["mode"], json!("room"), "{:?}", runs["runs"][0]);

        // The guest posts the real solution at the gun with no stream behind it:
        // proven, but not a race the server watched - so no record either.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "no witness, no record: {:?}", v);
        assert_eq!(v["leaderboard_place"], Value::Null, "an unwatched finish holds no place: {:?}", v["leaderboard_place"]);
        let (_, me) = call(&app, "GET", "/api/me", Some(&guest), None).await;
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "an unwatched finish must not set stats.best: {:?}", me["user"]["stats"]["best"]);
        let (s, v) = call(&app, "GET", "/api/leaderboards?puzzle_id=cube-2", Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["rows"].as_array().unwrap().len(), board_before, "the board still holds only the honest race: {:?}", v["rows"]);
        assert!(v["rows"].as_array().unwrap().iter().all(|r| r["user_id"] != json!(_guest_id)), "the unwatched finish is on no row: {:?}", v["rows"]);
    }

    /// A race board is public to the room, so a proven finish is not yet a played
    /// one: a racer could read the board, solve it offline, wait out
    /// `moves * 80 ms` and post the solution for a paced-looking win. The pace of
    /// a race is the span the server watched the moves land in, so an offline
    /// solve - no stream, or a stream that disagrees with the submission - is not
    /// a paced finish, ranks behind every watched one and pays no race prize.
    #[tokio::test]
    async fn an_offline_solve_cannot_be_a_witnessed_race_win() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("witness_host").await;
        let (guest, guest_id) = register("witness_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Saksi", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        // Ten seconds into the race, so a padded claim is not the thing being tested.
        backdate_room(&state, &rid, 10000);
        let proof = room_proof(&state, &rid);

        // The guest solves the public board offline and posts the real solution
        // with a believable 8 s claim, streaming nothing at all.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&guest), Some(json!({"moves": proof, "elapsed_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(false), "nothing was streamed: {:?}", v);
        assert_eq!(v["paced"], json!(false), "an unwatched solve is not paced: {:?}", v);
        assert_eq!(v["room_progress"]["counted"], json!(false), "an unwatched race cannot count: {:?}", v["room_progress"]);
        assert_eq!(v["room_progress"]["prize_paid"], json!(false), "{:?}", v["room_progress"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "no race credits without a witness: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["xp"], json!(2), "only the practice consolation: {:?}", v["rewards"]);

        // The host plays the same board on the board: the streamed moves are the
        // witness, so the honest race still counts and wins the round.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&host), Some(json!({"moves": proof, "elapsed_ms": 9_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(true), "{:?}", v);
        assert_eq!(v["paced"], json!(true), "{:?}", v);
        assert_eq!(v["room_progress"]["counted"], json!(true), "{:?}", v["room_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(28), "a watched, clean race pays the prize: {:?}", v["rewards"]);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        let ranking: Vec<String> = room["ranking"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(ranking, vec![host_id.clone(), guest_id.clone()], "the watched finish outranks the offline solve: {:?}", ranking);

        // A stream that only covers part of the submission is not a witness either.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &guest, &sid, &proof[..1].to_vec()).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["witnessed"], false, "one streamed move does not witness the whole solve: {:?}", row);
        assert_eq!(row["paced"], false, "{:?}", row);
        // The host finishes this race too so the room can be rematched for the burst case.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);

        // Streaming the whole solution in one burst after waiting out the race is
        // witnessed but not paced: idle time on the clock is not a played race.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves_burst(&app, &guest, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["witnessed"], true, "the burst landed on the server: {:?}", row);
        assert_eq!(row["paced"], false, "a burst posted after a wait is not a paced race: {:?}", row);
    }

    /// The result card names who asked the solver for help in the race round, so
    /// an assisted finish is reviewable (who, and which round) instead of only
    /// tagged. The names come from the round mark, so they survive leave + rejoin
    /// and are cleared by a rematch.
    #[tokio::test]
    async fn room_view_lists_who_used_the_solver_this_round() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, _host_id) = register("audit_host").await;
        let (guest, guest_id) = register("audit_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Audit", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, rooms) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = rooms["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().expect("room listed");
        assert_eq!(room["round_solver_names"], json!([]), "a fresh round has no solver audit: {:?}", room["round_solver_names"]);
        assert_eq!(room["round"], json!(0), "the first race is round 0: {:?}", room["round"]);

        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK);
        let (s, rooms) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = rooms["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().expect("room listed");
        assert_eq!(room["round_solver"], json!([guest_id.clone()]), "the round keeps the user id: {:?}", room["round_solver"]);
        assert_eq!(room["round_solver_names"], json!(["audit_guest"]), "the result card can name who used the solver: {:?}", room["round_solver_names"]);

        // Finish the race, then the host rematches: the audit belongs to the round.
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 9_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["round_solver_names"], json!([]), "a rematch clears the audit: {:?}", v["room"]["round_solver_names"]);
        assert_eq!(v["room"]["round"], json!(1), "a rematch opens round 1: {:?}", v["room"]["round"]);
    }

    #[tokio::test]
    async fn solver_mark_survives_leaving_and_rejoining_the_room() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("rejoin_host").await;
        let (guest, guest_id) = register("rejoin_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Kabur", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 60000);

        // The guest asks the solver, then leaves and joins again to wipe the member row.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let helper_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", helper_sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/leave", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["solver_used"], true, "the mark belongs to the round, not the membership row: {:?}", row);

        // Racing again from a fresh session is still an assisted finish.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let fresh_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", fresh_sid), Some(&guest), Some(json!({"moves": solution, "elapsed_ms": 1200, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], true, "leave + rejoin must not launder the solver: {:?}", v);

        // The clean host still outranks the assisted guest.
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 9999}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let ranking: Vec<String> = v["room"]["ranking"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(ranking, vec![host_id.clone(), guest_id.clone()], "a clean finish ranks ahead of an assisted one: {:?}", ranking);
    }

    /// The podium is the record of the round, so walking out of the room must not
    /// edit it. `POST /api/rooms/{id}/leave` deleted the membership row, which
    /// removed a finished racer from `room_ranking`, from every result card and
    /// from the live board - erasing a solver mark or an impossible pace, and
    /// handing the same racer a clean empty row to rejoin the same board into. A
    /// racer who already has a result keeps that row, flagged `left`, takes no
    /// seat, holds no race open and gets no series point; rejoining walks back
    /// into the same result and a rematch finally drops it.
    #[tokio::test]
    async fn a_finished_racer_who_leaves_keeps_their_result_on_the_board() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("leave_host").await;
        let (guest, guest_id) = register("leave_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Keluar", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 60000);
        let proof = room_proof(&state, &rid);

        // The guest asks the solver for help, then finishes the round on the board.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        stream_moves(&app, &state, &guest, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&guest), Some(json!({"moves": proof, "elapsed_ms": 9_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], json!(true), "the round's solver mark follows the finish: {:?}", v);
        assert_eq!(v["room_progress"]["counted"], json!(false), "an assisted race is a practice lap: {:?}", v["room_progress"]);

        // The guest walks out: the row stays on the board, flagged departed, and
        // the room is still racing for the host.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/leave", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], json!("racing"), "the host still has a race to run: {:?}", v["room"]["status"]);
        assert_eq!(v["room"]["member_count"], json!(1), "a departed result row takes no seat: {:?}", v["room"]["member_count"]);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().expect("the departed result stays on the board");
        assert_eq!(row["left"], json!(true), "{:?}", row);
        assert_eq!(row["finished"], json!(true), "{:?}", row);
        assert_eq!(row["assisted"], json!(true), "leaving cannot erase the solver mark: {:?}", row);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/chat", rid), Some(&guest), Some(json!({"body": "halo"}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN, "a departed racer is no longer a member of the room");

        // Rejoining walks back into that result: the finish and the mark are still
        // there, and a fresh session cannot re-race the same round.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["left"], json!(false), "a rejoin revives the same row: {:?}", row);
        assert_eq!(row["finished"], json!(true), "a rejoin cannot wipe the finish: {:?}", row);
        assert_eq!(row["assisted"], json!(true), "{:?}", row);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let again = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", again), Some(&guest), Some(json!({"moves": proof, "elapsed_ms": 9_000}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "the round is already theirs to close: {:?}", v);

        // Out again, and the host finishes cleanly: the host holds the podium and
        // the series point, and the departed row ranks behind every racer in the room.
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/leave", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let hsid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &hsid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", hsid), Some(&host), Some(json!({"moves": proof, "elapsed_ms": 9_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room_progress"]["counted"], json!(true), "the honest finish still counts: {:?}", v["room_progress"]);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["status"], json!("finished"), "the round closes when the racers still in it are done: {:?}", room["status"]);
        let ranking: Vec<String> = room["ranking"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert_eq!(ranking, vec![host_id.clone(), guest_id.clone()], "a departed result ranks behind the racer in the room: {:?}", ranking);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["round_wins"].as_array().unwrap().len(), 1, "the round still gets its point: {:?}", v["room"]["round_wins"]);
        assert_eq!(v["room"]["round_wins"][0]["winner_id"], json!(host_id), "a departed racer takes no series point: {:?}", v["room"]["round_wins"]);
        assert!(v["room"]["members"].as_array().unwrap().iter().all(|m| m["user_id"] != guest_id.as_str()), "a new round seats only the racers still in the room: {:?}", v["room"]["members"]);
    }

    #[tokio::test]
    async fn room_scramble_is_drawn_at_the_start_gun() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "gun_racer", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Garis", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        assert_eq!(v["room"]["scramble"].as_array().unwrap().len(), 0, "a waiting room must not publish its scramble: {:?}", v["room"]["scramble"]);

        // A lobby session answers the lobby board, and a solver call on it before the
        // gun buys an answer to a puzzle the race will not use.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let lobby_sid = v["session"]["id"].as_str().unwrap().to_string();
        let lobby_scramble: Vec<String> = v["session"]["scramble"].as_array().unwrap().iter().map(|x| x["token"].as_str().unwrap().to_string()).collect();
        assert!(!lobby_scramble.is_empty(), "the lobby board is still playable: {:?}", v["session"]["scramble"]);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", lobby_sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();

        // The gun draws a fresh board, and the pre-start solver mark does not carry.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let race_scramble: Vec<String> = v["room"]["scramble"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        let expected_len = rubhysant_core::find_puzzle("cube-2").unwrap().scramble_len as usize;
        assert_eq!(race_scramble.len(), expected_len, "the race publishes a full scramble: {:?}", v["room"]["scramble"]);
        assert_ne!(race_scramble, lobby_scramble, "the race board must not be the one handed out in the lobby");
        let rows = v["room"]["members"].as_array().unwrap();
        assert_eq!(rows[0]["solver_used"], false, "a solver call on the dead lobby board must not taint the race: {:?}", rows);

        // The old answer is worthless once the gun has fired.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&token), Some(json!({"tokens": solution, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::UNPROCESSABLE_ENTITY, "a lobby pre-solve must not finish the race: {:?}", v);

        // A session created after the gun races the fresh board and finishes clean.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let race_sid = v["session"]["id"].as_str().unwrap().to_string();
        let sess_scramble: Vec<String> = v["session"]["scramble"].as_array().unwrap().iter().map(|x| x["token"].as_str().unwrap().to_string()).collect();
        assert_eq!(sess_scramble, race_scramble, "a race session shares the race board");
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", race_sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 2500, "assisted": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], false, "the race board is clean: {:?}", v);
    }

    #[tokio::test]
    async fn room_sessions_track_current_round_scramble() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "round_host", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        let (s, v) = call(&app, "POST", "/api/rooms", Some(&token), Some(json!({"puzzle_id": "cube-2", "name": "Ronde", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let tokens = |scramble: &Value| -> Vec<String> {
            scramble.as_array().unwrap().iter().map(|x| x["token"].as_str().map(str::to_string).or_else(|| x.as_str().map(str::to_string)).unwrap()).collect()
        };
        let expected_len = rubhysant_core::find_puzzle("cube-2").unwrap().scramble_len as usize;
        assert_eq!(tokens(&v["room"]["scramble"]).len(), 0, "a waiting room publishes no scramble: {:?}", v["room"]["scramble"]);

        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let old_sid = v["session"]["id"].as_str().unwrap().to_string();
        let lobby_scramble = tokens(&v["session"]["scramble"]);
        assert_eq!(lobby_scramble.len(), expected_len, "the lobby board is the pre-start scramble");

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["round"], 1);
        assert_eq!(tokens(&v["room"]["scramble"]).len(), 0, "a rematched waiting room still hides its board");

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["status"], "racing");
        let round1_scramble = tokens(&v["room"]["scramble"]);
        assert_eq!(round1_scramble.len(), expected_len, "the race board is drawn at the gun");
        assert_ne!(round1_scramble, lobby_scramble, "the race board differs from the lobby one");

        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", old_sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let old_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        let xp_before = v["user"]["xp"].as_u64().unwrap();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", old_sid), Some(&token), Some(json!({"moves": old_solution, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "{:?}", v);
        let (s, v) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["user"]["xp"].as_u64().unwrap(), xp_before);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["members"][0]["finished"], false);

        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let new_sid = v["session"]["id"].as_str().unwrap().to_string();
        assert_eq!(tokens(&v["session"]["scramble"]), round1_scramble);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", new_sid), Some(&token), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let new_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", new_sid), Some(&token), Some(json!({"moves": new_solution, "elapsed_ms": 1200}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["accepted"], true);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["status"], "finished");
    }

    #[tokio::test]
    async fn room_lobby_session_cannot_complete_after_race_start() {
        let state = AppState::new(None, true);
        let app = build_router(state);
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("lobby_host").await;
        let (guest, guest_id) = register("lobby_guest").await;

        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Lobi", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);

        // Both players open play pages while the room is still waiting in the lobby.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["room_round"], 0);
        assert_eq!(v["session"]["room_started_at"], 0);
        let host_lobby_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_lobby_sid = v["session"]["id"].as_str().unwrap().to_string();

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let started_at = v["room"]["started_at"].as_i64().unwrap();
        assert!(started_at > 0);

        // Pre-solving from the lobby gives the solution, but submitting it against the running race is rejected.
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", host_lobby_sid), Some(&host), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let host_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", guest_lobby_sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();

        let (s, host_before) = call(&app, "GET", "/api/me", Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        let host_xp = host_before["user"]["xp"].as_u64().unwrap();
        let (s, guest_before) = call(&app, "GET", "/api/me", Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let guest_xp = guest_before["user"]["xp"].as_u64().unwrap();

        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", host_lobby_sid), Some(&host), Some(json!({"moves": host_solution, "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", guest_lobby_sid), Some(&guest), Some(json!({"moves": guest_solution, "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "{:?}", v);

        let (s, v) = call(&app, "GET", "/api/me", Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["user"]["xp"].as_u64().unwrap(), host_xp);
        let (s, v) = call(&app, "GET", "/api/me", Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        assert_eq!(v["user"]["xp"].as_u64().unwrap(), guest_xp);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["status"], "racing");
        assert!(room["members"].as_array().unwrap().iter().all(|m| m["finished"] == false));
        assert!(room["members"].as_array().unwrap().iter().any(|m| m["user_id"] == host_id.as_str()));
        assert!(room["members"].as_array().unwrap().iter().any(|m| m["user_id"] == guest_id.as_str()));

        // A room session created once the race is running is bound to that race and completes normally.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["session"]["room_round"], 0);
        assert_eq!(v["session"]["room_started_at"], started_at);
        let guest_sid = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", guest_sid), Some(&guest), Some(json!({"moves": []}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let guest_solution: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|m| m["token"].clone()).collect();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", guest_sid), Some(&guest), Some(json!({"moves": guest_solution, "elapsed_ms": 2500}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["accepted"], true);
        let (s, v) = call(&app, "GET", "/api/rooms", None, None).await;
        assert_eq!(s, StatusCode::OK);
        let room = v["rooms"].as_array().unwrap().iter().find(|r| r["id"] == rid.as_str()).cloned().unwrap();
        assert_eq!(room["status"], "racing");
        assert_eq!(room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).unwrap()["finished"], true);
        assert_eq!(room["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).unwrap()["finished"], false);
    }

    #[test]
    fn http_post_plain_checks_status() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            for status in ["500 Internal Server Error", "204 No Content"] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 1024];
                let _ = stream.read(&mut buf);
                let resp = format!("HTTP/1.1 {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", status);
                let _ = stream.write_all(resp.as_bytes());
            }
        });
        let url = format!("http://{}/hook", addr);
        assert!(!http_post_plain(&url, "{}"));
        assert!(http_post_plain(&url, "{}"));
        handle.join().unwrap();
    }

    #[test]
    fn webhook_attempts_retry_and_report_status() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            for status in ["500 Internal Server Error", "500 Internal Server Error", "204 No Content"] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 2048];
                let _ = stream.read(&mut buf);
                let resp = format!("HTTP/1.1 {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", status);
                let _ = stream.write_all(resp.as_bytes());
            }
        });
        let url = format!("http://{}/hook", addr);
        let (ok, attempts, status) = run_webhook_attempts(&url, "{}", 3, 1);
        assert!(ok);
        assert_eq!(attempts, 3);
        assert_eq!(status, Some(204));
        handle.join().unwrap();
    }

    #[test]
    fn webhook_retry_redelivers_and_persists() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            for status in ["500 Internal Server Error", "204 No Content"] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 2048];
                let _ = stream.read(&mut buf);
                let resp = format!("HTTP/1.1 {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", status);
                let _ = stream.write_all(resp.as_bytes());
            }
        });
        let state = AppState::new(None, true);
        let owner = User { id: "u_owner".into(), display_name: "Pemilik".into(), is_owner: true, ..Default::default() };
        let id = state.write(|st| {
            let id = st.next_id("fb");
            st.feedback.push(Feedback {
                id: id.clone(),
                kind: "bug".into(),
                title: "Webhook retry".into(),
                body: "Coba kirim ulang webhook.".into(),
                status: "new".into(),
                priority: "normal".into(),
                delivery: FeedbackDelivery {
                    configured: true,
                    status: "failed".into(),
                    attempts: 3,
                    http_status: Some(500),
                    ..Default::default()
                },
                ..Default::default()
            });
            id
        });
        let url = format!("http://{}/hook", addr);
        let res = match api::retry_feedback_webhook(&state, &owner, &id, Some(url)) {
            Ok(v) => v,
            Err(e) => panic!("retry failed: {} ({})", e.message, e.status),
        };
        assert_eq!(res.0["queued"], true);
        assert_eq!(res.0["feedback"]["delivery"]["status"], "pending");
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        let delivery = loop {
            let current = state.read(|st| st.feedback.iter().find(|f| f.id == id).map(|f| f.delivery.clone()));
            if let Some(d) = current {
                if d.status != "pending" {
                    break d;
                }
            }
            assert!(std::time::Instant::now() < deadline, "webhook retry did not finish in time");
            std::thread::sleep(std::time::Duration::from_millis(25));
        };
        assert_eq!(delivery.status, "delivered");
        assert_eq!(delivery.attempts, 2);
        assert_eq!(delivery.http_status, Some(204));
        assert!(delivery.delivered_at.is_some());
        handle.join().unwrap();
        let missing = api::retry_feedback_webhook(&state, &owner, "fb_missing", Some("http://127.0.0.1:1/hook".into()));
        assert_eq!(missing.unwrap_err().status, StatusCode::NOT_FOUND);
        let unconfigured = api::retry_feedback_webhook(&state, &owner, &id, None);
        assert_eq!(unconfigured.unwrap_err().status, StatusCode::BAD_REQUEST);
    }

    #[test]
    fn webhook_retry_keeps_previous_failed_attempt_in_history() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            for status in [
                "500 Internal Server Error",
                "500 Internal Server Error",
                "500 Internal Server Error",
                "204 No Content",
            ] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 2048];
                let _ = stream.read(&mut buf);
                let resp = format!("HTTP/1.1 {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", status);
                let _ = stream.write_all(resp.as_bytes());
            }
        });
        let state = AppState::new(None, true);
        let owner = User { id: "u_owner".into(), display_name: "Pemilik".into(), is_owner: true, ..Default::default() };
        let id = state.write(|st| {
            let id = st.next_id("fb");
            st.feedback.push(Feedback {
                id: id.clone(),
                kind: "bug".into(),
                title: "Webhook history".into(),
                body: "Riwayat pengiriman webhook.".into(),
                status: "new".into(),
                priority: "normal".into(),
                delivery: FeedbackDelivery { configured: true, status: "pending".into(), ..Default::default() },
                ..Default::default()
            });
            id
        });
        let wait_finished = |deadline: std::time::Instant| -> FeedbackDelivery {
            loop {
                let current = state.read(|st| st.feedback.iter().find(|f| f.id == id).map(|f| f.delivery.clone()));
                if let Some(d) = current {
                    if d.status != "pending" {
                        break d;
                    }
                }
                assert!(std::time::Instant::now() < deadline, "webhook delivery did not finish in time");
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
        };
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(8);
        let url = format!("http://{}/hook", addr);
        deliver_feedback_webhook(
            &state,
            &json!({"id": id, "kind": "bug", "title": "Webhook history", "body": "Riwayat pengiriman webhook."}),
            Some(url.clone()),
        );
        let failed = wait_finished(deadline);
        assert_eq!(failed.status, "failed");
        assert_eq!(failed.attempts, 3);
        assert_eq!(failed.history.len(), 1);
        assert_eq!(failed.history[0].status, "failed");
        assert_eq!(failed.history[0].attempts, 3);
        assert_eq!(failed.history[0].http_status, Some(500));
        let res = match api::retry_feedback_webhook(&state, &owner, &id, Some(url)) {
            Ok(v) => v,
            Err(e) => panic!("retry failed: {} ({})", e.message, e.status),
        };
        assert_eq!(res.0["feedback"]["delivery"]["status"], "pending");
        assert_eq!(res.0["feedback"]["delivery"]["history"][0]["status"], "failed");
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(8);
        let delivered = wait_finished(deadline);
        assert_eq!(delivered.status, "delivered");
        assert_eq!(delivered.history.len(), 2);
        assert_eq!(delivered.history[0].status, "failed");
        assert_eq!(delivered.history[1].status, "delivered");
        assert_eq!(delivered.history[1].attempts, 1);
        assert_eq!(delivered.history[1].http_status, Some(204));
        assert!(delivered.history[1].at >= delivered.history[0].at);
        handle.join().unwrap();
    }

    #[test]
    fn webhook_delivery_is_persisted_on_feedback() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            for status in ["500 Internal Server Error", "500 Internal Server Error", "204 No Content"] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 2048];
                let _ = stream.read(&mut buf);
                let resp = format!("HTTP/1.1 {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", status);
                let _ = stream.write_all(resp.as_bytes());
            }
        });
        let dir = std::env::temp_dir().join(format!(
            "rubhysant-delivery-{}-{}",
            std::process::id(),
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
        ));
        let state = AppState::new(Some(dir.clone()), true);
        let id = state.write(|st| {
            let id = st.next_id("fb");
            st.feedback.push(Feedback {
                id: id.clone(),
                kind: "bug".into(),
                title: "Webhook test".into(),
                body: "Uji pengiriman webhook.".into(),
                status: "new".into(),
                priority: "normal".into(),
                delivery: FeedbackDelivery { configured: true, status: "pending".into(), ..Default::default() },
                ..Default::default()
            });
            id
        });
        let url = format!("http://{}/hook", addr);
        deliver_feedback_webhook(
            &state,
            &json!({"id": id, "kind": "bug", "title": "Webhook test", "body": "Uji pengiriman webhook."}),
            Some(url),
        );
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        let delivery = loop {
            let current = state.read(|st| st.feedback.iter().find(|f| f.id == id).map(|f| f.delivery.clone()));
            if let Some(d) = current {
                if d.status != "pending" {
                    break d;
                }
            }
            assert!(std::time::Instant::now() < deadline, "webhook delivery did not finish in time");
            std::thread::sleep(std::time::Duration::from_millis(25));
        };
        assert_eq!(delivery.status, "delivered");
        assert_eq!(delivery.attempts, 3);
        assert_eq!(delivery.http_status, Some(204));
        assert!(delivery.delivered_at.is_some());
        assert!(delivery.last_attempt_at.is_some());
        state.flush();
        let saved = std::fs::read_to_string(dir.join("universe.json")).unwrap();
        assert!(saved.contains("\"delivered\""));
        assert!(saved.contains("\"http_status\":204"));
        handle.join().unwrap();
        drop(state);
        let _ = std::fs::remove_dir_all(&dir);
    }


    /// The pace of a run used to be whatever the finish claimed. The server now keeps
    /// its own arrival clock for the moves it watched land (`POST /api/sessions/{id}/move`),
    /// so a record needs a pace the server itself measured: the tokens it streamed must
    /// be the tokens that are submitted, and the span it watched has to cover them.
    #[tokio::test]
    async fn a_pace_the_server_watched_is_what_makes_a_record() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "stream_tester", "password": "rahasia-papan-1"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let other = {
            let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "stream_other", "password": "rahasia-papan-2"}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            v["token"].as_str().unwrap().to_string()
        };

        // 1. No stream at all: the claim is all the server has, so the run pays but
        // can never become a record.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(false), "nothing was streamed: {:?}", v);
        assert_eq!(v["recorded"], json!(false), "an unwatched run cannot become a record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "an unwatched run must not write stats.best: {:?}", me["user"]["stats"]["best"]);

        // 2. Waiting out the clock with the session open and then posting the whole
        // solution in one burst is still an offline solve: the server watched the
        // tokens land, but the span between the first and the last is zero.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves_burst(&app, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(true), "the burst did land on the server: {:?}", v);
        assert_eq!(v["paced"], json!(false), "a burst after a long idle is not a pace: {:?}", v);
        assert_eq!(v["recorded"], json!(false), "an idle-then-burst run cannot become a record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_none(), "a burst must not write stats.best: {:?}", me["user"]["stats"]["best"]);

        // 3. Streamed as it was played: the server measured the span itself, so the
        // same board at the same pace is a record.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(true), "the server watched these moves land: {:?}", v);
        assert_eq!(v["paced"], json!(true), "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "a watched, paced run is a record: {:?}", v);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["stats"]["best"].get("cube-2").is_some(), "a watched record writes stats.best: {:?}", me["user"]["stats"]["best"]);

        // 4. A stream that disagrees with the submission is not a paced run at all:
        // watching one move land and posting a different solution earns no record.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof[..1].to_vec()).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(false), "the streamed tokens were not the submitted ones: {:?}", v);
        assert_eq!(v["paced"], json!(false), "a mismatched stream is not paced: {:?}", v);
        assert_eq!(v["recorded"], json!(false), "{:?}", v);

        // 5. The stream itself is private, validated and closed at the finish.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&other), Some(json!({"moves": proof[..1].to_vec()}))).await;
        assert_eq!(s, StatusCode::FORBIDDEN, "another account must not stream into this session");
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&token), Some(json!({"moves": ["bukan-gerakan"]}))).await;
        assert_eq!(s, StatusCode::BAD_REQUEST, "a token that is not a move for this board is refused");
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&token), Some(json!({"moves": proof.clone()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["logged"], json!(proof.len()), "{:?}", v);
        // An undo sends a shorter history: the log shortens with it, keeping the
        // arrival clock of the moves that stayed on the board.
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&token), Some(json!({"moves": proof[..1].to_vec()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["logged"], json!(1), "an undo shortens the server's log too: {:?}", v);
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&token), Some(json!({"moves": proof}))).await;
        assert_eq!(s, StatusCode::CONFLICT, "a finished session takes no more moves");
    }

    /// The stream is the only thing that makes a run a record, and the player used
    /// to learn how it went *after* the board closed, from the result card: a
    /// quick tap, a lost request or a burst posted at the end all read the same
    /// while the moves were still being played. `POST /api/sessions/{id}/move` now
    /// answers with the pace the server just measured (`paced`, next to the
    /// `min_ms_per_move` it is judged against), so the panel can say it live.
    #[tokio::test]
    async fn the_move_stream_reports_the_pace_it_just_measured() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "pace_watch", "password": "«FREEPI_SECRET:SECRET_125a»"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);

        // First move: one stamp, no gap to judge, so the run is still on pace.
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&token), Some(json!({"moves": proof[..1].to_vec()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["logged"], json!(1), "{:?}", v);
        assert_eq!(v["paced"], json!(true), "a single stamped move has no gap to break: {:?}", v);
        assert_eq!(v["min_ms_per_move"], json!(MIN_MS_PER_MOVE), "{:?}", v);

        // The rest posted in one burst: the server watched them land on the same
        // millisecond, so the run it is holding cannot become a record, and the
        // stream says so while the board is still open.
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/move", sid), Some(&token), Some(json!({"moves": proof.clone()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["logged"], json!(proof.len()), "{:?}", v);
        assert!(v["witnessed_ms"].as_i64().unwrap() < (proof.len() as i64 - 1) * MIN_MS_PER_MOVE as i64, "the burst left no real gap: {:?}", v);
        assert_eq!(v["paced"], json!(false), "a burst is not a pace: {:?}", v);

        // Played out move by move: the same history, judged on the gaps that
        // really landed, is a pace again.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof2 = session_proof(&state, &sid2);
        for i in 1..=proof2.len() {
            if i > 1 {
                let gap = (MIN_MS_PER_MOVE + 20) as i64;
                state.write(|st| {
                    if let Some(s) = st.sessions.get_mut(&sid2) {
                        for m in s.move_log.iter_mut() {
                            m.at_ms -= gap;
                        }
                    }
                });
            }
            let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/move", sid2), Some(&token), Some(json!({"moves": proof2[..i].to_vec()}))).await;
            assert_eq!(s, StatusCode::OK, "{:?}", v);
            assert_eq!(v["paced"], json!(true), "move {} of a played stream is on pace: {:?}", i, v);
        }
        // And the completion agrees with what the stream last said.
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token), Some(json!({"moves": proof2, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["paced"], json!(true), "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "{:?}", v);
    }

    /// A record's time is the one number the player writes down at the end. The
    /// stream decides *whether* a run may record and the wall clock caps the
    /// *claim*, but nothing tied the claim to the stream: a run that streamed its
    /// moves at a human pace could be finished with `elapsed_ms: 1` and take the
    /// board record, the speed achievements and rank #1 with a time the server had
    /// watched it spend longer than that. The span the server watched the moves
    /// land is now a floor under the stored time.
    #[tokio::test]
    async fn a_record_time_cannot_be_shorter_than_the_watched_stream() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "time_floor", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // A run played move by move, then finished with a 1 ms claim stapled to it.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let watched_ms = state.read(|st| st.sessions.get(&sid).map(|s| watched_span_ms(&s.move_log)).unwrap_or(0));
        assert!(watched_ms >= (proof.len() as u64 - 1) * MIN_MS_PER_MOVE, "the stream really was on pace: {} ms", watched_ms);

        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "the run is still a record: {:?}", v);
        assert_eq!(v["run"]["time_ms"], json!(watched_ms), "the stored time is the time the server watched: {:?}", v["run"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", me);
        assert_eq!(me["user"]["stats"]["best"]["cube-2"], json!(watched_ms), "the personal best is the watched pace, not the claim: {:?}", me["user"]["stats"]["best"]);
        let (s, lb) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", lb);
        assert_eq!(lb["rows"][0]["time_ms"], json!(watched_ms), "the board carries the watched time too: {:?}", lb["rows"]);

        // An honest run claims the whole solve, which is longer than the span the
        // server watched: the claim is kept, not rewritten.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof2 = session_proof(&state, &sid2);
        backdate_session(&state, &sid2, 600_000);
        stream_moves(&app, &state, &token, &sid2, &proof2).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token), Some(json!({"moves": proof2, "elapsed_ms": 31_337}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["time_ms"], json!(31_337), "a claim above the watched span is kept: {:?}", v["run"]);
    }

    /// `stats.best` was only ever readable from `/api/me`, so the one moment a
    /// player actually beats their own record - the result card of the run that
    /// did it - said nothing about it. The completion now reports the record the
    /// run walked into: `improved` plus the time it beat, and `null` when the
    /// board had no record before. A slower or unrecorded run must never claim
    /// one, and the reported time is the stored personal best, not the claim.
    #[tokio::test]
    async fn a_faster_clean_run_reports_the_personal_best_it_broke() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "record_reader", "password": "rahasia123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // A clean, paced, witnessed free clear: the first record on this board.
        let finish = |claim: u64| {
            let app = app.clone();
            let state = state.clone();
            let token = token.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                let sid = v["session"]["id"].as_str().unwrap().to_string();
                let proof = session_proof(&state, &sid);
                backdate_session(&state, &sid, 600_000);
                stream_moves(&app, &state, &token, &sid, &proof).await;
                let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": claim}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                assert_eq!(v["recorded"], json!(true), "the run is a record: {:?}", v);
                v
            }
        };

        let first = finish(40_000).await;
        assert_eq!(first["personal_best"]["improved"], json!(true), "the first record improves on nothing: {:?}", first["personal_best"]);
        assert_eq!(first["personal_best"]["previous_ms"], json!(null), "there was no record before: {:?}", first["personal_best"]);
        assert_eq!(first["personal_best"]["puzzle_id"], json!("cube-2"), "{:?}", first["personal_best"]);
        assert_eq!(first["personal_best"]["gap_ms"], json!(null), "a beaten record has no gap: {:?}", first["personal_best"]);

        // Faster: the card can say what the player just beat.
        let second = finish(25_000).await;
        assert_eq!(second["personal_best"]["improved"], json!(true), "a faster clean run beats the record: {:?}", second["personal_best"]);
        assert_eq!(second["personal_best"]["previous_ms"], json!(40_000), "the beaten record is named: {:?}", second["personal_best"]);
        assert_eq!(second["personal_best"]["time_ms"], json!(25_000), "{:?}", second["personal_best"]);

        // Slower: no record was broken, and the stored best still stands.
        let third = finish(33_000).await;
        assert_eq!(third["personal_best"]["improved"], json!(false), "a slower run breaks nothing: {:?}", third["personal_best"]);
        assert_eq!(third["personal_best"]["time_ms"], json!(25_000), "the best stays the best: {:?}", third["personal_best"]);
        // The distance the card states is the server's own subtraction: the run
        // it stored against the record it did not beat, not a client stopwatch.
        assert_eq!(third["run"]["time_ms"], json!(33_000), "{:?}", third["run"]);
        assert_eq!(third["personal_best"]["gap_ms"], json!(8_000), "the gap is the stored elapsed minus the record: {:?}", third["personal_best"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", me);
        assert_eq!(me["user"]["stats"]["best"]["cube-2"], json!(25_000), "the record on the profile agrees: {:?}", me["user"]["stats"]["best"]);

        // A solver-assisted finish is refused the record, so it cannot claim one.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 5_000, "assisted": true}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "an assisted run is no record: {:?}", v);
        assert_eq!(v["personal_best"]["improved"], json!(false), "an assisted run claims no record: {:?}", v["personal_best"]);
        assert_eq!(v["personal_best"]["time_ms"], json!(25_000), "and the record it did not break is still the old one: {:?}", v["personal_best"]);
        assert_eq!(v["personal_best"]["gap_ms"], json!(null), "a run that could not be a record states no gap: {:?}", v["personal_best"]);
        assert_eq!(v["leaderboard_place"], json!(null), "a run that may not record holds no place on the board: {:?}", v["leaderboard_place"]);
    }

    /// A record run is a competitive claim, and the one screen that could answer
    /// it - the result card - said nothing about it: the standing had to be
    /// looked up on the Ladder by hand, on another page, against another
    /// puzzle's board. The completion now reports the place the run just took,
    /// read from the same per-user best-run rule `GET /api/leaderboards` applies,
    /// and only for a run that is allowed to appear there at all.
    #[tokio::test]
    async fn the_completion_reports_where_the_run_landed_on_the_board() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |name: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": name, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                v["token"].as_str().unwrap().to_string()
            }
        };
        // A clean, paced, witnessed free clear on `puzzle`: the only kind of run
        // that takes a row on the all-time board.
        let finish = |token: String, puzzle: &'static str, claim: u64, assisted: bool| {
            let app = app.clone();
            let state = state.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": puzzle, "mode": "free"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                let sid = v["session"]["id"].as_str().unwrap().to_string();
                let proof = session_proof(&state, &sid);
                backdate_session(&state, &sid, 600_000);
                if assisted {
                    let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid), Some(&token), Some(json!({}))).await;
                    assert_eq!(s, StatusCode::OK, "{:?}", v);
                } else {
                    stream_moves(&app, &state, &token, &sid, &proof).await;
                }
                let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": claim}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                v
            }
        };

        let alice = register("board_place_alice").await;
        let bob = register("board_place_bob").await;

        // The universe ships with seeded players, so the test reads the place off
        // the public board instead of assuming an empty one: whatever the card
        // says is the row this player really holds there.
        let board = |puzzle: &'static str| {
            let app = app.clone();
            async move {
                let (s, lb) = call(&app, "GET", &format!("/api/leaderboards?scope=alltime&puzzle_id={}", puzzle), None, None).await;
                assert_eq!(s, StatusCode::OK, "{:?}", lb);
                lb["rows"].as_array().cloned().unwrap_or_default()
            }
        };
        // `(rank, total)` of a row whose name matches, read off the public board.
        let standing = |rows: Vec<Value>, name: &str| -> (u64, u64) {
            let rank = rows
                .iter()
                .position(|r| r["name"].as_str() == Some(name))
                .map(|i| i as u64 + 1)
                .unwrap_or(0);
            (rank, rows.len() as u64)
        };

        // First record on the board: the card names the row it took.
        let first = finish(alice.clone(), "cube-2", 40_000, false).await;
        assert_eq!(first["recorded"], json!(true), "{:?}", first);
        let alice_name = first["run"]["user_name"].as_str().unwrap().to_string();
        let (rank, total) = standing(board("cube-2").await, &alice_name);
        assert_eq!(first["leaderboard_place"]["rank"], json!(rank), "the card names the row the public board gives her: {:?}", first["leaderboard_place"]);
        assert_eq!(first["leaderboard_place"]["total"], json!(total), "and the size of that board: {:?}", first["leaderboard_place"]);
        assert_eq!(first["leaderboard_place"]["scope"], json!("alltime"), "{:?}", first["leaderboard_place"]);
        assert_eq!(first["leaderboard_place"]["puzzle_id"], json!("cube-2"), "{:?}", first["leaderboard_place"]);

        // A second player, slower: behind her, on a board of one more.
        let second = finish(bob.clone(), "cube-2", 50_000, false).await;
        let bob_name = second["run"]["user_name"].as_str().unwrap().to_string();
        let (bob_rank, bob_total) = standing(board("cube-2").await, &bob_name);
        assert_eq!(second["leaderboard_place"]["rank"], json!(bob_rank), "the slower run is told where it landed: {:?}", second["leaderboard_place"]);
        assert_eq!(second["leaderboard_place"]["total"], json!(bob_total), "on the board both players share: {:?}", second["leaderboard_place"]);
        assert!(bob_rank > rank, "a 50 s record sits behind a 40 s one: {:?} vs {:?}", bob_rank, rank);

        // Faster the second time: the standing is the one the run just earned,
        // not the one the player walked in with.
        let third = finish(bob.clone(), "cube-2", 20_000, false).await;
        let (bob_fast_rank, _) = standing(board("cube-2").await, &bob_name);
        assert_eq!(third["leaderboard_place"]["rank"], json!(bob_fast_rank), "the faster run takes the top row it earned: {:?}", third["leaderboard_place"]);
        assert!(bob_fast_rank < bob_rank, "and that row is higher than the one before it: {:?} vs {:?}", bob_fast_rank, bob_rank);
        let (s, lb) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", lb);
        assert_eq!(lb["rows"][0]["time_ms"], json!(20_000), "the board the card points at carries the time it printed: {:?}", lb["rows"]);
        assert_eq!(lb["rows"][0]["name"], third["run"]["user_name"], "and it belongs to this run: {:?}", lb["rows"]);

        // The board is per puzzle: a record on another board does not borrow a row.
        let other = finish(alice.clone(), "cube-3", 90_000, false).await;
        let cube3 = board("cube-3").await;
        assert_eq!(other["leaderboard_place"]["puzzle_id"], json!("cube-3"), "{:?}", other["leaderboard_place"]);
        assert_eq!(other["leaderboard_place"]["rank"], json!(standing(cube3.clone(), &alice_name).0), "another puzzle is another board: {:?}", other["leaderboard_place"]);
        assert_eq!(other["leaderboard_place"]["total"], json!(cube3.len() as u64), "with its own size: {:?}", other["leaderboard_place"]);
        let cube2 = board("cube-2").await;
        assert_eq!(cube2.len() as u64, bob_total, "and the cube-2 board the earlier run joined is untouched: {:?}", cube2.len());

        // A run that may not record holds no place: the assisted clear pays its
        // practice reward and names no row it is not on.
        let assisted = finish(alice.clone(), "cube-2", 5_000, true).await;
        assert_eq!(assisted["recorded"], json!(false), "{:?}", assisted);
        assert_eq!(assisted["leaderboard_place"], json!(null), "an assisted run holds no place: {:?}", assisted["leaderboard_place"]);
    }

    /// The result card now names the row a record took, but the screen a player
    /// opens to confirm it - the Arena board - stops at `limit` rows, so anyone
    /// outside the top 50 saw no row of their own and no answer to the number the
    /// card had just printed. `GET /api/leaderboards` now carries the caller's own
    /// standing (`me: {rank, total}`) read from the same full list the rows are cut
    /// from, so both screens quote one number.
    #[tokio::test]
    async fn the_board_reports_the_callers_own_standing() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |name: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": name, "password": "board-standing-pw-1"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                v["token"].as_str().unwrap().to_string()
            }
        };
        let finish = |token: String, puzzle: &'static str, claim: u64| {
            let app = app.clone();
            let state = state.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": puzzle, "mode": "free"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                let sid = v["session"]["id"].as_str().unwrap().to_string();
                let proof = session_proof(&state, &sid);
                backdate_session(&state, &sid, 600_000);
                stream_moves(&app, &state, &token, &sid, &proof).await;
                let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": claim}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                assert_eq!(v["recorded"], json!(true), "{:?}", v);
                v
            }
        };

        let alice = register("standing_alice").await;
        let bob = register("standing_bob").await;
        finish(alice.clone(), "cube-2", 45_000).await;
        finish(bob.clone(), "cube-2", 30_000).await;

        // The whole board, read with a limit big enough to hold every row: the
        // standing the endpoint reports has to be the position in this list.
        let (s, full) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2&limit=100", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", full);
        let rows = full["rows"].as_array().cloned().unwrap_or_default();
        let pos = |name: &str| rows.iter().position(|r| r["name"].as_str() == Some(name)).map(|i| i as u64 + 1).unwrap_or(0);
        let bob_rank = pos("standing_bob");
        let alice_rank = pos("standing_alice");
        assert!(bob_rank >= 1 && alice_rank > bob_rank, "a 45 s record sits behind a 30 s one: {:?} vs {:?}", alice_rank, bob_rank);

        // One row visible: Alice is not on it, and the board still answers her.
        let (s, cut) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2&limit=1", Some(&alice), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", cut);
        assert_eq!(cut["rows"].as_array().map(|r| r.len()), Some(1), "the board still stops at the limit: {:?}", cut["rows"]);
        assert_eq!(cut["me"]["rank"], json!(alice_rank), "and names the caller's own row: {:?}", cut["me"]);
        assert_eq!(cut["me"]["total"], json!(rows.len() as u64), "on a board of the size the full list has: {:?}", cut["total"]);
        assert!(cut["rows"].as_array().unwrap().iter().all(|r| r["name"].as_str() != Some("standing_alice")), "her row is genuinely off the visible page: {:?}", cut["rows"]);

        // A signed-out reader gets the rows and no personal standing.
        let (s, anon) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2&limit=1", None, None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", anon);
        assert_eq!(anon["me"], json!(null), "a reader with no token holds no place: {:?}", anon["me"]);
        assert_eq!(anon["total"], json!(rows.len() as u64), "the board size is public: {:?}", anon["total"]);

        // The standing follows the board that was asked for: Bob on his own board.
        let (s, bob_board) = call(&app, "GET", "/api/leaderboards?scope=alltime&puzzle_id=cube-2&limit=1", Some(&bob), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", bob_board);
        assert_eq!(bob_board["me"]["rank"], json!(bob_rank), "{:?}", bob_board["me"]);
        assert_eq!(bob_board["me"]["total"], json!(rows.len() as u64), "{:?}", bob_board["me"]);

        // A scope the player holds no row on says so instead of guessing.
        let (s, daily) = call(&app, "GET", "/api/leaderboards?scope=daily&limit=10", Some(&alice), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", daily);
        assert_eq!(daily["me"], json!(null), "no daily record, no daily place: {:?}", daily["me"]);
        assert!(daily["rows"].as_array().unwrap().iter().all(|r| r["name"].as_str() != Some("standing_alice")), "and her free-board record is not on the daily board: {:?}", daily["rows"]);

        // The XP board answers the same way, from the same full user list.
        let (s, xp) = call(&app, "GET", "/api/leaderboards?scope=xp&limit=1", Some(&alice), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", xp);
        let xp_rank = xp["me"]["rank"].as_u64().unwrap_or(0);
        let xp_total = xp["me"]["total"].as_u64().unwrap_or(0);
        assert!(xp_rank >= 1 && xp_rank <= xp_total, "the xp board names the caller's place in it: {:?}", xp["me"]);
        assert_eq!(xp["rows"].as_array().map(|r| r.len()), Some(1), "and still stops at the limit: {:?}", xp["rows"]);
    }

    /// The same lie the solo board just stopped, one door over: a race finish
    /// carried its own `time_ms`, the race clock only capped that claim, and the
    /// pace that decides the podium is read from the move stream - so a racer who
    /// streamed a real, human-paced solve could post it with `time_ms: 1` and keep
    /// the 1 ms on the podium, in the live-watch modal and in every result card.
    /// The span the server watched the moves land is now a floor under the stored
    /// race time too, so a finished race reports the time it was actually played.
    #[tokio::test]
    async fn a_race_time_cannot_be_shorter_than_the_watched_stream() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("clock_host").await;
        let (guest, guest_id) = register("clock_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Jam", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        // Twenty seconds into the race: the race clock is not what limits the
        // claim here, the played stream is.
        backdate_room(&state, &rid, 20000);
        let proof = room_proof(&state, &rid);

        // The guest plays the race board move by move, so the server watches a
        // real human pace, then finishes with a 1 ms claim stapled to it.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &guest, &sid, &proof).await;
        let watched_ms = state.read(|st| {
            st.sessions.get(&sid).map(|s| watched_span_ms(&s.move_log)).unwrap_or(0)
        });
        assert!(watched_ms >= (proof.len() as u64 - 1) * MIN_MS_PER_MOVE, "the stream really was on pace: {} ms", watched_ms);

        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == guest_id.as_str()).cloned().unwrap();
        assert_eq!(row["finished"], true, "{:?}", row);
        assert_eq!(row["paced"], true, "a watched, human-paced finish is paced: {:?}", row);
        assert_eq!(row["time_ms"], json!(watched_ms), "the race time is the time the server watched, not the 1 ms claim: {:?}", row);

        // An honest claim above the watched span is kept exactly: a second room,
        // a 40 s race clock and a real 25 s finish.
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Jam Dua", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid2 = v["room"]["id"].as_str().unwrap().to_string();
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid2), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid2, 40000);
        let hproof = room_proof(&state, &rid2);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid2}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let hsid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &hsid, &hproof).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid2), Some(&host), Some(json!({"tokens": hproof, "time_ms": 25_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let row = v["room"]["members"].as_array().unwrap().iter().find(|m| m["user_id"] == host_id.as_str()).cloned().unwrap();
        assert_eq!(row["time_ms"], json!(25_000), "an honest claim above the watched span is kept: {:?}", row);
    }

    /// A live race is played as a series (best of 3 or 5), and the room forgot
    /// every decided round the moment a rematch reset it: the players could see
    /// the podium of *this* board and nothing about who was ahead. `Room.round_wins`
    /// now records each decided round, `RoomView.series` is the tally, and a point
    /// follows the race-prize rule - only a clean, paced finish earns one, so an
    /// impossibly fast or solver-assisted lap can win a round on the board and
    /// never the series.
    #[tokio::test]
    async fn a_series_point_goes_to_the_clean_paced_round_winner() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let register = |username: &'static str| {
            let app = app.clone();
            async move {
                let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": username, "password": "rahasia123"}))).await;
                assert_eq!(s, StatusCode::OK, "{:?}", v);
                (v["token"].as_str().unwrap().to_string(), v["user"]["id"].as_str().unwrap().to_string())
            }
        };
        let (host, host_id) = register("series_host").await;
        let (guest, guest_id) = register("series_guest").await;
        let (s, v) = call(&app, "POST", "/api/rooms", Some(&host), Some(json!({"puzzle_id": "cube-2", "name": "Seri", "simulated": false}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rid = v["room"]["id"].as_str().unwrap().to_string();
        assert_eq!(v["room"]["series"], json!([]), "a fresh room has no series score: {:?}", v["room"]);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/join", rid), Some(&guest), None).await;
        assert_eq!(s, StatusCode::OK);
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);

        // Round 1: the guest posts the solution at the gun (unpaced), the host
        // streams a real race and finishes. The clean paced finish takes the point.
        let proof = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&host), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &host, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof, "time_ms": 8_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let wins = v["room"]["round_wins"].as_array().unwrap();
        assert_eq!(wins.len(), 1, "one round decided: {:?}", v["room"]);
        assert_eq!(wins[0]["winner_id"], json!(host_id), "the clean paced finish takes the point: {:?}", wins);
        assert_eq!(wins[0]["winner_name"], json!("series_host"));
        assert_eq!(v["room"]["series"], json!([{"user_id": host_id, "name": "series_host", "wins": 1}]), "{:?}", v["room"]["series"]);

        // Round 2: the guest answers with a watched, paced race of their own.
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);
        let proof2 = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&guest), Some(json!({"puzzle_id": "cube-2", "mode": "room", "room_id": rid}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let gsid = v["session"]["id"].as_str().unwrap().to_string();
        stream_moves(&app, &state, &guest, &gsid, &proof2).await;
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof2, "time_ms": 9_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        // The host posts the same board at the gun, so the round can close: an
        // unpaced finish is still a finish, it just cannot take the point.
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof2, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let series = v["room"]["series"].as_array().unwrap();
        assert_eq!(series.len(), 2, "both players have a point: {:?}", series);
        assert!(series.iter().all(|s| s["wins"] == json!(1)), "the series is level: {:?}", series);

        // Round 3: only an impossible pace finishes, so the round is decided with
        // no point at all - the series does not reward a board posted at the gun.
        let (s, _) = call(&app, "POST", &format!("/api/rooms/{}/start", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK);
        backdate_room(&state, &rid, 10000);
        let proof3 = room_proof(&state, &rid);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&guest), Some(json!({"tokens": proof3, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/finish", rid), Some(&host), Some(json!({"tokens": proof3, "time_ms": 1}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let (s, v) = call(&app, "POST", &format!("/api/rooms/{}/rematch", rid), Some(&host), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["room"]["round_wins"].as_array().unwrap().len(), 2, "an unpaced round adds no point: {:?}", v["room"]);
        assert_eq!(v["room"]["round_wins"][0]["round"], json!(0));
        assert_eq!(v["room"]["round_wins"][1]["round"], json!(1));
        let _ = guest_id;
    }

    /// A prize is an income, so it needs the same pace a record needs: one the
    /// server watched. A completion that streams nothing is a solution solved off
    /// the board with a plausible claim stapled to it - the claim can be satisfied
    /// by waiting, so every puzzle in the catalog (1380 XP and 586 credits a day on
    /// the free boards alone) could be collected by a script that never played.
    #[tokio::test]
    async fn an_unwatched_solve_cannot_take_the_prize() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/register", None, Some(json!({"username": "unwatched", "password": "probesahaja123"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token = v["token"].as_str().unwrap().to_string();

        // 1. Free board, solved offline, no stream, a padded claim: it still pays a
        // practice consolation (the run is real), but the puzzle's prize stays unclaimed.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["witnessed"], json!(false), "nothing was streamed: {:?}", v);
        assert_eq!(v["free_progress"]["counted"], json!(false), "an unwatched run cannot count: {:?}", v["free_progress"]);
        assert_eq!(v["free_progress"]["prize_paid"], json!(false), "an unwatched run cannot take the prize: {:?}", v["free_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(2), "a tenth of the 20 XP free prize as a consolation: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "no credits without a watched pace: {:?}", v["rewards"]);
        let claimed = state.read(|st| st.users.values().find(|u| u.username == "unwatched").map(|u| u.free_prize_day.clone()).unwrap_or_default());
        assert!(claimed.is_empty(), "the day's free prize is still there to be earned: {:?}", claimed);

        // 2. A trial clear posted with no stream earns no stars and clears nothing.
        let trial = rubhysant_core::trials_ref().iter().find(|t| t.puzzle_id == "cube-2").cloned().expect("cube-2 trial");
        let tid = trial.id.clone();
        state.write(|st| {
            for u in st.users.values_mut() {
                for req in &trial.requires {
                    u.progress.entry(req.clone()).or_insert(TrialProgress { stars: 1, best_time_ms: 60_000, best_moves: 40, cleared_at: 0 });
                }
            }
        });
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "trial", "trial_id": tid.clone()}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 60_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["trial_progress"]["counted"], json!(false), "an unwatched trial clear does not count: {:?}", v["trial_progress"]);
        assert_eq!(v["trial_progress"]["stars"], 0, "an unwatched clear earns no stars: {:?}", v["trial_progress"]);
        assert_eq!(v["trial_progress"]["witnessed"], json!(false), "{:?}", v["trial_progress"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["progress"].get(&tid).is_none(), "an unwatched clear leaves the trial uncleared: {:?}", me["user"]["progress"]);

        // 3. The daily board: the same claim, the same tenth, and the day's prize and
        // personal best stay unwritten.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let diff = v["puzzle"]["difficulty"].as_u64().expect("difficulty");
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = play_one_move_board_no_stream(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 60_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["daily_progress"]["counted"], json!(false), "an unwatched daily clear does not count: {:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["prize_paid"], json!(false), "{:?}", v["daily_progress"]);
        assert_eq!(v["rewards"]["xp"], json!((25 + diff * 4) / 10), "a tenth of the daily prize: {:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(0), "{:?}", v["rewards"]);
        let (s, me) = call(&app, "GET", "/api/me", Some(&token), None).await;
        assert_eq!(s, StatusCode::OK);
        assert!(me["user"]["daily"].as_object().unwrap().is_empty(), "an unwatched daily clear writes no personal best: {:?}", me["user"]["daily"]);

        // 4. The same daily board played the way the browser plays it - one move,
        // streamed - pays the prize it just held back.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token), Some(json!({"mode": "daily"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = play_one_move_board(&app, &state, &token, &sid).await;
        backdate_session(&state, &sid, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token), Some(json!({"moves": proof, "elapsed_ms": 60_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["daily_progress"]["counted"], json!(true), "a watched daily clear counts: {:?}", v["daily_progress"]);
        assert_eq!(v["daily_progress"]["prize_paid"], json!(true), "{:?}", v["daily_progress"]);
        assert_eq!(v["rewards"]["xp"], json!(25 + diff * 4), "{:?}", v["rewards"]);
        assert_eq!(v["rewards"]["credits"], json!(15 + diff * 3), "{:?}", v["rewards"]);
    }

    /// The same one-move board, but without streaming it: the shape of a script
    /// that solved the board off the server and posted the answer.
    /// A player's own attempt log. `GET /api/me/runs` exists because a dozen
    /// fairness cycles taught the server to judge *when* and *how* a run was
    /// played and then let that judgement disappear with the result card: the
    /// Profile could show only `stats.best`, which is records by definition, so an
    /// honest practice lap or a non-recorded attempt vanished when the board
    /// closed. This checks the log answers with the player's own runs, newest
    /// first, carrying the same flags the completion stored - and nothing of
    /// anybody else's.
    #[tokio::test]
    async fn my_run_history_shows_my_own_attempts_and_what_each_was_worth() {
        let state = AppState::new(None, true);
        let app = build_router(state.clone());
        let (s, v) = call(&app, "POST", "/api/auth/guest", None, Some(json!({"display_name": "Pencatat"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token_a = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", "/api/auth/guest", None, Some(json!({"display_name": "Penonton"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token_b = v["token"].as_str().unwrap().to_string();

        // 1. A clean, paced run of a server-drawn cube-2 board: it records.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token_a), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid = v["session"]["id"].as_str().unwrap().to_string();
        let proof = session_proof(&state, &sid);
        backdate_session(&state, &sid, 600_000);
        stream_moves(&app, &state, &token_a, &sid, &proof).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid), Some(&token_a), Some(json!({"moves": proof, "elapsed_ms": 30_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(true), "the honest run records: {:?}", v);
        let counted_id = v["run"]["id"].as_str().unwrap().to_string();

        // 2. A hand-drawn one-move board: it pays a practice consolation and never
        // records, so the log has to say so afterwards.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token_a), Some(json!({"puzzle_id": "cube-2", "mode": "free", "scramble_len": 1, "seed": 9}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid2 = v["session"]["id"].as_str().unwrap().to_string();
        let proof2 = play_one_move_board(&app, &state, &token_a, &sid2).await;
        backdate_session(&state, &sid2, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid2), Some(&token_a), Some(json!({"moves": proof2, "elapsed_ms": 20_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["recorded"], json!(false), "a hand-drawn board never records: {:?}", v);
        let practice_id = v["run"]["id"].as_str().unwrap().to_string();

        // 3. A run the bundled solver helped with: it pays a quarter and takes no
        // record, and the log must name that too.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token_a), Some(json!({"puzzle_id": "cube-3", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid3 = v["session"]["id"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/solve", sid3), Some(&token_a), Some(json!({}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let assisted_proof: Vec<Value> = v["solution"].as_array().unwrap().iter().map(|t| json!(t["token"].as_str().unwrap())).collect();
        backdate_session(&state, &sid3, 600_000);
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid3), Some(&token_a), Some(json!({"moves": assisted_proof, "elapsed_ms": 40_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["run"]["assisted"], json!(true), "the solver marks the run: {:?}", v);
        let assisted_id = v["run"]["id"].as_str().unwrap().to_string();

        // 4. Somebody else plays a run of their own; it must not appear in A's log.
        let (s, v) = call(&app, "POST", "/api/sessions", Some(&token_b), Some(json!({"puzzle_id": "cube-2", "mode": "free"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let sid_b = v["session"]["id"].as_str().unwrap().to_string();
        let proof_b = session_proof(&state, &sid_b);
        backdate_session(&state, &sid_b, 600_000);
        stream_moves(&app, &state, &token_b, &sid_b, &proof_b).await;
        let (s, v) = call(&app, "POST", &format!("/api/sessions/{}/complete", sid_b), Some(&token_b), Some(json!({"moves": proof_b, "elapsed_ms": 35_000}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let other_id = v["run"]["id"].as_str().unwrap().to_string();

        // 5. The log itself.
        let (s, v) = call(&app, "GET", "/api/me/runs", Some(&token_a), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let rows = v["runs"].as_array().unwrap();
        assert_eq!(v["total"], json!(3), "A has exactly three runs: {:?}", v);
        assert_eq!(rows.len(), 3, "{:?}", rows);
        assert_eq!(v["counted"], json!(1), "one of the three is a clean, paced record: {:?}", v);
        let ids: Vec<&str> = rows.iter().map(|r| r["id"].as_str().unwrap()).collect();
        assert_eq!(ids, vec![assisted_id.as_str(), practice_id.as_str(), counted_id.as_str()], "newest run first, and never another player's: {:?}", ids);
        assert!(ids.iter().all(|i| *i != other_id.as_str()), "another account's run leaked into the log: {:?}", ids);
        let counted_row = rows.iter().find(|r| r["id"] == json!(counted_id)).unwrap();
        assert_eq!(counted_row["recorded"], json!(true), "{:?}", counted_row);
        assert_eq!(counted_row["assisted"], json!(false), "{:?}", counted_row);
        assert_eq!(counted_row["paced"], json!(true), "{:?}", counted_row);
        assert_eq!(counted_row["practice"], json!(false), "a counted run is not a practice lap: {:?}", counted_row);
        assert_eq!(counted_row["moves"], json!(proof.len()), "{:?}", counted_row);
        let practice_row = rows.iter().find(|r| r["id"] == json!(practice_id)).unwrap();
        assert_eq!(practice_row["recorded"], json!(false), "{:?}", practice_row);
        assert_eq!(practice_row["practice"], json!(true), "{:?}", practice_row);
        let assisted_row = rows.iter().find(|r| r["id"] == json!(assisted_id)).unwrap();
        assert_eq!(assisted_row["assisted"], json!(true), "{:?}", assisted_row);
        assert_eq!(assisted_row["practice"], json!(true), "{:?}", assisted_row);

        // `limit` is honoured and cannot empty the log or dump the whole table.
        let (s, v) = call(&app, "GET", "/api/me/runs?limit=1", Some(&token_a), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["runs"].as_array().unwrap().len(), 1, "{:?}", v);
        assert_eq!(v["total"], json!(3), "the total still counts every run: {:?}", v);
        let (s, v) = call(&app, "GET", "/api/me/runs?limit=0", Some(&token_a), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert_eq!(v["runs"].as_array().unwrap().len(), 1, "a zero limit still answers one row: {:?}", v);

        // The log is private: no token, no runs.
        let (s, _) = call(&app, "GET", "/api/me/runs", None, None).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED, "an anonymous request must not read a run log");
        // And a player with no runs gets an empty log, not somebody else's.
        let (s, v) = call(&app, "POST", "/api/auth/guest", None, Some(json!({"display_name": "Baru"}))).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        let token_c = v["token"].as_str().unwrap().to_string();
        let (s, v) = call(&app, "GET", "/api/me/runs", Some(&token_c), None).await;
        assert_eq!(s, StatusCode::OK, "{:?}", v);
        assert!(v["runs"].as_array().unwrap().is_empty(), "a fresh player has no runs: {:?}", v);
        assert_eq!(v["total"], json!(0), "{:?}", v);
    }

    /// The shared run buffer rotates at `MAX_RUNS`, and it used to rotate
    /// first-in first-out: `st.runs.drain(0..excess)` dropped the oldest rows
    /// whatever they were, and the oldest rows are the records. Nothing else
    /// keeps a record - `stats.best` stores a time, not the run - so after
    /// `MAX_RUNS` completions the fastest run on a puzzle was deleted by
    /// somebody else's practice lap: the all-time board lost the row, the
    /// replay URL answered `404`, and the owner's Profile history lost the
    /// attempt. Rotation now leaves records alone while any practice lap is
    /// left to drop, and it never takes a player's newest attempts.
    #[tokio::test]
    async fn the_run_buffer_rotates_practice_laps_before_any_record() {
        fn practice(uid: &str, n: usize, at: i64) -> Run {
            Run {
                id: format!("run_{}_{}", uid, n),
                user_id: uid.into(),
                user_name: uid.into(),
                puzzle_id: "cube-3".into(),
                mode: "free".into(),
                time_ms: 9_000 + n as u64,
                moves: 20,
                recorded: false,
                paced: true,
                created_at: at,
                ..Default::default()
            }
        }
        let state = AppState::new(None, false);
        let cap = crate::api::MAX_RUNS;
        let record_id = "run_legacy_record";
        state.write(|st| {
            // The one row the whole universe is supposed to remember: a fast,
            // clean run, and the oldest entry in the buffer.
            st.runs.push(Run {
                id: record_id.into(),
                user_id: "legacy_record".into(),
                user_name: "Legacy Record".into(),
                puzzle_id: "cube-3".into(),
                mode: "free".into(),
                time_ms: 1_000,
                moves: 20,
                recorded: true,
                paced: true,
                created_at: 1,
                ..Default::default()
            });
            // A player with 25 practice attempts, so the history slice is real.
            for n in 0..25 {
                st.runs.push(practice("hist", n, 10 + n as i64));
            }
            // And a busy universe that filled the rest of the buffer.
            for n in 0..(cap - 26) {
                st.runs.push(practice("noise", n, 1_000 + n as i64));
            }
        });
        assert_eq!(state.read(|st| st.runs.len()), cap, "the fixture fills the buffer exactly");

        // Two hundred more completions from the busy player rotate the buffer.
        for n in 0..200 {
            state.write(|st| {
                st.runs.push(practice("noise", cap + n, 9_000_000 + n as i64));
                crate::api::trim_runs(st, cap);
            });
        }
        let (len, ids, leaderboard) = state.read(|st| {
            let ids: Vec<String> = st.runs.iter().map(|r| r.id.clone()).collect();
            let rows = crate::api::leaderboard_rows(st, st.runs.iter().collect(), 10);
            (st.runs.len(), ids, rows)
        });
        assert_eq!(len, cap, "the buffer still never exceeds the cap");
        assert!(ids.iter().any(|i| i == record_id), "a record must survive the rotation, oldest rows left = {:?}", &ids[..3]);
        assert_eq!(leaderboard.len(), 1, "the rotated board still has its record: {:?}", leaderboard);
        assert_eq!(leaderboard[0]["name"], json!("Legacy Record"));
        assert_eq!(leaderboard[0]["time_ms"], json!(1_000));

        // The busiest player's newest attempts are the Profile history:
        // rotations that drop practice laps must not empty it.
        let hist_ids: Vec<String> = ids.iter().filter(|i| i.starts_with("run_hist_")).cloned().collect();
        assert_eq!(hist_ids.len(), crate::api::RUN_HISTORY_KEEP, "the newest attempts stay: {:?}", hist_ids);
        assert!(hist_ids.iter().any(|i| i == "run_hist_24"), "the latest attempt is still on file: {:?}", hist_ids);
        assert!(!hist_ids.iter().any(|i| i == "run_hist_0"), "the oldest attempt was the one dropped: {:?}", hist_ids);
    }

    fn play_one_move_board_no_stream(state: &AppState, sid: &str) -> Vec<Value> {
        use rubhysant_core::{canonical_token, find_puzzle, parse_token, scramble_tokens, Puzzle};
        let (puzzle_id, seed) = state.read(|st| {
            let s = st.sessions.get(sid).expect("session exists");
            (s.puzzle_id.clone(), s.seed)
        });
        let def = find_puzzle(&puzzle_id).expect("puzzle def");
        let puzzle = Puzzle::new(def.kind.clone()).expect("puzzle builds");
        let answer = scramble_tokens(&puzzle, 1, seed.wrapping_add(11)).remove(0);
        let mv = parse_token(&puzzle, &answer).expect("generator token parses").remove(0);
        let scr = canonical_token(&mv.inverse());
        state.write(|st| {
            if let Some(s) = st.sessions.get_mut(sid) {
                s.scramble = vec![scr];
            }
        });
        vec![json!(answer)]
    }

}
