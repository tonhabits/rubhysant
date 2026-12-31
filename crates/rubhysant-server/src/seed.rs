//! Deterministic seed content so the universe feels alive from the first boot.

use crate::model::*;
use rubhysant_core::{
    catalog, find_puzzle, scramble_tokens, seed_from, solve_tokens, trials, Rng,
};
use serde_json::json;
use std::collections::HashMap;

#[allow(clippy::too_many_arguments)]
fn bot(
    id: &str,
    username: &str,
    display_name: &str,
    title: &str,
    bio: &str,
    xp: u64,
    credits: u64,
    now: i64,
    rng: &mut Rng,
) -> User {
    User {
        id: id.into(),
        username: username.into(),
        display_name: display_name.into(),
        is_guest: false,
        simulated: true,
        is_owner: false,
        password_hash: String::new(),
        salt: String::new(),
        bio: bio.into(),
        title: title.into(),
        title_key: seed_title_key(title).unwrap_or("").to_string(),
        xp,
        season_xp: xp / 3,
        credits,
        created_at: now - 86_400 * 40 - rng.below(86_400 * 60) as i64,
        last_seen: now - rng.below(900) as i64,
        inventory: Vec::new(),
        equipped: Equipped::default(),
        progress: HashMap::new(),
        achievements: Vec::new(),
        stats: UserStats::default(),
        season_claimed: Vec::new(),
        event_progress: HashMap::new(),
        expeditions_cleared: Vec::new(),
        daily: HashMap::new(),
        free_prize_day: HashMap::new(),
        consolation_day: String::new(),
        consolation_count: 0,
        room_prize_day: String::new(),
        room_prize_count: 0,
        community_prize_day: String::new(),
        community_prize_count: 0,
        boards_day: String::new(),
        boards_count: 0,
        notifications: Vec::new(),
    }
}

#[allow(clippy::too_many_arguments)]
fn item(
    id: &str,
    kind: &str,
    name: &str,
    description: &str,
    creator_id: &str,
    creator_name: &str,
    price: u64,
    payload: serde_json::Value,
    tags: &[&str],
    official: bool,
    now: i64,
    rating_count: u64,
    rating_avg: f64,
    downloads: u64,
) -> MarketItem {
    MarketItem {
        id: id.into(),
        kind: kind.into(),
        name: name.into(),
        description: description.into(),
        creator_id: creator_id.into(),
        creator_name: creator_name.into(),
        price,
        rating_sum: (rating_avg * rating_count as f64).round() as u64,
        rating_count,
        ratings: HashMap::new(),
        downloads,
        payload,
        tags: tags.iter().map(|s| s.to_string()).collect(),
        created_at: now - 86_400 * 5,
        official,
    }
}

fn comment(id: &str, author_id: &str, author_name: &str, body: &str, at: i64) -> Comment {
    Comment { id: id.into(), author_id: author_id.into(), author_name: author_name.into(), body: body.into(), created_at: at }
}

/// The Archivists' role titles: `(key, Indonesian title)`. The key is what the
/// client renders through `titleText()` in the current language; the stored
/// title stays as the fallback for an older client. A title a player typed has
/// no key and is shown exactly as written.
pub const TITLE_SEED: [(&str, &str); 12] = [
    ("bot.title.vespera", "Penjaga Sumbu-X"),
    ("bot.title.kael", "Arsitek Tesseract"),
    ("bot.title.nyx", "Kurir Prisma"),
    ("bot.title.orin", "Kartografer Dimensi"),
    ("bot.title.sable", "Penjahit Simpul Klein"),
    ("bot.title.mirage", "Ilusionis Torus"),
    ("bot.title.quill", "Juru Tulis Commons"),
    ("bot.title.halcyon", "Penjaga Fajar"),
    ("bot.title.zephyr", "Angin Irisan"),
    ("bot.title.axiom", "Filsuf Dekeract"),
    ("bot.title.lumen", "Penenun Mosaik"),
    ("bot.title.dross", "Perampok Bazaar"),
];

/// The `bot.title.*` key for an Archivist's role title, matched on the stored
/// Indonesian string. Used by the seed and by `migrate_state` when it backfills
/// a universe.json written before the keys existed.
pub fn seed_title_key(title: &str) -> Option<&'static str> {
    TITLE_SEED.iter().find(|(_, text)| *text == title).map(|(key, _)| *key)
}

/// The five archived chat lines from the Archivists: `(key, Indonesian body)`.
/// The key is what the client renders through `chatText()` in the current
/// language; the body stays as the fallback for an older client.
pub const CHAT_SEED: [(&str, &str); 5] = [
    ("chat.seed.welcome", "Selamat pagi, semesta. Prisma bersinar terang hari ini."),
    ("chat.seed.room", "Ada yang mau balapan di room Sprint Harian? Aku sudah pemanasan."),
    ("chat.seed.skin", "Skin Bioluminescence baru saja terbit di Bazaar, cek deh!"),
    ("chat.seed.tip", "Tips hari ini: di 4D, putar lensa XW sebelum menyentuh sel R. Percaya aku."),
    ("chat.seed.event", "Event Simpul Klein tinggal dua hari lagi. Jangan lupa ambil hadiahnya."),
];

/// The `chat.seed.*` key for an archived line, matched on its Indonesian body.
/// Used when migrating a universe.json written before the keys existed, so a
/// running universe stops showing the Archivists' chat in Indonesian too.
pub fn seed_chat_key(body: &str) -> Option<&'static str> {
    CHAT_SEED.iter().find(|(_, text)| *text == body).map(|(key, _)| *key)
}

fn seed_chat(id: &str, user_id: &str, name: &str, title: &str, seed: (&str, &str), at: i64) -> ChatMessage {
    let (key, body) = seed;
    ChatMessage {
        id: id.into(),
        user_id: user_id.into(),
        name: name.into(),
        title: title.into(),
        title_key: seed_title_key(title).unwrap_or("").to_string(),
        body: body.into(),
        key: key.into(),
        vars: serde_json::Value::Null,
        at,
        simulated: true,
    }
}

// ── Weekly official event rotation ──────────────────────────────────────
// Every seeded official event ends inside ten days of the seed, so a universe
// that keeps running was left with no official event at all. Each UTC week the
// server now draws one weekly sprint from the catalogue and publishes it as an
// official event (docs/INSIGHTS.md sources #4 event formats and #6 LiveOps).

/// Catalogue puzzles the weekly sprint rotates through, one per UTC week.
pub const WEEKLY_ROTATION: [&str; 5] = ["cube-3", "hyper-24", "mosaic-4", "torus-3", "hyper-25"];

/// How many finished weekly boards stay in the state before the oldest go.
pub const WEEKLY_KEEP: i64 = 4;

/// Monday 00:00 UTC of the week `ts` falls in. 1970-01-01 was a Thursday, so a
/// shift of three days puts the week boundary on a Monday.
pub fn week_monday(ts: i64) -> i64 {
    (ts + 3 * 86_400).div_euclid(604_800) * 604_800 - 3 * 86_400
}

/// The id of the official weekly event for the week `ts` falls in.
pub fn weekly_event_id(ts: i64) -> String {
    format!("evt-weekly-{}", week_monday(ts).div_euclid(604_800))
}

/// Make sure the UTC week `at` falls in has its official weekly board. Returns
/// the event it drew, or `None` when that week already has one.
pub fn ensure_weekly_event(st: &mut UniverseState, at: i64) -> Option<Event> {
    let monday = week_monday(at);
    let week = monday.div_euclid(604_800);
    let eid = weekly_event_id(at);
    if st.events.iter().any(|e| e.id == eid) {
        return None;
    }
    let pid = WEEKLY_ROTATION[(week.rem_euclid(WEEKLY_ROTATION.len() as i64)) as usize];
    let d = find_puzzle(pid)?;
    let ev = Event {
        id: eid.clone(),
        title: format!("Sprint Mingguan: {}", d.name),
        title_en: format!("Weekly Sprint: {}", d.name_en),
        description: format!("Papan resmi minggu ini: {}. Satu papan, satu minggu, satu papan peringkat. Selesaikan bersih dan terekam untuk merebut tempat.", d.name),
        description_en: format!("This week's official board: {}. One board, one week, one leaderboard. Finish clean and watched to take a place on it.", d.name_en),
        kind: "weekly".into(),
        starts_at: monday,
        ends_at: monday + 604_800,
        accent: d.accent.clone(),
        challenges: vec![EventChallenge {
            id: format!("ch-weekly-{}", week),
            title: format!("Tantangan Mingguan: {}", d.name),
            title_en: format!("Weekly Challenge: {}", d.name_en),
            puzzle_id: pid.to_string(),
            seed: seed_from(&["weekly-event", &eid, pid]),
            par_moves: d.par_moves,
            par_time_ms: d.par_time_ms as u64,
            reward_credits: 40 + d.difficulty as u64 * 6,
            reward_xp: 60 + d.difficulty as u64 * 8,
        }],
        reward_credits: 80 + d.difficulty as u64 * 8,
        reward_xp: 120 + d.difficulty as u64 * 10,
        official: true,
        created_by: None,
        participants: st.users.values().filter(|u| u.simulated).take(3).map(|u| u.id.clone()).collect(),
    };
    st.events.push(ev.clone());
    // Keep the state bounded: weekly boards older than WEEKLY_KEEP weeks are
    // dropped, so a universe that runs for a year does not hoard 52 events.
    let cutoff = monday - WEEKLY_KEEP * 604_800;
    st.events.retain(|e| e.kind != "weekly" || e.ends_at > cutoff);
    Some(ev)
}

pub fn seed_state(now: i64) -> UniverseState {
    let mut rng = Rng::new(seed_from(&["rubhysant", "genesis", "v1"]));
    let mut st = UniverseState { created_at: now, ..Default::default() };

    // ── Archivists (simulated residents) ────────────────────────────────
    let bots: Vec<User> = vec![
        bot("u_vespera", "vespera", "Vespera", "Penjaga Sumbu-X", "Mengarsipkan setiap putaran yang pernah ada di sumbu pertama.", 18_420, 2_100, now, &mut rng),
        bot("u_kael", "kael_iv", "Kael IV", "Arsitek Tesseract", "Membangun katedral dari delapan sel kubik.", 24_800, 3_450, now, &mut rng),
        bot("u_nyx", "nyx_7", "Nyx-7", "Kurir Prisma", "Tidak pernah berhenti bergerak; tidak pernah lupa arah.", 12_300, 1_280, now, &mut rng),
        bot("u_orin", "orin_t", "Orin Tesseract", "Kartografer Dimensi", "Memetakan jalur terpendek di ruang yang belum selesai.", 31_500, 4_900, now, &mut rng),
        bot("u_sable", "sable", "Sable", "Penjahit Simpul Klein", "Menjahit permukaan satu sisi dengan benang cahaya.", 9_800, 980, now, &mut rng),
        bot("u_mirage", "mirage", "Mirage", "Ilusionis Torus", "Berputar tanpa tepi, berhenti tanpa alasan.", 15_600, 1_720, now, &mut rng),
        bot("u_quill", "quill", "Quill", "Juru Tulis Commons", "Mencatat setiap transmisi yang layak dikenang.", 7_400, 640, now, &mut rng),
        bot("u_halcyon", "halcyon", "Halcyon", "Penjaga Fajar", "Saksi pertama bangkitnya Prisma.", 21_900, 2_650, now, &mut rng),
        bot("u_zephyr", "zephyr", "Zephyr", "Angin Irisan", "Menyelesaikan kuboid dengan satu tarikan napas.", 13_250, 1_390, now, &mut rng),
        bot("u_axiom", "axiom", "Axiom", "Filsuf Dekeract", "Bertanya apakah dimensi kesepuluh merindukan kita.", 28_600, 3_900, now, &mut rng),
        bot("u_lumen", "lumen", "Lumen", "Penenun Mosaik", "Warna adalah bahasa pertamanya.", 6_200, 520, now, &mut rng),
        bot("u_dross", "dross", "Dross", "Perampok Bazaar", "Mengoleksi skin langka dan tidak pernah menyesal.", 10_100, 5_200, now, &mut rng),
    ];
    for b in &bots {
        st.usernames.insert(b.username.clone(), b.id.clone());
        st.users.insert(b.id.clone(), b.clone());
    }
    let bot_ids: Vec<String> = bots.iter().map(|b| b.id.clone()).collect();

    // ── Season ──────────────────────────────────────────────────────────
    st.season = Season {
        id: "season-1".into(),
        number: 1,
        title: "Musim I — Fajar Dimensi Kelima".into(),
        title_en: "Season I — Dawn of the Fifth Dimension".into(),
        lore: "Prisma telah berdenyut untuk pertama kalinya setelah seribu siklus. Retakan cahaya membuka sumbu kelima di atas Observatorium, dan para Arsiparis membunyikan lonceng penyambutan. Sepanjang musim ini, setiap ujian, ekspedisi, dan kemenangan akan menuntunmu menuju gerbang Penteract.".into(),
        lore_en: "The Prism has pulsed for the first time in a thousand cycles. A crack of light opens the fifth axis above the Observatory, and the Archivists sound the welcome bells. This season, every trial, expedition and victory will guide you toward the gate of the Penteract.".into(),
        starts_at: now - 86_400 * 26,
        ends_at: now + 86_400 * 64,
        tiers: vec![
            SeasonTier { tier: 1, xp_required: 250, reward_kind: "credits".into(), reward_value: "".into(), reward_label: "150 Kredit Prisma".into(), credits: 150 },
            SeasonTier { tier: 2, xp_required: 600, reward_kind: "skin".into(), reward_value: "skin-aurora".into(), reward_label: "Skin: Aurora Prism".into(), credits: 0 },
            SeasonTier { tier: 3, xp_required: 1_000, reward_kind: "credits".into(), reward_value: "".into(), reward_label: "250 Kredit Prisma".into(), credits: 250 },
            SeasonTier { tier: 4, xp_required: 1_500, reward_kind: "title".into(), reward_value: "Fajar Kelima".into(), reward_label: "Gelar: Fajar Kelima".into(), credits: 0 },
            SeasonTier { tier: 5, xp_required: 2_200, reward_kind: "skin".into(), reward_value: "skin-event-horizon".into(), reward_label: "Skin: Event Horizon".into(), credits: 0 },
            SeasonTier { tier: 6, xp_required: 3_000, reward_kind: "credits".into(), reward_value: "".into(), reward_label: "500 Kredit Prisma".into(), credits: 500 },
            SeasonTier { tier: 7, xp_required: 4_000, reward_kind: "skin".into(), reward_value: "skin-tesseract-gold".into(), reward_label: "Skin: Tesseract Gold".into(), credits: 0 },
            SeasonTier { tier: 8, xp_required: 5_200, reward_kind: "title".into(), reward_value: "Legenda Semesta".into(), reward_label: "Gelar: Legenda Semesta".into(), credits: 500 },
        ],
    };

    // ── Marketplace ─────────────────────────────────────────────────────
    let c = |hex: &[&str]| -> serde_json::Value { json!({ "colors": hex }) };
    st.market = vec![
        item("skin-aurora", "skin", "Aurora Prism", "Palet fajar kutub: sian, hijau zamrud, dan ungu yang menari di atas obsidian.", "official", "RUBHYSANT", 0, c(&["#ff8a3d", "#ff3b5c", "#ffd23f", "#f4f7ff", "#2f7bff", "#35e07a", "#22d3ee", "#ff4fd8", "#a78bfa", "#c6ff4a", "#5ef2ff", "#6dffb0", "#8b7bff", "#ff4fd8", "#ffc857", "#f472b6", "#38bdf8", "#a3e635", "#fb923c", "#e879f9"]), &["official", "prism", "default"], true, now, 412, 4.8, 9_820),
        item("skin-event-horizon", "skin", "Event Horizon", "Hitam pekat dengan cincin akresi jingga dan biru es.", "u_orin", "Orin Tesseract", 180, c(&["#ff7a18", "#ffb347", "#ffd166", "#fff4e6", "#3a86ff", "#4cc9f0", "#f72585", "#7209b7", "#b5179e", "#f8961e", "#90e0ef", "#ff9f1c", "#e0aaff", "#ffd60a", "#48cae4", "#ff006e", "#8338ec", "#3a86ff", "#fb5607", "#ffbe0b"]), &["kosmik", "gelap", "premium"], false, now, 128, 4.7, 2_140),
        item("skin-solar-forge", "skin", "Solar Forge", "Tempaan matahari: emas cair, tembaga, dan bara merah.", "u_vespera", "Vespera", 140, c(&["#ff6b35", "#f94144", "#f9c74f", "#fff3b0", "#577590", "#43aa8b", "#f3722c", "#f8961e", "#f9844a", "#90be6d", "#f9c74f", "#ffd166", "#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#ff9f1c", "#ffbf69", "#ff6b6b", "#ffe66d"]), &["hangat", "klasik"], false, now, 96, 4.5, 1_310),
        item("skin-nebula-glass", "skin", "Nebula Glass", "Kaca nebula: magenta transparan, lavender, dan biru tengah malam.", "u_mirage", "Mirage", 160, c(&["#ff4fd8", "#c77dff", "#ffc857", "#f8f7ff", "#4361ee", "#4cc9f0", "#7b2cbf", "#e0aaff", "#3a0ca3", "#b5179e", "#f72585", "#7209b7", "#4895ef", "#4cc9f0", "#f15bb5", "#9b5de5", "#00bbf9", "#00f5d4", "#fee440", "#ff9e00"]), &["nebula", "lembut"], false, now, 74, 4.6, 980),
        item("skin-void-bloom", "skin", "Void Bloom", "Bunga yang mekar di kehampaan: ungu tua, magenta, dan putih tulang.", "u_sable", "Sable", 120, c(&["#9d4edd", "#ff4fd8", "#ffd23f", "#f8f9fa", "#3c096c", "#80ffdb", "#5a189a", "#e0aaff", "#240046", "#c77dff", "#ff6d00", "#ff9e00", "#7b2cbf", "#ff4d6d", "#c9184a", "#ffb3c1", "#ff758f", "#ff8fa3", "#ffb3c1", "#ffe5ec"]), &["gelap", "misterius"], false, now, 61, 4.4, 720),
        item("skin-chrome-dawn", "skin", "Chrome Dawn", "Logam cair yang memantulkan matahari terbit pertama.", "u_halcyon", "Halcyon", 200, c(&["#e5e5e5", "#ff5d8f", "#ffd166", "#ffffff", "#118ab2", "#06d6a0", "#ff9f1c", "#ef476f", "#073b4c", "#ffd166", "#f8f9fa", "#adb5bd", "#ffc6ff", "#bdb2ff", "#a0c4ff", "#9bf6ff", "#caffbf", "#fdffb6", "#ffd6a5", "#ffadad"]), &["metalik", "terang"], false, now, 53, 4.3, 610),
        item("skin-kintsugi", "skin", "Kintsugi", "Emas yang menyatukan pecahan porselen biru.", "u_quill", "Quill", 110, c(&["#1d3557", "#e63946", "#ffd166", "#f1faee", "#457b9d", "#2a9d8f", "#e9c46a", "#f4a261", "#264653", "#e76f51", "#f1faee", "#a8dadc", "#ffb703", "#fb8500", "#8ecae6", "#219ebc", "#023047", "#ffb703", "#fdffb6", "#ffd6a5"]), &["seni", "tradisional"], false, now, 47, 4.9, 540),
        item("skin-bioluminescence", "skin", "Bioluminescence", "Cahaya makhluk laut dalam: sian, hijau neon, dan biru pekat.", "u_lumen", "Lumen", 130, c(&["#00f5d4", "#00bbf9", "#fee440", "#e0fbfc", "#0077b6", "#80ffdb", "#00f5d4", "#9b5de5", "#023e8a", "#48cae4", "#f15bb5", "#00f5d4", "#64dfdf", "#72efdd", "#56cfe1", "#4ea8de", "#5390d9", "#6930c3", "#7400b8", "#5e60ce"]), &["neon", "laut"], false, now, 39, 4.6, 430),
        item("skin-tesseract-gold", "skin", "Tesseract Gold", "Emas murni dengan aksen obsidian untuk para arsitek dimensi.", "u_kael", "Kael IV", 240, c(&["#d4af37", "#ffd700", "#f5e6a8", "#fffdf5", "#1b1b1b", "#c9a227", "#b8860b", "#ffdf6b", "#3d2c00", "#f7e07a", "#e6c229", "#fff1b8", "#8a6d1d", "#ffe066", "#ffd43b", "#fcc419", "#fab005", "#ffec99", "#ffd8a8", "#ffe8cc"]), &["mewah", "4d", "premium"], false, now, 88, 4.8, 1_120),
        item("skin-quantum-foam", "skin", "Quantum Foam", "Busa kuantum: pasangan warna komplementer yang bergetar.", "u_axiom", "Axiom", 150, c(&["#ff006e", "#3a86ff", "#ffbe0b", "#fb5607", "#8338ec", "#3a86ff", "#ff006e", "#ffbe0b", "#06d6a0", "#ef476f", "#118ab2", "#ffd166", "#f72585", "#4cc9f0", "#b5179e", "#4361ee", "#ff9e00", "#00f5d4", "#9d4edd", "#ff4d6d"]), &["sains", "kontras"], false, now, 42, 4.2, 390),
        item("skin-ember-relic", "skin", "Ember Relic", "Bara kuno yang masih menyala di reruntuhan peradaban dimensi.", "u_zephyr", "Zephyr", 100, c(&["#e85d04", "#dc2f02", "#ffba08", "#fff8e7", "#370617", "#6a040f", "#9d0208", "#d00000", "#ffba08", "#f48c06", "#e85d04", "#faa307", "#ffba08", "#ffd60a", "#ff9e00", "#ff6d00", "#ff7b00", "#ff8800", "#ff9500", "#ffa200"]), &["bara", "hangat"], false, now, 35, 4.4, 310),
        item("skin-cryo-lotus", "skin", "Cryo Lotus", "Teratai es: biru pucat, putih, dan sedikit sentuhan magenta.", "u_nyx", "Nyx-7", 125, c(&["#a2d2ff", "#bde0fe", "#ffafcc", "#f8f9fa", "#0077b6", "#00b4d8", "#cdb4db", "#ffc8dd", "#023e8a", "#90e0ef", "#ffafcc", "#bde0fe", "#caf0f8", "#ade8f4", "#48cae4", "#0096c7", "#0077b6", "#023e8a", "#03045e", "#e0fbfc"]), &["dingin", "lembut"], false, now, 31, 4.5, 280),
        // Skylines (background themes)
        item("sky-deep-field", "skyline", "Deep Field", "Latar hitam biru dengan ribuan bintang jauh dan kabut sian tipis.", "official", "RUBHYSANT", 0, json!({"gradient": ["#04060f", "#0a1226", "#101b3a"], "accent": "#5ef2ff", "stars": 160, "nebula": ["#1b3a6b", "#3b1d6e"]}), &["official", "default"], true, now, 240, 4.9, 8_400),
        item("sky-andromeda-dust", "skyline", "Andromeda Dust", "Debu galaksi magenta dan violet yang berputar perlahan.", "u_mirage", "Mirage", 90, json!({"gradient": ["#0b0416", "#1d0b33", "#2b1250"], "accent": "#ff4fd8", "stars": 130, "nebula": ["#5b1d8a", "#a21caf"]}), &["galaksi", "ungu"], false, now, 88, 4.7, 1_200),
        item("sky-solar-storm", "skyline", "Solar Storm", "Badai matahari jingga di atas cakrawala obsidian.", "u_vespera", "Vespera", 110, json!({"gradient": ["#120704", "#2a0f06", "#3d1708"], "accent": "#ffc857", "stars": 90, "nebula": ["#7c2d12", "#b45309"]}), &["hangat", "matahari"], false, now, 54, 4.5, 640),
        item("sky-emerald-rift", "skyline", "Emerald Rift", "Celah zamrud di antara dua menara bintang.", "u_lumen", "Lumen", 100, json!({"gradient": ["#02120d", "#052e22", "#083b2c"], "accent": "#6dffb0", "stars": 110, "nebula": ["#065f46", "#0f766e"]}), &["hijau", "tenang"], false, now, 46, 4.6, 510),
        // Soundscapes
        item("sound-prism-chimes", "soundscape", "Prism Chimes", "Lonceng kristal pentatonik yang beresonansi dengan setiap putaran.", "official", "RUBHYSANT", 0, json!({"wave": "sine", "base_hz": 392.0, "scale": [0, 2, 4, 7, 9, 12, 14, 16], "tempo": 96, "decay": 0.9}), &["official", "default"], true, now, 150, 4.8, 6_100),
        item("sound-void-drone", "soundscape", "Void Drone", "Dengung rendah dari ruang antar-dimensi.", "u_axiom", "Axiom", 80, json!({"wave": "triangle", "base_hz": 110.0, "scale": [0, 3, 5, 7, 10, 12], "tempo": 60, "decay": 1.6}), &["gelap", "meditasi"], false, now, 40, 4.4, 420),
        item("sound-crystal-rain", "soundscape", "Crystal Rain", "Tetesan nada tinggi yang jatuh seperti hujan di atap kaca.", "u_nyx", "Nyx-7", 95, json!({"wave": "square", "base_hz": 523.25, "scale": [0, 2, 5, 7, 9, 12, 14, 17], "tempo": 112, "decay": 0.5}), &["cerah", "fokus"], false, now, 33, 4.3, 300),
        // Packs
        item("pack-dimensional-1", "pack", "Dimensional Pack Vol. 1", "Koleksi kurasi: Tesseract 2⁴, 3⁴, Penteract 2⁵, dan Torus 3×3×3.", "official", "RUBHYSANT", 0, json!({"puzzles": ["hyper-24", "hyper-34", "hyper-25", "torus-3"], "blurb": "Empat dunia pertama di luar tiga dimensi."}), &["official", "paket", "4d", "5d"], true, now, 120, 4.9, 3_200),
        item("pack-unreachable", "pack", "Unreachable Pack", "Hepteract hingga Dekeract — untuk mereka yang tidak takut pada ketiadaan.", "u_axiom", "Axiom", 220, json!({"puzzles": ["hyper-27", "hyper-28", "hyper-29", "hyper-210"], "blurb": "Empat puncak yang tak mungkin ada di dunia nyata."}), &["paket", "7d", "10d", "premium"], false, now, 44, 4.9, 560),
        item("pack-topology", "pack", "Topology Pack", "Torus, Klein, dan Mosaik: dunia tanpa tepi dan tanpa sisi luar.", "u_sable", "Sable", 140, json!({"puzzles": ["mosaic-torus-3", "mosaic-klein-3", "torus-3", "torus-4d", "torus-5d"], "blurb": "Lima dunia dengan geometri yang mustahil."}), &["paket", "topologi"], false, now, 38, 4.7, 470),
        // Studio templates
        item("tpl-sprint", "template", "Template: Sprint 60 Detik", "Konfigurasi ekspedisi cepat untuk turnamen komunitas.", "u_halcyon", "Halcyon", 60, json!({"puzzle_id": "cube-3", "scramble_len": 20, "par_moves": 30, "par_time_ms": 60000, "notes": "Cocok untuk pemanasan turnamen."}), &["template", "turnamen"], false, now, 26, 4.5, 240),
        item("tpl-tesseract-pilgrimage", "template", "Template: Ziarah Tesseract", "Ekspedisi 4D dengan par 40 langkah dan skin Aurora.", "u_kael", "Kael IV", 85, json!({"puzzle_id": "hyper-34", "scramble_len": 30, "par_moves": 40, "par_time_ms": 300000, "notes": "Untuk ekspedisi komunitas bertema 4D."}), &["template", "4d"], false, now, 19, 4.8, 180),
    ];

    // ── Crews ───────────────────────────────────────────────────────────
    st.crews = vec![
        Crew { id: "crew_tesseract".into(), name: "Orde Tesseract".into(), motto: "Delapan sel, satu tujuan.".into(), leader_id: "u_kael".into(), leader_name: "Kael IV".into(), members: vec!["u_kael".into(), "u_orin".into(), "u_halcyon".into(), "u_axiom".into()], created_at: now - 86_400 * 30 },
        Crew { id: "crew_klein".into(), name: "Klan Klein".into(), motto: "Satu sisi, tanpa akhir.".into(), leader_id: "u_sable".into(), leader_name: "Sable".into(), members: vec!["u_sable".into(), "u_mirage".into(), "u_quill".into()], created_at: now - 86_400 * 25 },
        Crew { id: "crew_torus".into(), name: "Navigator Torus".into(), motto: "Berputar sampai batas hilang.".into(), leader_id: "u_mirage".into(), leader_name: "Mirage".into(), members: vec!["u_mirage".into(), "u_nyx".into(), "u_zephyr".into()], created_at: now - 86_400 * 22 },
        Crew { id: "crew_mosaic".into(), name: "Sindikat Mosaik".into(), motto: "Warna lebih dulu, bentuk kemudian.".into(), leader_id: "u_lumen".into(), leader_name: "Lumen".into(), members: vec!["u_lumen".into(), "u_quill".into(), "u_dross".into()], created_at: now - 86_400 * 18 },
        Crew { id: "crew_dekeract".into(), name: "Legiun Dekeract".into(), motto: "Kesepuluh adalah awal.".into(), leader_id: "u_axiom".into(), leader_name: "Axiom".into(), members: vec!["u_axiom".into(), "u_vespera".into(), "u_orin".into()], created_at: now - 86_400 * 12 },
    ];

    // ── Events ──────────────────────────────────────────────────────────
    let defs = catalog();
    let find = |id: &str| defs.iter().find(|d| d.id == id).cloned();
    let ch = |id: &str, title: &str, title_en: &str, puzzle_id: &str, seed_tag: &str, rc: u64, rx: u64| -> EventChallenge {
        let d = find(puzzle_id).expect("event puzzle");
        EventChallenge {
            id: id.into(),
            title: title.into(),
            title_en: title_en.into(),
            puzzle_id: puzzle_id.into(),
            seed: seed_from(&["event", seed_tag, puzzle_id]),
            par_moves: d.par_moves,
            par_time_ms: d.par_time_ms as u64,
            reward_credits: rc,
            reward_xp: rx,
        }
    };
    st.events = vec![
        Event {
            id: "evt-equinox".into(),
            title: "Equinox Sprint".into(),
            title_en: "Equinox Sprint".into(),
            description: "Tiga gerbang, satu equinox. Selesaikan Kubus 3×3, Tesseract 2⁴, dan Mosaik 4×4 sebelum matahari sejajar kembali.".into(),
            description_en: "Three gates, one equinox. Clear the 3×3 Cube, Tesseract 2⁴ and Mosaic 4×4 before the sun aligns again.".into(),
            kind: "sprint".into(),
            starts_at: now - 86_400 * 2,
            ends_at: now + 86_400 * 5,
            accent: "#5ef2ff".into(),
            challenges: vec![
                ch("eq-1", "Gerbang Pertama: Kubus 3×3", "First Gate: 3×3 Cube", "cube-3", "equinox", 60, 80),
                ch("eq-2", "Gerbang Kedua: Tesseract 2⁴", "Second Gate: Tesseract 2⁴", "hyper-24", "equinox", 90, 120),
                ch("eq-3", "Gerbang Ketiga: Mosaik 4×4", "Third Gate: Mosaic 4×4", "mosaic-4", "equinox", 70, 90),
            ],
            reward_credits: 200,
            reward_xp: 300,
            official: true,
            created_by: None,
            participants: vec!["u_vespera".into(), "u_kael".into(), "u_nyx".into(), "u_orin".into(), "u_halcyon".into()],
        },
        Event {
            id: "evt-klein".into(),
            title: "Simpul Klein".into(),
            title_en: "Klein Knot".into(),
            description: "Masuki permukaan satu sisi. Tiga ujian Klein menanti dengan hadiah bagi mereka yang berani membalik orientasi.".into(),
            description_en: "Enter the one-sided surface. Three Klein trials await with rewards for those brave enough to reverse orientation.".into(),
            kind: "topology".into(),
            starts_at: now - 86_400,
            ends_at: now + 86_400 * 2,
            accent: "#8b7bff".into(),
            challenges: vec![
                ch("kl-1", "Klein 3×3", "Klein 3×3", "mosaic-klein-3", "klein", 50, 70),
                ch("kl-2", "Klein 4×4", "Klein 4×4", "mosaic-klein-4", "klein", 80, 110),
                ch("kl-3", "Torus 3×3×3", "Torus 3×3×3", "torus-3", "klein", 100, 140),
            ],
            reward_credits: 180,
            reward_xp: 260,
            official: true,
            created_by: None,
            participants: vec!["u_sable".to_string(), "u_mirage".to_string(), "u_quill".to_string()],
        },
        Event {
            id: "evt-penteract".into(),
            title: "Ziarah Penteract".into(),
            title_en: "Penteract Pilgrimage".into(),
            description: "Bersiaplah: gerbang kelima akan terbuka tiga hari lagi. Tiga ujian lima dimensi menanti di baliknya.".into(),
            description_en: "Prepare: the fifth gate opens in three days. Three five-dimensional trials await beyond.".into(),
            kind: "pilgrimage".into(),
            starts_at: now + 86_400 * 3,
            ends_at: now + 86_400 * 10,
            accent: "#6dffb0".into(),
            challenges: vec![
                ch("pe-1", "Penteract 2⁵", "Penteract 2⁵", "hyper-25", "penteract", 120, 160),
                ch("pe-2", "Torus 4D 2⁴", "Torus 4D 2⁴", "torus-4d", "penteract", 110, 150),
                ch("pe-3", "Penteract 3⁵", "Penteract 3⁵", "hyper-35", "penteract", 180, 240),
            ],
            reward_credits: 300,
            reward_xp: 450,
            official: true,
            created_by: None,
            participants: vec!["u_axiom".into(), "u_orin".into()],
        },
    ];

    // ── Expeditions ─────────────────────────────────────────────────────
    let exp = |id: &str, title: &str, description: &str, author: &str, puzzle_id: &str, tag: &str, plays: u64, completions: u64| -> Expedition {
        let d = find(puzzle_id).expect("expedition puzzle");
        Expedition {
            id: id.into(),
            title: title.into(),
            description: description.into(),
            author_id: author.into(),
            author_name: st.users.get(author).map(|u| u.display_name.clone()).unwrap_or_else(|| "Arsiparis".into()),
            puzzle_id: puzzle_id.into(),
            seed: seed_from(&["expedition", tag, puzzle_id]),
            scramble_len: d.scramble_len,
            par_moves: d.par_moves,
            par_time_ms: d.par_time_ms as u64,
            skin: None,
            created_at: now - 86_400 * 4,
            plays,
            completions,
        }
    };
    st.expeditions = vec![
        exp("exp-twins", "Menara Kembar", "Dua lapisan, dua menara, satu sumbu yang menari. Ekspedisi pemanasan untuk para penjelajah kuboid.", "u_zephyr", "cuboid-223", "twins", 412, 188),
        exp("exp-tess-echo", "Gema Tesseract", "Dengarkan gema delapan sel saat mereka berputar dalam proyeksi bintang.", "u_kael", "hyper-24", "echo", 356, 141),
        exp("exp-klein-labyrinth", "Labirin Klein", "Tidak ada jalan keluar karena tidak ada sisi luar. Temukan pusatnya.", "u_sable", "mosaic-klein-3", "labyrinth", 289, 97),
        exp("exp-torus-heart", "Jantung Torus", "Sebuah kubus tanpa wajah luar, berdenyut di ruang periodik.", "u_mirage", "torus-3", "heart", 203, 64),
        exp("exp-light-cathedral", "Katedral Cahaya", "Tujuh dimensi, 128 sel, dan satu doa yang bergema di setiap proyeksi.", "u_axiom", "hyper-27", "cathedral", 97, 21),
        exp("exp-iris-symphony", "Simfoni Iris", "Empat lapisan, enam wajah, dan ritme yang harus kau temukan di antara irisan.", "u_orin", "cube-4", "symphony", 318, 122),
    ];

    // ── Community posts ─────────────────────────────────────────────────
    let mk_post = |id: &str, channel: &str, author: &str, title: &str, body: &str, tags: &[&str], likes: &[&str], ago: i64, comments: Vec<Comment>| -> Post {
        let u = st.users.get(author).cloned().unwrap_or_default();
        Post {
            id: id.into(),
            channel: channel.into(),
            author_id: author.into(),
            author_name: u.display_name.clone(),
            author_title: u.title.clone(),
            title: title.into(),
            body: body.into(),
            tags: tags.iter().map(|s| s.to_string()).collect(),
            likes: likes.iter().map(|s| s.to_string()).collect(),
            created_at: now - ago,
            comments,
        }
    };
    st.posts = vec![
        mk_post("post_1", "pengumuman", "u_halcyon", "Selamat datang di Musim I — Fajar Dimensi Kelima", "Para penjelajah, Prisma telah bangun. Mulai hari ini, Ladder dibuka hingga Akta V, Bazaar menampilkan 24 karya kurasi, dan tiga event perdana menanti di Arena.\n\nMulailah dari Mosaik 3×3 bila kau baru tiba, atau langsung menuju Tesseract 2⁴ bila tiga dimensi terasa terlalu sempit. Ingat: semua puzzle dapat dimainkan bebas di Observatorium — Ladder hanyalah jalan yang memberi hadiah.\n\nSampai jumpa di sisi lain cahaya.", &["musim-1", "pengumuman", "fajar"], &["u_vespera", "u_kael", "u_nyx", "u_orin", "u_sable", "u_mirage", "u_quill", "u_lumen"], 86_400 * 2 + 3_600, vec![
            comment("c_1", "u_nyx", "Nyx-7", "Akhirnya! Aku sudah menunggu gerbang kelima sejak siklus terakhir.", now - 86_400 * 2),
            comment("c_2", "u_lumen", "Lumen", "Mosaik Torus 3×3 itu candu. Aku sudah menyelesaikannya tujuh kali.", now - 86_400 + 1_200),
        ]),
        mk_post("post_2", "strategi", "u_orin", "Cara membaca Tesseract 2⁴ tanpa kehilangan akal", "Kuncinya bukan menghafal 64 stiker, melainkan melihat delapan sel sebagai delapan 'wajah' dari kubus yang lebih besar. Setiap gerakan adalah rotasi satu sel dalam salah satu dari tiga bidang: YZ, YW, atau ZW.\n\nTips dari saya:\n1. Mulai dari satu sel (mis. R) dan selesaikan 8 stikernya.\n2. Gunakan gerakan pada sumbu W untuk 'mengangkat' potongan tanpa mengganggu sel yang sudah selesai.\n3. Jangan takut memutar lensa 4D — itu hanya mengubah sudut pandang, bukan status puzzle.\n\nPar 24 langkah untuk 2⁴ sangat mungkin dicapai dengan latihan.", &["4d", "tesseract", "strategi"], &["u_kael", "u_vespera", "u_halcyon", "u_axiom", "u_zephyr"], 86_400 + 7_200, vec![
            comment("c_3", "u_kael", "Kael IV", "Setuju. Aku menambahkan: biasakan memutar bidang XW dulu sebelum menyentuh sel, supaya orientasi spasialmu tidak terbalik.", now - 86_400 + 3_000),
            comment("c_4", "u_quill", "Quill", "Ini harusnya jadi entri Codex resmi.", now - 43_200),
        ]),
        mk_post("post_3", "karya", "u_lumen", "Skin 'Bioluminescence' akhirnya terbit di Bazaar", "Setelah tiga hari mencampur warna di Skin Atelier, skin laut-dalam kesayanganku sudah bisa diambil di Bazaar. Paletnya diambil dari ubur-ubur yang pernah kulihat dalam mimpi di dimensi keempat.\n\nCoba pakai di Mosaik Torus — warnanya berputar mengikuti permukaan torus dan terlihat seperti makhluk hidup.", &["bazaar", "skin", "karya"], &["u_sable", "u_mirage", "u_dross", "u_nyx"], 64_800, vec![
            comment("c_5", "u_dross", "Dross", "Sudah kuambil. 130 kredit yang sangat layak.", now - 50_000),
        ]),
        mk_post("post_4", "tanya", "u_zephyr", "Kuboid 3×4×4: kenapa hanya sumbu X yang bisa berputar?", "Aku baru sadar di Kuboid 3×4×4 hanya ada gerakan R/L (dan irisan sepanjang X). Apakah ada cara memutar sumbu lain, atau memang itu batas geometrinya?\n\nMohon pencerahan para senior.", &["kuboid", "tanya", "3d"], &["u_orin", "u_kael", "u_vespera"], 54_000, vec![
            comment("c_6", "u_orin", "Orin Tesseract", "Betul, itu batas geometri. Rotasi 90° hanya sah bila dua sumbu bidangnya sama panjang. Pada 3×4×4, bidang YZ berukuran 4×4 (sah), sedangkan XY dan XZ berukuran 3×4 (tidak sah). Jadi hanya lapisan sepanjang X yang bisa diputar.", now - 50_000),
            comment("c_7", "u_vespera", "Vespera", "Karena itu kuboid ini terasa seperti teka-teki satu sumbu — sederhana di permukaan, rumit di dalam.", now - 46_000),
        ]),
        mk_post("post_5", "lore", "u_axiom", "Surat dari Dekeract", "Kepada para penjelajah yang masih percaya bahwa dimensi berhenti di empat,\n\nAku telah berdiri di depan Dekeract 2¹⁰. Ia tidak megah seperti Tesseract; ia tidak terasa seperti teka-teki. Ia terasa seperti pertanyaan. Sepuluh sumbu, 1.024 sel, dan setiap kali aku memutar satu lapisan, aku merasa ada sesuatu di seberang yang ikut berputar.\n\nMungkin itulah gunanya semesta ini: bukan untuk diselesaikan, tetapi untuk dijelajahi.", &["lore", "10d", "dekeract"], &["u_vespera", "u_kael", "u_orin", "u_halcyon", "u_sable", "u_quill", "u_mirage", "u_nyx", "u_lumen"], 172_800, vec![
            comment("c_8", "u_halcyon", "Halcyon", "Ini transmisi terbaik yang pernah masuk ke Commons.", now - 160_000),
            comment("c_9", "u_quill", "Quill", "Kucatat. Untuk arsip generasi berikutnya.", now - 150_000),
        ]),
        mk_post("post_6", "temuan", "u_vespera", "Orde gerakan 'R U R' U'' di 3×3 adalah 6 — dan itu indah", "Untuk para pendatang baru: coba ulangi R U R' U' enam kali dan kubus kembali seperti semula. Tidak lima, tidak tujuh — tepat enam. Itulah 'orde' sebuah elemen grup.\n\nDi panel telemetri Observatorium, kalian bisa melihat orde, paritas, dan dekomposisi siklus dari setiap keadaan secara langsung. Gunakan itu untuk memahami mengapa sebuah algoritma bekerja.", &["matematika", "grup", "3d"], &["u_orin", "u_axiom", "u_lumen", "u_quill"], 129_600, vec![
            comment("c_10", "u_lumen", "Lumen", "Aku suka bagaimana angka 6 itu muncul dari sesuatu yang tampak acak.", now - 120_000),
        ]),
        mk_post("post_7", "pengumuman", "u_nyx", "Room 'Sprint Harian' selalu terbuka di Arena", "Setiap hari, sebuah room publik dengan dua Arsiparis siap menantangmu di Arena. Masuk, tekan siap, dan mulai balapan. Waktu tercepat akan tercatat di papan peringkat room.\n\nJangan khawatir kalah — Arsiparis tidak sombong.", &["arena", "room", "multiplayer"], &["u_zephyr", "u_dross", "u_mirage"], 43_200, vec![]),
        mk_post("post_8", "strategi", "u_sable", "Klein bukan torus: memahami pembungkusan yang membalik", "Di Mosaik Klein, saat sebuah blok melewati tepi bawah, koordinat x-nya dicerminkan: (x, y+N) ~ (N-1-x, y). Itulah sebabnya blok di sudut terasa 'aneh' — ia muncul kembali dalam orientasi cermin.\n\nLatihlah blok sudut lebih dulu, lalu blok tepi, baru blok tengah. Jangan pernah berasumsi bahwa blok yang kembali adalah blok yang sama.", &["klein", "topologi", "strategi"], &["u_mirage", "u_axiom", "u_orin"], 36_000, vec![
            comment("c_11", "u_mirage", "Mirage", "Kalimat terakhir itu berlaku juga untuk beberapa mantan temanku.", now - 30_000),
        ]),
        mk_post("post_9", "karya", "u_kael", "Ekspedisi 'Gema Tesseract' — 141 penyelesaian!", "Terima kasih untuk semua yang mencoba ekspedisiku. 141 dari 356 penjelajah berhasil menaklukkan Tesseract 2⁴ dengan par 24 langkah.\n\nAku sedang menyiapkan ekspedisi lanjutan: 'Katedral Cahaya' di 2⁷. Bersiaplah.", &["ekspedisi", "studio", "4d"], &["u_axiom", "u_orin", "u_halcyon", "u_nyx"], 28_800, vec![]),
        mk_post("post_10", "tanya", "u_dross", "Apakah ada yang sudah menuntaskan Akta V?", "Penasaran saja: siapa yang paling jauh di Ladder? Aku baru sampai Octeract 2⁸ dan rasanya seperti menatap bintang dari dasar sumur.", &["ladder", "tanya", "unreachable"], &["u_axiom", "u_vespera"], 21_600, vec![
            comment("c_12", "u_axiom", "Axiom", "Aku sedang di Enneract 2⁹. Dekeract menungguku di ujung — atau mungkin aku yang menunggunya.", now - 18_000),
        ]),
        mk_post("post_11", "lore", "u_quill", "Tentang Arsiparis", "Kami bukan penjaga gerbang. Kami hanya yang lebih dulu sampai, lalu memutuskan untuk tinggal dan menyalakan lampu.\n\nSetiap kali kalian masuk ke Observatorium, kalian menyalakan lampu baru di koridor yang jauh. Terima kasih sudah datang.", &["lore", "arsiparis"], &["u_halcyon", "u_lumen", "u_nyx", "u_sable", "u_mirage"], 14_400, vec![]),
        mk_post("post_12", "temuan", "u_mirage", "Torus 3×3×3: 162 stiker, nol wajah luar", "Kubus 3×3×3 biasa punya 54 stiker di enam wajah luar. Torus 3×3×3 punya 162 stiker karena setiap kubus kecil menyumbang enam sisinya — tidak ada yang 'di dalam'.\n\nSaat pertama kali memutarnya, aku merasa seperti sedang mengutak-atik jantung sebuah mesin yang tidak punya casing.", &["torus", "topologi", "temuan"], &["u_sable", "u_orin", "u_axiom"], 10_800, vec![]),
    ];

    // ── Chat ────────────────────────────────────────────────────────────
    // Every archived line carries a `chat.seed.*` key so the Archivists' chat
    // follows the language toggle; the Indonesian sentence stays as the
    // fallback for an older client.
    st.chat = vec![
        seed_chat("chat_1", "u_halcyon", "Halcyon", "Penjaga Fajar", CHAT_SEED[0], now - 3_600),
        seed_chat("chat_2", "u_nyx", "Nyx-7", "Kurir Prisma", CHAT_SEED[1], now - 2_400),
        seed_chat("chat_3", "u_lumen", "Lumen", "Penenun Mosaik", CHAT_SEED[2], now - 1_500),
        seed_chat("chat_4", "u_orin", "Orin Tesseract", "Kartografer Dimensi", CHAT_SEED[3], now - 900),
        seed_chat("chat_5", "u_sable", "Sable", "Penjahit Simpul Klein", CHAT_SEED[4], now - 420),
    ];

    // ── Runs (leaderboards) ─────────────────────────────────────────────
    let mut runs: Vec<Run> = Vec::new();
    let mut run_id = 0u64;
    let push_run = |runs: &mut Vec<Run>, run_id: &mut u64, user_id: &str, puzzle_id: &str, mode: &str, ref_id: Option<&str>, challenge_id: Option<&str>, time_ms: u64, moves: u32, scramble: Vec<String>, solution: Vec<String>, created_at: i64, stars: u8| {
        *run_id += 1;
        let name = st.users.get(user_id).map(|u| u.display_name.clone()).unwrap_or_default();
        runs.push(Run {
            id: format!("run_seed_{:05}", run_id),
            user_id: user_id.into(),
            user_name: name,
            puzzle_id: puzzle_id.into(),
            mode: mode.into(),
            ref_id: ref_id.map(|s| s.to_string()),
            challenge_id: challenge_id.map(|s| s.to_string()),
            time_ms,
            moves,
            assisted: false,
            recorded: true,
            paced: true,
            simulated: true,
            scramble,
            solution,
            created_at,
            stars,
        });
    };
    // Free-play runs for every puzzle.
    for d in &defs {
        let p = rubhysant_core::Puzzle::new(d.kind.clone()).expect("puzzle");
        let solvable = d.solver;
        let count = if solvable { 3 } else { 4 };
        for k in 0..count {
            let bi = (rng.below(bot_ids.len() as u64) as usize + k * 3) % bot_ids.len();
            let uid = &bot_ids[bi];
            let seed = seed_from(&["seed-run", &d.id, &k.to_string()]);
            let scramble = scramble_tokens(&p, d.scramble_len as usize, seed);
            let solution = if solvable {
                let mut state = p.solved_state();
                for t in &scramble {
                    if let Ok(mvs) = rubhysant_core::parse_token(&p, t) {
                        for mv in mvs {
                            let _ = p.apply_move(&mut state, &mv);
                        }
                    }
                }
                solve_tokens(&p, &state).unwrap_or_default()
            } else {
                Vec::new()
            };
            let tf = 0.72 + rng.unit() * 0.9;
            let mf = 0.85 + rng.unit() * 0.7;
            let time_ms = ((d.par_time_ms as f64 * tf) as u64).max(1_500);
            let moves = ((d.par_moves as f64 * mf) as u32).max(4);
            let created_at = now - rng.below(86_400 * 6) as i64 - 600;
            push_run(&mut runs, &mut run_id, uid, &d.id, "free", None, None, time_ms, moves, scramble, solution, created_at, 0);
        }
    }
    // Daily runs for today.
    let today = crate::today_utc(now);
    let daily_def = crate::daily_puzzle(&today);
    {
        let p = rubhysant_core::Puzzle::new(daily_def.kind.clone()).expect("puzzle");
        let seed = seed_from(&["daily", &today]);
        let scramble = scramble_tokens(&p, daily_def.scramble_len as usize, seed);
        let solution = if daily_def.solver {
            let mut state = p.solved_state();
            for t in &scramble {
                if let Ok(mvs) = rubhysant_core::parse_token(&p, t) {
                    for mv in mvs {
                        let _ = p.apply_move(&mut state, &mv);
                    }
                }
            }
            solve_tokens(&p, &state).unwrap_or_default()
        } else {
            Vec::new()
        };
        for k in 0..4 {
            let bi = (k * 2 + 1) % bot_ids.len();
            let time_ms = ((daily_def.par_time_ms as f64 * (0.8 + rng.unit() * 0.6)) as u64).max(2_000);
            let moves = ((daily_def.par_moves as f64 * (0.9 + rng.unit() * 0.5)) as u32).max(4);
            push_run(&mut runs, &mut run_id, &bot_ids[bi], &daily_def.id, "daily", Some(&today), None, time_ms, moves, scramble.clone(), solution.clone(), now - rng.below(7_200) as i64 - 60, 0);
        }
    }
    // Event runs for active events.
    for ev in &st.events {
        if ev.starts_at <= now && ev.ends_at > now {
            for ch in &ev.challenges {
                let Some(d) = defs.iter().find(|d| d.id == ch.puzzle_id) else { continue };
                let p = rubhysant_core::Puzzle::new(d.kind.clone()).expect("puzzle");
                let scramble = scramble_tokens(&p, d.scramble_len as usize, ch.seed);
                let solution = if d.solver {
                    let mut state = p.solved_state();
                    for t in &scramble {
                        if let Ok(mvs) = rubhysant_core::parse_token(&p, t) {
                            for mv in mvs {
                                let _ = p.apply_move(&mut state, &mv);
                            }
                        }
                    }
                    solve_tokens(&p, &state).unwrap_or_default()
                } else {
                    Vec::new()
                };
                for k in 0..2 {
                    let bi = (k * 5 + 2) % bot_ids.len();
                    let time_ms = ((ch.par_time_ms as f64 * (0.85 + rng.unit() * 0.5)) as u64).max(2_000);
                    let moves = ((ch.par_moves as f64 * (0.9 + rng.unit() * 0.4)) as u32).max(4);
                    push_run(&mut runs, &mut run_id, &bot_ids[bi], &d.id, "event", Some(&ev.id), Some(&ch.id), time_ms, moves, scramble.clone(), solution.clone(), now - rng.below(43_200) as i64 - 300, 0);
                }
            }
        }
    }
    // Trial runs for the first three acts.
    for t in trials() {
        if t.act <= 3 {
            let Some(d) = defs.iter().find(|d| d.id == t.puzzle_id) else { continue };
            let p = rubhysant_core::Puzzle::new(d.kind.clone()).expect("puzzle");
            let scramble = scramble_tokens(&p, d.scramble_len as usize, t.seed);
            let solution = if d.solver {
                let mut state = p.solved_state();
                for tok in &scramble {
                    if let Ok(mvs) = rubhysant_core::parse_token(&p, tok) {
                        for mv in mvs {
                            let _ = p.apply_move(&mut state, &mv);
                        }
                    }
                }
                solve_tokens(&p, &state).unwrap_or_default()
            } else {
                Vec::new()
            };
            for k in 0..2 {
                let bi = (k * 4 + 3) % bot_ids.len();
                let time_ms = ((t.par_time_ms as f64 * (0.85 + rng.unit() * 0.5)) as u64).max(2_000);
                let moves = ((t.par_moves as f64 * (0.9 + rng.unit() * 0.4)) as u32).max(4);
                let stars = if moves <= t.par_moves && time_ms <= t.par_time_ms as u64 { 3 } else if moves <= t.par_moves * 3 / 2 || time_ms <= t.par_time_ms as u64 * 3 / 2 { 2 } else { 1 };
                push_run(&mut runs, &mut run_id, &bot_ids[bi], &d.id, "trial", Some(&t.id), None, time_ms, moves, scramble.clone(), solution.clone(), now - rng.below(86_400 * 3) as i64 - 600, stars);
            }
        }
    }
    st.runs = runs;

    // Bot stats & progress derived from runs.
    for r in &st.runs {
        if let Some(u) = st.users.get_mut(&r.user_id) {
            u.stats.solves += 1;
            u.stats.total_moves += r.moves as u64;
            u.stats.total_time_ms += r.time_ms;
            let e = u.stats.best.entry(r.puzzle_id.clone()).or_insert(u64::MAX);
            if r.time_ms < *e {
                *e = r.time_ms;
            }
            if r.mode == "trial" {
                if let Some(tid) = &r.ref_id {
                    let e = u.progress.entry(tid.clone()).or_insert(TrialProgress { stars: 0, best_time_ms: u64::MAX, best_moves: u32::MAX, cleared_at: r.created_at });
                    if r.stars > e.stars {
                        e.stars = r.stars;
                    }
                    if r.time_ms < e.best_time_ms {
                        e.best_time_ms = r.time_ms;
                    }
                    if r.moves < e.best_moves {
                        e.best_moves = r.moves;
                    }
                }
            }
        }
    }
    for b in &bot_ids {
        if let Some(u) = st.users.get_mut(b) {
            // Give bots a few achievements for flavor.
            u.achievements = vec!["first-light".into(), "cube-cartographer".into()];
            if u.xp > 15_000 {
                u.achievements.push("fourth-dimension".into());
            }
            if u.xp > 25_000 {
                u.achievements.push("unreachable".into());
            }
        }
    }

    // ── Rooms ───────────────────────────────────────────────────────────
    let mut room = Room {
        id: "room_daily".into(),
        code: "SPRT".into(),
        name: "Sprint Harian".into(),
        host_id: "u_nyx".into(),
        host_name: "Nyx-7".into(),
        puzzle_id: "cube-3".into(),
        seed: seed_from(&["room", "daily", &today]),
        status: "waiting".into(),
        members: vec![
            RoomMember { user_id: "u_nyx".into(), name: "Nyx-7".into(), ready: true, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: true, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false },
            RoomMember { user_id: "u_zephyr".into(), name: "Zephyr".into(), ready: true, progress: 0, finished: false, time_ms: 0, moves: 0, simulated: true, target_ms: 0, assisted: false, paced: true, witnessed: true, left: false },
        ],
        created_at: now - 1_800,
        started_at: 0,
        started_at_ms: 0,
        simulated: true,
        chat: Vec::new(),
        scramble: Vec::new(),
        round: 0,
        round_solver: vec![],
        round_wins: vec![],
    };
    room.members.shrink_to_fit();
    st.rooms.insert(room.id.clone(), room);

    st
}
