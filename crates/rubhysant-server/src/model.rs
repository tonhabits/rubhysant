//! Persistent data model of the RUBHYSANT universe server.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Equipped {
    #[serde(default)]
    pub skin: Option<String>,
    #[serde(default)]
    pub skyline: Option<String>,
    #[serde(default)]
    pub soundscape: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct UserStats {
    #[serde(default)]
    pub solves: u32,
    #[serde(default)]
    pub total_moves: u64,
    #[serde(default)]
    pub total_time_ms: u64,
    #[serde(default)]
    pub best: HashMap<String, u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct TrialProgress {
    pub stars: u8,
    pub best_time_ms: u64,
    pub best_moves: u32,
    pub cleared_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct EventProgress {
    #[serde(default)]
    pub completed: Vec<String>,
    #[serde(default)]
    pub total_time_ms: u64,
    #[serde(default)]
    pub joined_at: i64,
    #[serde(default)]
    pub bonus_claimed: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct DailyAttempt {
    pub best_time_ms: u64,
    pub best_moves: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Notification {
    pub id: String,
    pub kind: String,
    /// Language-neutral key for the text: the client renders the title as
    /// `t(key)` and the body as `t(key + ".body")` with `vars`, so a player who
    /// switched the app to English reads English here too. Empty on rows
    /// written before this existed, where `title`/`body` are the fallback.
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub vars: serde_json::Value,
    pub title: String,
    pub body: String,
    pub created_at: i64,
    #[serde(default)]
    pub read: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct User {
    pub id: String,
    pub username: String,
    pub display_name: String,
    #[serde(default)]
    pub is_guest: bool,
    #[serde(default)]
    pub simulated: bool,
    #[serde(default)]
    pub is_owner: bool,
    #[serde(default)]
    pub password_hash: String,
    #[serde(default)]
    pub salt: String,
    #[serde(default)]
    pub bio: String,
    #[serde(default)]
    pub title: String,
    /// Language-neutral key for an Archivist's role title (`bot.title.*`): the
    /// client renders it in the current language and `title` stays as the
    /// Indonesian fallback. Empty for a title a player typed themselves.
    #[serde(default)]
    pub title_key: String,
    #[serde(default)]
    pub xp: u64,
    #[serde(default)]
    pub season_xp: u64,
    #[serde(default)]
    pub credits: u64,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub last_seen: i64,
    #[serde(default)]
    pub inventory: Vec<String>,
    #[serde(default)]
    pub equipped: Equipped,
    #[serde(default)]
    pub progress: HashMap<String, TrialProgress>,
    #[serde(default)]
    pub achievements: Vec<String>,
    #[serde(default)]
    pub stats: UserStats,
    #[serde(default)]
    pub season_claimed: Vec<u32>,
    #[serde(default)]
    pub event_progress: HashMap<String, EventProgress>,
    /// Expeditions this user has already cleared once. An expedition is a
    /// community board, and only its first clear pays the full reward: a repeat
    /// clear is a practice lap, exactly like a repeat event clear.
    #[serde(default)]
    pub expeditions_cleared: Vec<String>,
    #[serde(default)]
    pub daily: HashMap<String, DailyAttempt>,
    /// The UTC day on which a free-mode prize was last paid for a puzzle.
    /// A free board is drawn server-side, but the server never sees the moves
    /// land, so the same puzzle could be solved again and again for the full
    /// prize; one prize per puzzle per UTC day makes a replay a practice lap.
    #[serde(default)]
    pub free_prize_day: HashMap<String, String>,
    /// UTC day and count of consolation payments (a tenth of a prize) already
    /// paid today. Practice laps only ever pay a small consolation, and capping
    /// how many of them pay anything stops a script from looping one solved
    /// board for endless XP.
    #[serde(default)]
    pub consolation_day: String,
    #[serde(default)]
    pub consolation_count: u32,
    /// UTC day and count of full room-race prizes already paid today. A race is
    /// the social mode, but a room can be opened, started and rematched by one
    /// account alone, so the prize is bounded like the free-board prize: past
    /// the daily allowance a race is a practice lap.
    #[serde(default)]
    pub room_prize_day: String,
    #[serde(default)]
    pub room_prize_count: u32,
    /// UTC day and count of full prizes paid today for clearing *someone else's*
    /// community board (an event challenge or an expedition). Anyone may publish
    /// a board, so "the first clear of another explorer's board pays" has no
    /// ceiling of its own: one account could publish a hundred events and a
    /// second account could clear each of them once for the full prize. Past
    /// `MAX_COMMUNITY_PRIZES_PER_DAY` a community clear is a practice lap.
    #[serde(default)]
    pub community_prize_day: String,
    #[serde(default)]
    pub community_prize_count: u32,
    /// UTC day and count of community boards (events and expeditions) this user
    /// has published. Publishing is public and nothing prunes it, so an uncapped
    /// publisher could fill the Arena's events list and the Studio board with
    /// junk boards - and hand a second account an endless supply of "first"
    /// clears.
    #[serde(default)]
    pub boards_day: String,
    #[serde(default)]
    pub boards_count: u32,
    #[serde(default)]
    pub notifications: Vec<Notification>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Run {
    pub id: String,
    pub user_id: String,
    pub user_name: String,
    pub puzzle_id: String,
    pub mode: String,
    #[serde(default)]
    pub ref_id: Option<String>,
    #[serde(default)]
    pub challenge_id: Option<String>,
    pub time_ms: u64,
    pub moves: u32,
    #[serde(default)]
    pub assisted: bool,
    /// True when this run is allowed to count as a record: a clean solve of a
    /// board the player did not draw at a catalog scramble length. Legacy runs
    /// and seeded runs default to true.
    #[serde(default = "default_true")]
    pub recorded: bool,
    /// True when the reported span is at least `moves * api::MIN_MS_PER_MOVE`, the
    /// fastest pace the server believes a player held on the board. Legacy runs
    /// default to true.
    #[serde(default = "default_true")]
    pub paced: bool,
    #[serde(default)]
    pub simulated: bool,
    #[serde(default)]
    pub scramble: Vec<String>,
    #[serde(default)]
    pub solution: Vec<String>,
    pub created_at: i64,
    #[serde(default)]
    pub stars: u8,
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct MarketItem {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub description: String,
    pub creator_id: String,
    pub creator_name: String,
    pub price: u64,
    #[serde(default)]
    pub rating_sum: u64,
    #[serde(default)]
    pub rating_count: u64,
    #[serde(default)]
    pub ratings: HashMap<String, u8>,
    #[serde(default)]
    pub downloads: u64,
    pub payload: serde_json::Value,
    #[serde(default)]
    pub tags: Vec<String>,
    pub created_at: i64,
    #[serde(default)]
    pub official: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Comment {
    pub id: String,
    pub author_id: String,
    pub author_name: String,
    pub body: String,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Post {
    pub id: String,
    pub channel: String,
    pub author_id: String,
    pub author_name: String,
    pub author_title: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub likes: Vec<String>,
    pub created_at: i64,
    #[serde(default)]
    pub comments: Vec<Comment>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Crew {
    pub id: String,
    pub name: String,
    pub motto: String,
    pub leader_id: String,
    pub leader_name: String,
    #[serde(default)]
    pub members: Vec<String>,
    pub created_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct EventChallenge {
    pub id: String,
    pub title: String,
    pub title_en: String,
    pub puzzle_id: String,
    pub seed: u64,
    pub par_moves: u32,
    pub par_time_ms: u64,
    pub reward_credits: u64,
    pub reward_xp: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Event {
    pub id: String,
    pub title: String,
    pub title_en: String,
    pub description: String,
    pub description_en: String,
    pub kind: String,
    pub starts_at: i64,
    pub ends_at: i64,
    pub accent: String,
    #[serde(default)]
    pub challenges: Vec<EventChallenge>,
    #[serde(default)]
    pub reward_credits: u64,
    #[serde(default)]
    pub reward_xp: u64,
    #[serde(default)]
    pub official: bool,
    #[serde(default)]
    pub created_by: Option<String>,
    #[serde(default)]
    pub participants: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct SeasonTier {
    pub tier: u32,
    pub xp_required: u64,
    pub reward_kind: String,
    pub reward_value: String,
    pub reward_label: String,
    pub credits: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Season {
    pub id: String,
    pub number: u32,
    pub title: String,
    pub title_en: String,
    pub lore: String,
    pub lore_en: String,
    pub starts_at: i64,
    pub ends_at: i64,
    #[serde(default)]
    pub tiers: Vec<SeasonTier>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Expedition {
    pub id: String,
    pub title: String,
    pub description: String,
    pub author_id: String,
    pub author_name: String,
    pub puzzle_id: String,
    pub seed: u64,
    pub scramble_len: u32,
    pub par_moves: u32,
    pub par_time_ms: u64,
    #[serde(default)]
    pub skin: Option<String>,
    pub created_at: i64,
    #[serde(default)]
    pub plays: u64,
    #[serde(default)]
    pub completions: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Blueprint {
    pub id: String,
    pub owner_id: String,
    pub name: String,
    pub puzzle_id: String,
    pub seed: u64,
    pub scramble_len: u32,
    pub par_moves: u32,
    pub par_time_ms: u64,
    #[serde(default)]
    pub notes: String,
    pub created_at: i64,
}

/// One move as the server watched it arrive on the wire. The browser streams the
/// history it holds to `POST /api/sessions/{id}/move` as it plays, so the server
/// keeps its own arrival clock for the exact tokens it is later asked to accept,
/// instead of believing the single `elapsed_ms` claim that arrives with the
/// finish. A run whose moves never landed is a run the server did not watch.
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct MoveStamp {
    pub token: String,
    #[serde(default)]
    pub at_ms: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Session {
    pub id: String,
    pub user_id: String,
    pub puzzle_id: String,
    pub mode: String,
    #[serde(default)]
    pub ref_id: Option<String>,
    #[serde(default)]
    pub challenge_id: Option<String>,
    pub seed: u64,
    pub scramble: Vec<String>,
    pub started_at: i64,
    /// Millisecond creation clock so fast solves are not rounded down to whole seconds.
    #[serde(default)]
    pub started_at_ms: i64,
    pub created_at: i64,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub trial_id: Option<String>,
    #[serde(default)]
    pub room_round: Option<u32>,
    #[serde(default)]
    pub room_started_at: Option<i64>,
    /// True once this session asked the server solver for its solution. The
    /// completion path reads it, so a client cannot press the Solver button and
    /// then report `assisted: false` to keep a leaderboard place.
    #[serde(default)]
    pub solver_used: bool,
    /// True when the client picked the board itself (`seed` / `scramble_len`
    /// override on a free session). Such a run is practice: it pays its rewards
    /// but it cannot write a personal record or reach a leaderboard.
    #[serde(default)]
    pub custom_board: bool,
    /// The moves as the server saw them land, with the server's own arrival clock. A
    /// session whose log matches the submitted solution and covers it at a human pace
    /// is the only kind that can write a personal record.
    #[serde(default)]
    pub move_log: Vec<MoveStamp>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RoomMember {
    pub user_id: String,
    pub name: String,
    #[serde(default)]
    pub ready: bool,
    #[serde(default)]
    pub progress: u32,
    #[serde(default)]
    pub finished: bool,
    #[serde(default)]
    pub time_ms: u64,
    #[serde(default)]
    pub moves: u32,
    #[serde(default)]
    pub simulated: bool,
    #[serde(default)]
    pub target_ms: u64,
    /// True when the finish came from a solver-assisted run. Assisted runs never
    /// count on a leaderboard, so a room race marks them and ranks them after
    /// every clean finish instead of crowning them.
    #[serde(default)]
    pub assisted: bool,
    /// False when the stored race time is shorter than `moves * MIN_MS_PER_MOVE`,
    /// i.e. the moves could not have been played on the board at that pace. A
    /// finish like that is still a finish, but it is ranked behind every paced
    /// one, exactly like a solver-assisted finish. Legacy rows default to paced.
    #[serde(default = "paced_default")]
    pub paced: bool,
    /// True when the finish's moves were streamed to the server as they landed
    /// and the log matches the submitted tokens token-for-token, so the pace is
    /// one the server watched instead of a number in the request body. A finish
    /// without a witness is not paced, however convincing its time claim looks.
    /// Legacy rows default to witnessed.
    #[serde(default = "paced_default")]
    pub witnessed: bool,
    /// True when the racer walked out of the room *after* putting a result on
    /// this round's board. The row stays (so leaving cannot erase a solver mark
    /// or an impossible pace, and cannot hand the same racer a clean re-entry
    /// into the same board) but it no longer counts as a member: it does not
    /// hold the race open, take a seat or keep the chat door open. A rematch
    /// drops the departed rows. Legacy rows default to present.
    #[serde(default)]
    pub left: bool,
}

fn paced_default() -> bool {
    true
}

impl Default for RoomMember {
    fn default() -> Self {
        RoomMember {
            user_id: String::new(),
            name: String::new(),
            ready: false,
            progress: 0,
            finished: false,
            time_ms: 0,
            moves: 0,
            simulated: false,
            target_ms: 0,
            assisted: false,
            paced: true,
            witnessed: true,
            left: false,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Room {
    pub id: String,
    pub code: String,
    pub name: String,
    pub host_id: String,
    pub host_name: String,
    pub puzzle_id: String,
    pub seed: u64,
    pub status: String,
    #[serde(default)]
    pub members: Vec<RoomMember>,
    pub created_at: i64,
    #[serde(default)]
    pub started_at: i64,
    /// Millisecond race-start clock so fast finishes keep sub-second precision.
    #[serde(default)]
    pub started_at_ms: i64,
    #[serde(default)]
    pub simulated: bool,
    #[serde(default)]
    pub chat: Vec<ChatMessage>,
    #[serde(default)]
    pub scramble: Vec<String>,
    #[serde(default)]
    pub round: u32,
    /// User ids that asked the server solver for help during the current round.
    /// The mark belongs to the race, not to a membership row, so leaving the room
    /// and joining again mid-race cannot wipe it. A rematch clears it (a new
    /// scramble), and any finish in the round is marked assisted whatever the
    /// client reports.
    #[serde(default)]
    pub round_solver: Vec<String>,
    /// The rounds of this room already decided, oldest first: the series score the
    /// players can read while they rematch. A live race is a series (best of 3 or
    /// 5), and the room forgot every finished round the moment it reset.
    #[serde(default)]
    pub round_wins: Vec<RoundWin>,
}

/// One decided round of a room series: who took it and in what time. A series
/// point follows the race prize rule - only a clean, paced finish earns one - so
/// a solver-assisted or impossibly fast lap can win the round on the board and
/// never the series.
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct RoundWin {
    #[serde(default)]
    pub round: u32,
    #[serde(default)]
    pub winner_id: String,
    #[serde(default)]
    pub winner_name: String,
    #[serde(default)]
    pub time_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct FeedbackEvent {
    #[serde(default)]
    pub at: i64,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub priority: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub by: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct FeedbackDeliveryAttempt {
    #[serde(default)]
    pub at: i64,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub attempts: u32,
    #[serde(default)]
    pub http_status: Option<u16>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct FeedbackDelivery {
    #[serde(default)]
    pub configured: bool,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub attempts: u32,
    #[serde(default)]
    pub http_status: Option<u16>,
    #[serde(default)]
    pub last_attempt_at: Option<i64>,
    #[serde(default)]
    pub delivered_at: Option<i64>,
    #[serde(default)]
    pub history: Vec<FeedbackDeliveryAttempt>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Feedback {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub contact: String,
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub user_name: String,
    #[serde(default)]
    pub page: String,
    #[serde(default)]
    pub puzzle_id: Option<String>,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub priority: String,
    #[serde(default)]
    pub votes: Vec<String>,
    #[serde(default)]
    pub owner_note: String,
    #[serde(default)]
    pub seen_by_owner: bool,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub delivery: FeedbackDelivery,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub updated_at: i64,
    #[serde(default)]
    pub resolved_at: Option<i64>,
    #[serde(default)]
    pub history: Vec<FeedbackEvent>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct ChatMessage {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub title: String,
    /// The `bot.title.*` key behind `title` when the line was written by an
    /// Archivist, so the name's role follows the language toggle too.
    #[serde(default)]
    pub title_key: String,
    pub body: String,
    /// Language-neutral key for the archived seed lines ("chat.seed.*"): the
    /// client renders `t(key)` with `vars`, so the Archivists' chat follows the
    /// language toggle. Empty on anything a player typed and on rows written
    /// before this existed, where `body` is the fallback.
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub vars: serde_json::Value,
    pub at: i64,
    #[serde(default)]
    pub simulated: bool,
}

/// Current on-disk universe schema version. Older files are migrated on load
/// after a backup copy is written next to them.
pub const MAX_CONSOLATIONS_PER_DAY: u32 = 10;

/// How many room races pay the full prize per UTC day.
pub const MAX_ROOM_PRIZES_PER_DAY: u32 = 8;

/// How many full prizes a player may earn per UTC day by clearing someone else's
/// community board (an event challenge or an expedition). Community boards are
/// published by anyone, so their "first clear" prize needs the same daily bound
/// the free, daily, trial and race prizes already have.
pub const MAX_COMMUNITY_PRIZES_PER_DAY: u32 = 6;

/// How many community boards (events and expeditions together) one account may
/// publish per UTC day.
pub const MAX_BOARDS_PER_DAY: u32 = 4;

pub const SCHEMA_VERSION: u32 = 2;

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct UniverseState {
    #[serde(default)]
    pub schema_version: u32,
    pub users: HashMap<String, User>,
    pub usernames: HashMap<String, String>,
    pub tokens: HashMap<String, String>,
    #[serde(default)]
    pub runs: Vec<Run>,
    #[serde(default)]
    pub sessions: HashMap<String, Session>,
    #[serde(default)]
    pub market: Vec<MarketItem>,
    #[serde(default)]
    pub posts: Vec<Post>,
    #[serde(default)]
    pub crews: Vec<Crew>,
    #[serde(default)]
    pub events: Vec<Event>,
    #[serde(default)]
    pub season: Season,
    #[serde(default)]
    pub expeditions: Vec<Expedition>,
    #[serde(default)]
    pub blueprints: Vec<Blueprint>,
    #[serde(default)]
    pub rooms: HashMap<String, Room>,
    #[serde(default)]
    pub chat: Vec<ChatMessage>,
    #[serde(default)]
    pub feedback: Vec<Feedback>,
    #[serde(default)]
    pub owner_id: Option<String>,
    #[serde(default)]
    pub online: HashMap<String, i64>,
    #[serde(default)]
    pub counter: u64,
    #[serde(default)]
    pub created_at: i64,
}

impl UniverseState {
    pub fn next_id(&mut self, prefix: &str) -> String {
        self.counter += 1;
        format!("{}_{:06x}", prefix, self.counter)
    }
}
