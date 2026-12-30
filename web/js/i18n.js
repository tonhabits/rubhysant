// Lightweight bilingual layer (Bahasa Indonesia / English).

const DICT = {
  id: {
    'nav.observatory': 'Observatorium', 'nav.play': 'Ruang Main', 'nav.ladder': 'Tangga Dimensi', 'nav.arena': 'Arena',
    'nav.bazaar': 'Bazaar', 'nav.commons': 'Commons', 'nav.studio': 'Studio', 'nav.codex': 'Codex', 'nav.profile': 'Profil', 'nav.feedback': 'Masukan', 'nav.manager': 'Manager',
    'tb.observatory': 'OBSERVATORIUM', 'tb.play': 'RUANG MAIN', 'tb.ladder': 'TANGGA DIMENSI', 'tb.arena': 'ARENA',
    'tb.bazaar': 'BAZAAR', 'tb.commons': 'COMMONS', 'tb.studio': 'STUDIO', 'tb.codex': 'CODEX', 'tb.profile': 'PROFIL', 'tb.feedback': 'MASUKAN', 'tb.manager': 'MANAGER RILIS',
    'h.observatory': 'Semesta', 'h.play': 'Ruang Main', 'h.ladder': 'Tangga Dimensi', 'h.arena': 'Arena', 'h.bazaar': 'Bazaar',
    'h.commons': 'Commons', 'h.studio': 'Studio', 'h.codex': 'Codex', 'h.profile': 'Profil Penjelajah', 'h.feedback': 'Papan Masukan', 'h.manager': 'Manajer Rilis',
    'play.shortcuts': 'Pintasan', 'play.settings': 'Pengaturan', 'play.report': 'Laporkan Bug / Masukan',
    'room.chat': 'Obrolan Room', 'room.waiting': 'Menunggu pemain siap…', 'room.racing': 'Balapan berlangsung!', 'room.finished': 'Balapan selesai', 'room.start': 'Mulai', 'room.ready': 'Siap', 'room.rematch': 'Rematch',
    'arena.code': 'Kode room', 'arena.joinCode': 'Gabung via Kode', 'arena.rematch': 'Rematch', 'arena.watchLive': 'Tonton Langsung',
    'toast.feedbackSent': 'Masukan terkirim ke inbox pemilik',
    'auth.login': 'Masuk', 'auth.register': 'Daftar', 'auth.guest': 'Tamu', 'auth.submit.login': 'Masuk ke Semesta', 'auth.submit.register': 'Buat Akun Penjelajah', 'auth.submit.guest': 'Masuk sebagai Tamu',
    'common.online': 'online', 'common.credits': 'Kredit Prisma', 'common.xp': 'XP', 'common.level': 'Level', 'common.rank': 'Peringkat',
    'common.play': 'Mainkan', 'common.open': 'Buka', 'common.close': 'Tutup', 'common.cancel': 'Batal', 'common.save': 'Simpan', 'common.send': 'Kirim',
    'common.loading': 'Memuat semesta…', 'common.empty': 'Belum ada apa-apa di sini.', 'common.all': 'Semua', 'common.search': 'Cari…',
    'common.free': 'Gratis', 'common.owned': 'Dimiliki', 'common.equip': 'Pasang', 'common.equipped': 'Terpasang', 'common.acquire': 'Ambil', 'common.publish': 'Terbitkan',
    'common.locked': 'Terkunci', 'common.cleared': 'Tuntas', 'common.stars': 'bintang', 'common.moves': 'langkah', 'common.time': 'waktu',
    'obs.welcome': 'Selamat datang kembali', 'obs.kicker': 'SEMESTA AKTIF · PRISMA BERDENYUT', 'obs.title': 'Semesta rubik yang hidup, di ambang dimensi kelima.',
    'obs.lead': 'Pilih dunia dari 34 simulasi twisty — dari Mosaik 2D hingga Dekeract 10D — atau naikkan taruhan di Arena, Bazaar, dan Studio.',
    'obs.cta.play': 'Masuk Ruang Main', 'obs.cta.ladder': 'Lanjutkan Ladder', 'obs.daily': 'Tantangan Harian', 'obs.daily.cta': 'Mainkan Harian',
    'obs.activity': 'Aktivitas Semesta', 'obs.online': 'Sedang Online', 'obs.quick': 'Lompat Cepat', 'obs.season': 'Musim Berjalan',
    'obs.rules': 'Aturan & Keadilan', 'obs.rules.live': 'dibaca dari server',
    'obs.rules.pace': 'Rekor butuh langkah yang direkam server dengan jeda rata-rata minimal {ms} ms per langkah.',
    'obs.rules.record': 'Sebuah run masuk rekor hanya jika bersih (tanpa solver), papan dari server, sepanjang katalog, dan langkahnya terekam.',
    'obs.rules.free': 'Hadiah papan bebas dibayar sekali per puzzle per hari (UTC); pengulangan jadi latihan tanpa kredit.',
    'obs.rules.consolation': 'Latihan dibayar paling banyak {n} kali per hari (UTC), lalu 0 XP.',
    'obs.rules.room': '{n} balapan room per hari (UTC) membayar hadiah penuh; selebihnya latihan.',
    'obs.rules.reset': 'Tantangan harian dan semua jatah hadiah berganti pukul {h}:00 UTC.',
    'obs.rules.note': 'Angka di kartu ini datang dari GET /api/rules, jadi selalu sama dengan yang ditegakkan server.',
    'obs.stat.puzzles': 'Dunia Simulasi', 'obs.stat.dims': 'Dimensi', 'obs.stat.solves': 'Penaklukan', 'obs.stat.explorers': 'Penjelajah', 'obs.stat.assets': 'Karya Bazaar', 'obs.stat.online': 'Online',
    'play.puzzles': 'Pilih Dunia', 'play.moves': 'Palet Gerakan', 'play.lens': 'Lensa Dimensi', 'play.telemetry': 'Telemetri Grup', 'play.readBoard': 'Baca papan', 'play.history': 'Riwayat',
    'play.say.summary': '{name}: {moves} langkah, {place} dari {stickers} stiker di tempat, {cycles} siklus, orde {order}, paritas {parity}{done}.',
    'play.say.solved': 'Terpecahkan! {time}, {moves} langkah.', 'play.say.undo': 'Dibatalkan. ', 'play.say.redo': 'Diulang. ', 'play.say.reset': 'Papan diulang. ',
    'play.say.even': 'genap', 'play.say.odd': 'ganjil', 'play.say.done': ', sudah terpecahkan',
    'play.coach': 'Belajar', 'play.coachTitle': 'Mode Belajar', 'play.coachIntro': 'Ikuti solusi langkah demi langkah. Run ini ditandai dibantu solver dan tidak masuk rekor.', 'play.coachStep': 'Langkah {i} dari {n}', 'play.coachNextMove': 'Berikutnya: {move}', 'play.coachApply': 'Terapkan langkah berikutnya', 'play.coachExit': 'Keluar dari mode belajar', 'play.coachDone': 'Selesai! Semua langkah sudah diterapkan.', 'play.coachSay': 'Langkah {i} dari {n}: {move}.', 'play.coachStopped': 'Mode belajar ditutup.',
    'play.scramble': 'Kocok', 'play.undo': 'Batal', 'play.reset': 'Ulangi', 'play.solve': 'Solver', 'play.share': 'Bagikan', 'play.replay': 'Replay',
    'play.console': 'Ketik gerakan… (mis. R U R\' U\')', 'play.solved': 'TERPECAHKAN', 'play.timer': 'WAKTU', 'play.movecount': 'LANGKAH',
    'play.auto': 'Putar Otomatis', 'play.skin': 'Skin', 'play.par': 'Par', 'play.free': 'Main Bebas', 'play.trial': 'Ujian Ladder', 'play.daily': 'Harian', 'play.event': 'Event', 'play.expedition': 'Ekspedisi', 'play.room': 'Room',
    'play.solving': 'Solver sedang berpikir…', 'play.noSolver': 'Solver otomatis belum tersedia untuk dunia ini — gunakan meditasi dimensional.',
    'play.assisted': 'Dibantu solver', 'play.solverAudit': 'Solver dipakai oleh', 'play.round': 'Ronde', 'play.notRecorded': 'Tidak masuk rekor', 'play.notPaced': 'Waktu tidak wajar', 'play.notWitnessed': 'Langkah tidak terekam', 'play.practiceBoard': 'Papan latihan sendiri', 'play.dailyRepeat': 'Hadiah harian sudah diklaim', 'play.freeRepeat': 'Hadiah puzzle ini sudah diklaim hari ini', 'play.raceRepeat': 'Jatah hadiah balapan hari ini habis', 'play.newBest': 'Rekor pribadi baru!', 'play.saved': 'Run tersimpan di semesta.',
    'ladder.title': 'Tangga Dimensi', 'ladder.lead': 'Lima akta, 34 ujian, satu arah: ke atas. Semakin tinggi aktanya, semakin asing geometrinya.',
    'ladder.cleared': 'Ujian Tuntas', 'ladder.stars': 'Total Bintang', 'ladder.next': 'Berikutnya', 'ladder.enter': 'Masuk Ujian', 'ladder.locked': 'Terkunci — selesaikan ujian sebelumnya',
    'arena.title': 'Arena', 'arena.lead': 'Papan peringkat, event musiman, dan balapan langsung di room komunitas.', 'arena.boards': 'Papan Peringkat', 'arena.events': 'Event', 'arena.rooms': 'Room Langsung',
    'arena.daily': 'Harian', 'arena.weekly': 'Mingguan', 'arena.alltime': 'Sepanjang Masa', 'arena.xp': 'Peringkat XP', 'arena.createRoom': 'Buat Room', 'arena.quick': 'Quick Match', 'arena.join': 'Gabung', 'arena.start': 'Mulai Balapan', 'arena.ready': 'Siap', 'arena.leave': 'Keluar', 'arena.watch': 'Tonton Replay', 'arena.noRooms': 'Belum ada room. Buat room pertamamu!',
    'bazaar.title': 'Bazaar', 'bazaar.lead': 'Skin, langit, suara, paket, dan template karya para penjelajah. Semua dibeli dengan Kredit Prisma.', 'bazaar.publish': 'Terbitkan Karya', 'bazaar.mine': 'Koleksi Saya',
    'commons.title': 'Commons', 'commons.lead': 'Transmisi, strategi, karya, dan obrolan langsung dari seluruh semesta.', 'commons.newPost': 'Tulis Transmisi', 'commons.chat': 'Comms Langsung', 'commons.crews': 'Kru', 'commons.expeditions': 'Ekspedisi Komunitas',
    'studio.title': 'Studio', 'studio.lead': 'Tempat karya lahir: forge ekspedisi, atelier skin, arsitek event, dan teater replay.', 'studio.forge': 'Forge Ekspedisi', 'studio.skin': 'Atelier Skin', 'studio.event': 'Arsitek Event', 'studio.blueprints': 'Blueprint Saya', 'studio.preview': 'Pratinjau Langsung', 'studio.replay': 'Teater Replay',
    'codex.title': 'Codex', 'codex.lead': 'Ensiklopedia semesta: berapa banyak rubik di dunia, bagaimana dimensi bekerja, dan mengapa Rust.',
    'profile.title': 'Profil Penjelajah', 'profile.badges': 'Pencapaian', 'profile.inventory': 'Inventaris', 'profile.stats': 'Statistik', 'profile.settings': 'Pengaturan', 'profile.logout': 'Keluar', 'profile.edit': 'Ubah Profil',
    'toast.welcome': 'Selamat datang di RUBHYSANT', 'toast.reward': 'Hadiah diterima', 'toast.error': 'Terjadi kesalahan', 'toast.saved': 'Tersimpan', 'toast.copied': 'Disalin ke papan klip',
  },
  en: {
    'nav.observatory': 'Observatory', 'nav.play': 'Play Lab', 'nav.ladder': 'Dimensional Ladder', 'nav.arena': 'Arena',
    'nav.bazaar': 'Bazaar', 'nav.commons': 'Commons', 'nav.studio': 'Studio', 'nav.codex': 'Codex', 'nav.profile': 'Profile', 'nav.feedback': 'Feedback', 'nav.manager': 'Manager',
    'tb.observatory': 'OBSERVATORY', 'tb.play': 'PLAY LAB', 'tb.ladder': 'DIMENSIONAL LADDER', 'tb.arena': 'ARENA',
    'tb.bazaar': 'BAZAAR', 'tb.commons': 'COMMONS', 'tb.studio': 'STUDIO', 'tb.codex': 'CODEX', 'tb.profile': 'PROFILE', 'tb.feedback': 'FEEDBACK', 'tb.manager': 'RELEASE MANAGER',
    'h.observatory': 'Universe', 'h.play': 'Play Lab', 'h.ladder': 'Dimensional Ladder', 'h.arena': 'Arena', 'h.bazaar': 'Bazaar',
    'h.commons': 'Commons', 'h.studio': 'Studio', 'h.codex': 'Codex', 'h.profile': 'Explorer Profile', 'h.feedback': 'Feedback Board', 'h.manager': 'Release Manager',
    'play.shortcuts': 'Shortcuts', 'play.settings': 'Settings', 'play.report': 'Report Bug / Feedback',
    'room.chat': 'Room chat', 'room.waiting': 'Waiting for players…', 'room.racing': 'Race in progress!', 'room.finished': 'Race finished', 'room.start': 'Start', 'room.ready': 'Ready', 'room.rematch': 'Rematch',
    'arena.code': 'Room code', 'arena.joinCode': 'Join by Code', 'arena.rematch': 'Rematch', 'arena.watchLive': 'Watch Live',
    'toast.feedbackSent': 'Feedback sent to owner inbox',
    'auth.login': 'Sign in', 'auth.register': 'Register', 'auth.guest': 'Guest', 'auth.submit.login': 'Enter the Universe', 'auth.submit.register': 'Create Explorer Account', 'auth.submit.guest': 'Enter as Guest',
    'common.online': 'online', 'common.credits': 'Prism Credits', 'common.xp': 'XP', 'common.level': 'Level', 'common.rank': 'Rank',
    'common.play': 'Play', 'common.open': 'Open', 'common.close': 'Close', 'common.cancel': 'Cancel', 'common.save': 'Save', 'common.send': 'Send',
    'common.loading': 'Loading universe…', 'common.empty': 'Nothing here yet.', 'common.all': 'All', 'common.search': 'Search…',
    'common.free': 'Free', 'common.owned': 'Owned', 'common.equip': 'Equip', 'common.equipped': 'Equipped', 'common.acquire': 'Acquire', 'common.publish': 'Publish',
    'common.locked': 'Locked', 'common.cleared': 'Cleared', 'common.stars': 'stars', 'common.moves': 'moves', 'common.time': 'time',
    'obs.welcome': 'Welcome back', 'obs.kicker': 'LIVING UNIVERSE · PRISM PULSING', 'obs.title': 'A living Rubik universe, on the threshold of the fifth dimension.',
    'obs.lead': 'Pick a world from 34 twisty simulations — from 2D Mosaic to the 10D Dekeract — or raise the stakes in the Arena, Bazaar and Studio.',
    'obs.cta.play': 'Enter Play Lab', 'obs.cta.ladder': 'Continue Ladder', 'obs.daily': 'Daily Challenge', 'obs.daily.cta': 'Play Daily',
    'obs.activity': 'Universe Activity', 'obs.online': 'Online Now', 'obs.quick': 'Quick Jump', 'obs.season': 'Current Season',
    'obs.rules': 'Rules & Fair Play', 'obs.rules.live': 'read from the server',
    'obs.rules.pace': 'A record needs moves the server watched land, with gaps averaging at least {ms} ms per move.',
    'obs.rules.record': 'A run is a record only when it is clean (no solver), on a server-drawn catalogue-length board, with its moves recorded.',
    'obs.rules.free': 'A free board pays its prize once per puzzle per UTC day; repeats are practice with no credits.',
    'obs.rules.consolation': 'Practice pays at most {n} times per UTC day, then 0 XP.',
    'obs.rules.room': '{n} room races per UTC day pay the full prize; the rest are practice.',
    'obs.rules.reset': 'The daily challenge and every prize allowance reset at {h}:00 UTC.',
    'obs.rules.note': 'These numbers come from GET /api/rules, so they match what the server enforces.',
    'obs.stat.puzzles': 'Simulated Worlds', 'obs.stat.dims': 'Dimensions', 'obs.stat.solves': 'Conquests', 'obs.stat.explorers': 'Explorers', 'obs.stat.assets': 'Bazaar Works', 'obs.stat.online': 'Online',
    'play.puzzles': 'Choose a World', 'play.moves': 'Move Palette', 'play.lens': 'Dimensional Lens', 'play.telemetry': 'Group Telemetry', 'play.readBoard': 'Read board', 'play.history': 'History',
    'play.say.summary': '{name}: {moves} moves, {place} of {stickers} stickers in place, {cycles} cycles, order {order}, {parity} parity{done}.',
    'play.say.solved': 'Solved! {time}, {moves} moves.', 'play.say.undo': 'Undone. ', 'play.say.redo': 'Redone. ', 'play.say.reset': 'Board reset. ',
    'play.say.even': 'even', 'play.say.odd': 'odd', 'play.say.done': ', solved already',
    'play.coach': 'Learn', 'play.coachTitle': 'Learn Mode', 'play.coachIntro': 'Follow the solution step by step. This run is marked solver-assisted and does not record.', 'play.coachStep': 'Step {i} of {n}', 'play.coachNextMove': 'Next: {move}', 'play.coachApply': 'Apply next step', 'play.coachExit': 'Exit learn mode', 'play.coachDone': 'Done! Every step has been applied.', 'play.coachSay': 'Step {i} of {n}: {move}.', 'play.coachStopped': 'Learn mode closed.',
    'play.scramble': 'Scramble', 'play.undo': 'Undo', 'play.reset': 'Reset', 'play.solve': 'Solve', 'play.share': 'Share', 'play.replay': 'Replay',
    'play.console': 'Type moves… (e.g. R U R\' U\')', 'play.solved': 'SOLVED', 'play.timer': 'TIME', 'play.movecount': 'MOVES',
    'play.auto': 'Auto Rotate', 'play.skin': 'Skin', 'play.par': 'Par', 'play.free': 'Free Play', 'play.trial': 'Ladder Trial', 'play.daily': 'Daily', 'play.event': 'Event', 'play.expedition': 'Expedition', 'play.room': 'Room',
    'play.solving': 'Solver is thinking…', 'play.noSolver': 'No automatic solver for this world yet — use dimensional meditation.',
    'play.assisted': 'Solver assisted', 'play.solverAudit': 'Solver used by', 'play.round': 'Round', 'play.notRecorded': 'Not counted as a record', 'play.notPaced': 'Impossible pace', 'play.notWitnessed': 'Moves not witnessed', 'play.practiceBoard': 'Your own practice board', 'play.dailyRepeat': 'Daily prize already claimed', 'play.freeRepeat': 'Prize for this puzzle is claimed today', 'play.raceRepeat': 'Today\'s race prize allowance is spent', 'play.newBest': 'New personal best!', 'play.saved': 'Run saved to the universe.',
    'ladder.title': 'Dimensional Ladder', 'ladder.lead': 'Five acts, 34 trials, one direction: upward. The higher the act, the stranger the geometry.',
    'ladder.cleared': 'Trials Cleared', 'ladder.stars': 'Total Stars', 'ladder.next': 'Up Next', 'ladder.enter': 'Enter Trial', 'ladder.locked': 'Locked — clear the previous trial',
    'arena.title': 'Arena', 'arena.lead': 'Leaderboards, seasonal events and live races in community rooms.', 'arena.boards': 'Leaderboards', 'arena.events': 'Events', 'arena.rooms': 'Live Rooms',
    'arena.daily': 'Daily', 'arena.weekly': 'Weekly', 'arena.alltime': 'All-Time', 'arena.xp': 'XP Ranking', 'arena.createRoom': 'Create Room', 'arena.quick': 'Quick Match', 'arena.join': 'Join', 'arena.start': 'Start Race', 'arena.ready': 'Ready', 'arena.leave': 'Leave', 'arena.watch': 'Watch Replay', 'arena.noRooms': 'No rooms yet. Create the first one!',
    'bazaar.title': 'Bazaar', 'bazaar.lead': 'Skins, skylines, soundscapes, packs and templates by fellow explorers. All bought with Prism Credits.', 'bazaar.publish': 'Publish Work', 'bazaar.mine': 'My Collection',
    'commons.title': 'Commons', 'commons.lead': 'Transmissions, strategies, works and live chatter from across the universe.', 'commons.newPost': 'Write Transmission', 'commons.chat': 'Live Comms', 'commons.crews': 'Crews', 'commons.expeditions': 'Community Expeditions',
    'studio.title': 'Studio', 'studio.lead': 'Where works are born: expedition forge, skin atelier, event architect and replay theatre.', 'studio.forge': 'Expedition Forge', 'studio.skin': 'Skin Atelier', 'studio.event': 'Event Architect', 'studio.blueprints': 'My Blueprints', 'studio.preview': 'Live Preview', 'studio.replay': 'Replay Theatre',
    'codex.title': 'Codex', 'codex.lead': 'The universe encyclopedia: how many Rubik puzzles exist, how dimensions work, and why Rust.',
    'profile.title': 'Explorer Profile', 'profile.badges': 'Achievements', 'profile.inventory': 'Inventory', 'profile.stats': 'Statistics', 'profile.settings': 'Settings', 'profile.logout': 'Sign out', 'profile.edit': 'Edit Profile',
    'toast.welcome': 'Welcome to RUBHYSANT', 'toast.reward': 'Reward received', 'toast.error': 'Something went wrong', 'toast.saved': 'Saved', 'toast.copied': 'Copied to clipboard',
  },
};

let lang = localStorage.getItem('rubhysant_lang') || 'id';
const listeners = new Set();

export function getLang() { return lang; }
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'id';
  localStorage.setItem('rubhysant_lang', lang);
  document.documentElement.lang = lang;
  listeners.forEach((fn) => fn(lang));
}
export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function t(key, vars) {
  let s = DICT[lang]?.[key] ?? DICT.id[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
export function L(obj, field) {
  if (!obj) return '';
  if (lang === 'en') {
    const en = obj[`${field}_en`];
    if (en) return en;
  }
  return obj[field] ?? '';
}
export function toggleLang() { setLang(lang === 'id' ? 'en' : 'id'); return lang; }
