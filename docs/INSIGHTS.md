# RUBHYSANT — Riset Insight Developer & Konsumen

Siklus insight adalah bagian tetap loop perpetual RUBHYSANT. Setiap 3–4 siklus
(atau lebih sering bila ada temuan penting), riset ini diperbarui dengan sumber
nyata bertanggal, lalu satu peningkatan/verifikasi nyata dipilih dari temuan
itu — bukan fitur asal. Catat siklus, sumber, temuan, kebutuhan nyata, dan
keputusan di bagian bawah.

## Sumber & temuan (riset 2026-12-30)

### 1. Puzzle harian yang ramah pembaca layar
- **Sumber**: Paperclip accessibility — https://playpaperclip.app/accessibility
  (diakses 2026-12-30).
- **Temuan**: pembuatnya buta dan bermain setiap hari dengan VoiceOver; situs
  dibangun *screen-reader-first*: semua isi teks nyata (heading, list, button),
  urutan bagian punya heading agar bisa dilompati, keyboard saja cukup
  (Tab/Shift-Tab, Enter/Space), tidak ada drag, pengaturan reduced motion, dark
  mode, dan ukuran teks mengikuti sistem; suara opsional dan tidak pernah
  menyampaikan informasi yang tidak ada di teks.
- **Kebutuhan nyata**: pemain tunanetra/low-vision butuh keadaan papan dan hasil
  setiap langkah yang terbaca sebagai teks, bukan hanya kanvas atau suara.

### 2. Standar aksesibilitas game teks (WCAG 2.2 AA sebagai lantai)
- **Sumber**: Big Print Games accessibility — https://bigprintgames.com/accessibility/
  (diakses 2026-12-30).
- **Temuan**: grid satu tab-stop dengan petunjuk spoken, label posisi per sel,
  update spoken setelah langkah, toggle melaporkan keadaan pressed/not-pressed
  dua kali (visual + ARIA), fokus selalu terlihat, teks 20px, kontras diukur
  dengan skrip; pengujian otomatis Chromium memainkan game hanya dengan
  keyboard, membaca accessibility tree, dan menjalankan axe-core.
- **Kebutuhan nyata**: pengguna keyboard/screen-reader butuh umpan balik status
  setelah aksi dan kontrol yang bisa dioperasikan tanpa mouse; tim butuh bukti
  otomatis, bukan klaim.

### 3. Komunitas twisty puzzle berharap keyboard + timer + tutorial
- **Sumber**: TwistyCube About — https://twistycube.com/about/ (diakses
  2026-12-30); Twistwise (Google Play) dan Twistly (App Store) listing (diakses
  2026-12-30).
- **Temuan**: TwistyCube menonjolkan kubus online yang bisa diputar dengan
  mouse, jari, atau keyboard, solver ~20 langkah, timer dengan inspection, dan
  tutorial 7 langkah. Aplikasi cube solver/tutor (Twistwise, Twistly) menekankan
  "coach" langkah demi langkah dan 150+ algoritma, bukan sekadar memberi solusi.
- **Kebutuhan nyata**: pemain belajar butuh mode belajar/coach bertahap dan
  kontrol keyboard yang lengkap; solver saja tidak cukup.

### 4. WCA 2026 membuka survei event komunitas
- **Sumber**: Speedcuber's Digest, "WCA Opens 2026 Community Events Survey" —
  https://www.speedcubersdigest.com/p/wca-opens-2026-community-events-survey
  (diakses 2026-12-30).
- **Temuan**: WCA menanyakan komunitas tentang kemungkinan event baru (4x4x4
  One-Handed, 8x8x8 Cube, Ivy Cube, Mini Guildford Relay, Redi Cube), status
  lower-tier, dan daftar event kejuaraan yang makin panjang.
- **Kebutuhan nyata**: pemain twisty puzzle menginginkan variasi puzzle dan
  format event baru serta jalur kompetisi yang lebih inklusif; katalog statis
  akan terasa sempit.

### 5. Streak harian: retensi kuat, tetapi tekanan dan distrust nyata
- **Sumber**: WSJ, "Inside the High-Stakes World of Keeping Wordle Streaks
  Alive" — https://www.wsj.com/lifestyle/wordle-gordle-streaks-playing-games-winning-streaks-db2090eb
  dan diskusi r/wordgames "streaks are quietly ruining daily word games" —
  https://www.reddit.com/r/wordgames/comments/1vk4eeb/streaks_are_quietly_ruining_daily_word_games_and/
  (diakses 2026-12-30; WSJ berbayar, Reddit anekdot komunitas).
- **Temuan**: pemain rela mengatur zona waktu atau bermain saat liburan demi
  menjaga streak; sebagian komunitas menilai streak sebagai engagement bait
  yang menekan pemain.
- **Kebutuhan nyata**: tantangan harian yang adil dan transparan (reset UTC
  jelas, aturan hadiah terbaca, tidak ada dark pattern) lebih dihargai daripada
  streak yang menghukum.

### 6. Puzzle adalah mesin retensi game kasual, didorong LiveOps
- **Sumber**: AppMagic, "Top 10 Hybridcasual Games in Q3 2025" (23 Okt 2025) —
  https://appmagic.rocks/blog/q3hybrid2025/ dan "Casual Games Report 2025"
  (19 Feb 2026) — https://appmagic.rocks/research/casual-report-2025 (diakses
  2026-12-30).
- **Temuan**: puzzle menguasai >60% pendapatan hybridcasual Q3 2025 (naik dari
  ~50% di Q2); event LiveOps dan leaderboard kompetitif mendorong retensi dan
  pendapatan (contoh Pocket Champs: event Dragon Ascent menaikkan pendapatan
  harian).
- **Kebutuhan nyata**: pemain mengharapkan aliran event/tantangan baru yang
  teratur dan papan peringkat yang hidup, bukan rilis sekali jadi.

## Sumber & temuan (riset 2026-12-31, siklus #5)

### 7. Speedcubing timer: riwayat sesi dan progres adalah alasan orang kembali
- **Sumber**: SpeedSolving "New Speedsolving Timer" -
  https://www.speedsolving.com/threads/new-speedsolving-timer.97451/ (2 Agustus
  2026); Qubo - Rubik's/Speedcube Timer di Google Play -
  https://play.google.com/store/apps/details?id=com.qubo.timer (diperbarui 5
  Agustus 2026); imInph/inphner (csTimer rebuild) -
  https://github.com/imInph/inphner (repo dibuat 19 September 2026);
  MattFaz/cubestats - https://github.com/MattFaz/cubestats (29 April 2026);
  CubeProgression - https://github.com/jjangsangy/CubeProgression (2 Agustus 2026).
- **Temuan**: timer speedcubing bersaing pada **riwayat**: "My Progress"
  menampilkan total solve, Ao5/Ao12, grafik PB, heatmap latihan, dan **tabel
  sesi terakhir**; Qubo menulis "Every solve is kept with the scramble it was
  given and any +2 or DNF"; cubestats menyebut "History - searchable, sortable
  solve table"; inphner menyimpan sesi tanpa batas. Solve yang tidak disimpan
  dianggap hilang.
- **Kebutuhan nyata**: pemain butuh *jejak percobaannya sendiri* - apa yang ia
  mainkan, berapa lama, dan bagaimana hasilnya - bukan hanya rekor terbaik.

### 8. Aplikasi puzzle harian: progres adalah dashboard, bukan penghitung
- **Sumber**: Blupoli Puzzles, "a new lobby, progress and shared results" -
  https://blupoli.com/blog/blupoli-puzzles-lobby-progreso-resultados/
  (19 September 2026) dan "When progress stops lying: redesigning statistics" -
  https://blupoli.com/devlog/progreso-que-no-miente/ (19 Oktober 2026);
  Lattice - puzzle game UX case study - https://hudaverdiural.com/portfolio/lattice/;
  NYT Games UX research - https://mackenziedraper.com/nyt-gaming.
- **Temuan**: Blupoli menyebut "a session no longer disappears when the board
  closes" dan menolak grafik yang mengarang data yang tidak pernah diukur
  ("we do not manufacture dated sessions or durations that were never
  measured"); Lattice menampilkan grid hari 6 bulan, distribusi waktu, dan baris
  per game; riset NYT Games menemukan pemain *ingin* melihat statistik tiap game
  tetapi tidak bisa karena tidak ada tempatnya.
- **Kebutuhan nyata**: setiap percobaan harus tetap terlihat setelah papan
  ditutup, dengan angka yang benar-benar diukur server - bukan hanya rekor.

## Sumber & temuan (riset 2026-12-31, siklus #6)

### 9. Speedcubing 2026 menjual *balapan langsung* sebagai seri, bukan satu papan
- **Sumber**: CuberPal iOS changelog v4.0 -
  https://www.cuberpal.com/changelog (11 Desember 2026), ditambah v3.15
  (25 November 2026).
- **Temuan**: rilis 4.0 menambah **Live Race**: "race a friend with a link or
  code, or get matched with a cuber near your level, on the same 3x3 scramble,
  **best of 3 or 5**"; ditambah Competition Mode, kartu hasil yang dibagikan,
  dan pengingat yang menyebut streak berisiko (maksimal sekali sehari).
- **Kebutuhan nyata**: pemain tidak bertanding satu papan lalu selesai - mereka
  bertanding **seri** dan butuh tahu siapa yang unggul setelah beberapa ronde.

### 10. Timer 2026 menyimpan setiap solve dengan angka yang benar-benar diukur
- **Sumber**: Cube Timer (Saxum Apps, v1.5.0 rilis 4 Agustus 2026) -
  https://appdashboard.app/app/com.avelsoft.cubetimer (data 15 Desember 2026);
  Cubench - Speedcube Timer (v2.2.3, 23 Desember 2026) -
  https://play.google.com/store/apps/details?id=com.cube.nanotimer.
- **Temuan**: Cube Timer 1.5.0 menulis "History and records per event: single,
  average of 5, average of 12", "+2 and DNF penalties", "progress chart and
  statistics", dan 13 event WCA; Cubench merekonstruksi setiap solve langkah
  demi langkah dan menyimpan sesi serta rata-rata per puzzle. Angka yang tidak
  diukur tidak pernah tampil.
- **Kebutuhan nyata**: hasil sebuah run harus tetap bisa dibaca **sesudah** papan
  ditutup, dan hanya angka yang benar-benar dicatat server yang boleh muncul.

### 7. Timer dan hasil akhir harus mudah ditemukan dan terdengar pembaca layar
- **Sumber**: Cubeulator Accessibility — https://iainchesworthlabs.com/cubeulator/accessibility/ ; Tactile Cuber, "Accessible Instructions for the G5 Timer" — https://tactilecuber.com/misc/using-the-g5-timer/ ; Blind Cube (AppleVis) — https://applevis.com/apps/ios/games/blind-cube ; klick speedcubing timer — https://github.com/raniellimontagna/klick (diakses 2026-12-31).
- **Temuan**: Tactile Cuber menekankan tampilan waktu yang "easy to find with a screen reader" (CSTimer: elemen pertama halaman; CubeDesk: heading HTML); Cubeulator memberi nama/peran/pengumuman untuk tiap layar dan langkah, bisa dioperasikan penuh dengan keyboard, dan mengumumkan perubahan tahap; Blind Cube dibangun dengan dukungan VoiceOver penuh; klick menyertakan teks screen-reader dan opsi reduced-motion. Semua menempatkan timer/hasil sebagai informasi teks yang bisa dijangkau, bukan sekadar visual.
- **Kebutuhan nyata**: pemain screen-reader butuh timer dengan peran/nama yang jelas dan ringkasan hasil akhir (waktu, langkah, hadiah) yang diumumkan sebagai teks, bukan hanya modal visual setelah selesai.

## Sumber & temuan (riset 2027-01-01, siklus #16)

### 11. Pemain 4D berhenti di pintu: tidak paham kontrol, bukan tidak paham puzzle
- **Sumber**: Magic Cube 4D (Superliminal Software) — ulasan Google Play
  https://play.google.com/store/apps/details?id=com.superliminal.magiccube4d
  (diakses 2027-01-01): "this game seems pretty interesting....but i have no
  idea how to play it ;-; i cant wrap my mind around the 4D space at all!
  devs, maybe include a tutorial, or something to help new players understand
  the 4D thing going on?"; "the app interface is a little clunky especially the
  4D rotation"; "PLEASE include a descramble button in case we just want to
  start all over again"; thread Tesseract Puzzle, SpeedSolving
  https://www.speedsolving.com/threads/tesseract-puzzle.35534/page-2
  ("i was like WTF how does this work").
- **Temuan**: keluhan berulang pada aplikasi 4D bukan soal algoritma, melainkan
  tidak ada pintu masuk untuk memahami kontrolnya; pengembang MC4D menjawab
  bahwa versi desktop "supports macros and everything else you would need".
- **Kebutuhan nyata**: halaman yang menjelaskan bidang, lensa, putaran pandangan
  dan konsol untuk pemain baru 4D+ — bukan solver, cukup penjelasan.

### 12. Aplikasi twisty 2026 menjual pelatihan algoritma dan pengulangan, bukan satu solve
- **Sumber**: xcross.gg — https://xcross.gg/ (diakses 2027-01-01): 1.750 kasus,
  latihan Recall/Recognition/**Time Attack**, "Run a whole set against the
  clock"; acubemy — Google Play, pembaruan 21 Des 2026,
  https://play.google.com/store/apps/details?id=com.acubemy.acubemy:
  "ALGORITHM TRAINER ... spaced repetition"; CubersDen Algorithm Trainer —
  https://cubersden.com/training (diakses 2027-01-01).
- **Temuan**: pemain melatih **satu algoritma berulang kali**, dan aplikasi
  menyediakan jalan pintas untuk mengulanginya.
- **Kebutuhan nyata**: satu perintah untuk menjalankan algoritma yang sama
  berkali-kali di papan — di 4D+ satu token juga membawa bidang, jadi mengulang
  `R U R' U'` enam kali berarti 24 token tangan.

## Implikasi & roadmap untuk RUBHYSANT

| Kebutuhan nyata | Kondisi RUBHYSANT (2026-12-30) | Peluang |
|---|---|---|
| Papan terbaca pembaca layar | Kanvas WebGL + telemetri angka; belum ada pengumuman langkah/status | **Siklus ini**: live region aria + tombol "Baca papan" di Play |
| Belajar bertahap / coach | Ada Solver dan Ladder, belum ada mode latihan langkah demi langkah | Mode coach/tutorial interaktif untuk 3D/4D |
| Variasi puzzle & event komunitas | Katalog 2D–10D + event komunitas buatan pengguna | Event resmi baru mengikuti sinyal WCA (mis. varian 3D kecil) |
| Tantangan harian adil & transparan | Daily board UTC + aturan hadiah terdokumentasi | Ringkasan aturan/streak yang jujur di UI dan API |
| LiveOps & leaderboard hidup | Event komunitas, room race, season | Kalender event/season rutin dan notifikasi yang tidak mengganggu |
| Jejak percobaan sendiri (sumber #7, #8) | Profil hanya menampilkan `stats.best` (rekor); percobaan latihan hilang setelah kartu hasil ditutup | **Siklus #5**: `GET /api/me/runs` + kartu Riwayat/History di Profil dengan putusan server per percobaan |
| Balapan sebagai seri (sumber #9) | Room lupa setiap ronde yang sudah diputuskan begitu rematch mereset papan | **Siklus #6**: `Room.round_wins` + `RoomView.series` + baris `Skor seri` di panel room Play |
| Waktu balapan yang jujur (sumber #10) | Batas klaim hanya jam balapan; klaim `time_ms: 1` bisa menempel pada stream yang sungguhan | **Siklus #6**: waktu balapan diberi lantai oleh span stream yang ditonton server |

## Log siklus insight

- **2026-12-30 — siklus insight #1 (v0.4.1+3)**: sumber #1 dan #2 (Paperclip,
  Big Print Games) menunjukkan pemain screen-reader butuh keadaan papan dan
  umpan balik langkah sebagai teks. Dipilih: Play mengumumkan setiap langkah
  lewat live region `role="status" aria-live="polite"`, menambah tombol
  **Baca papan** yang membacakan ringkasan papan (nama puzzle, jumlah langkah,
  stiker di tempat, siklus, orde, paritas, status terpecahkan), dan mengumumkan
  undo/redo/reset/terpecahkan. Diverifikasi dengan `node --input-type=module
  --check`, smoke UI, dan tes server. Siklus berikutnya: eksplorasi coach/tutorial
  (sumber #3) atau event format baru (sumber #4).
- **2026-12-30 — siklus insight #2 (v0.4.1+5)**: sumber #3 (TwistyCube, Twistwise,
  Twistly) menunjukkan pemain belajar butuh bimbingan bertahap, bukan hanya
  jawaban solver sekali jalan. Dipilih: **Mode Belajar** di Play — tombol
  **Belajar** meminta solusi sekali, panel menampilkan langkah berikutnya dan
  tombol **Terapkan langkah berikutnya** yang menjalankan tepat satu langkah,
  lalu maju ke langkah berikutnya; sesi tetap ditandai dibantu solver dan
  keluar otomatis saat pemain bergerak manual/undo/redo/reset. Diverifikasi
  smoke UI `play-a11y` (Belajar → satu langkah → panel maju → keluar) dan cek
  sintaks. Siklus berikutnya: sumber #4 (format event baru dari survei WCA)
  atau sumber #6 (kalender LiveOps).
- **2026-12-30 — siklus insight #3**: sumber #6 (AppMagic: puzzle adalah mesin
  retensi kasual yang didorong LiveOps dan leaderboard hidup) dan #5 (reset
  harian yang transparan lebih dihargai daripada streak yang menghukum).
  Ditemukan bahwa pemain tidak bisa melihat kapan papan harian dan hadiah
  berganti, kapan event komunitas berakhir, atau berapa sisa hari musim tanpa
  membuka halaman lain dan menghitung sendiri. Dipilih: kartu **Jadwal
  LiveOps** di panel kiri Play yang membaca jam server — hitung mundur reset
  harian UTC (dari `GET /api/rules` `daily_reset_utc_hour` + `server_time`),
  hitung mundur event yang sedang berjalan atau event berikutnya (dari
  `GET /api/events`), dan sisa hari musim, dengan tautan ke Arena; timer 1 detik
  dibersihkan saat halaman ditutup. Lima string baru ada di kedua kamus (1311
  key) dan smoke `play-a11y` sekarang mewajibkan teks **Reset harian** lalu
  **Daily reset** setelah bahasa Inggris. Diverifikasi dengan `node
  scripts/check-i18n.mjs`, `node --check` pada play.js/i18n.js/smoke-ui.mjs,
  dan `node scripts/smoke-ui.mjs --room-flow` (11 route + semua langkah bahasa,
  termasuk `title-lang`). Siklus berikutnya: sumber #4 (format event WCA) atau
  picker data-dir Manager.
- **2026-12-30 — tindak lanjut siklus insight #3 (v0.4.9)**: kartu Jadwal
  LiveOps di Play kini juga menampilkan event terakhir yang sudah berakhir dari
  `GET /api/events` (judul terlokalisasi + tanggal selesai, label `play.history`
  yang sudah ada, tanpa key baru). Diverifikasi dengan salinan smoke sementara
  pada universe yang punya event berakhir (`Riwayat` + judul Indonesia, lalu
  `History` + `Klein Knot` dalam bahasa Inggris); `play-a11y` dan 11 route
  hijau.
- **2026-12-30 — siklus insight #4 (v0.4.8+1)**: sumber #6 (AppMagic: puzzle
  digerakkan event LiveOps dan papan peringkat yang hidup) dan #4 (survei event
  komunitas WCA: pemain ingin aliran format yang teratur) menunjuk dua hal yang
  belum ada setelah papan mingguan resmi dirilis siklus lalu: pemain tidak bisa
  membedakan papan resmi mingguan dari event komunitas (chip kind hanya mengenal
  `official`), dan papan mingguan yang sudah berakhir hilang tanpa jejak hasil.
  Dipilih: chip kind tiga arah (`papan mingguan` / `resmi` / `komunitas`) di
  Arena, `GET /api/universe` menerbitkan `kind` per event aktif dan
  `weekly_last` (papan mingguan terakhir yang sudah tutup beserta juaranya), dan
  kartu Event di Observatorium menampilkan baris "Minggu lalu: <papan> — juara
  <nama>". Diverifikasi tes server
  `last_weeks_official_board_stays_on_screen`, `arena-lang` smoke (`weekly
  board`), dan probe DOM nyata. Siklus berikutnya: picker data-dir di Manajer
  atau pengiriman langkah per langkah (per-move) sebagai jawaban nyata atas
  solving di sisi klien.

- **2026-12-31 — siklus insight #6**: sumber #9 (CuberPal 4.0, 11
  Desember 2026: Live Race "best of 3 or 5") dan #10 (Cube Timer 1.5.0 4 Agustus
  2026; Cubench 2.2.3 23 Desember 2026: setiap solve disimpan dengan angka yang
  diukur). Temuan: RUBHYSANT menjalankan room race sebagai **satu papan** —
  `room_rematch` mereset `finished`, `time_ms`, dan `round` tanpa meninggalkan
  jejak siapa yang menang, jadi dua pemain yang sudah balapan tiga ronde tidak
  punya cara membaca siapa yang unggul. Dipilih: `Room.round_wins` (ronde yang
  sudah diputuskan, 32 terakhir disimpan) diisi `room_rematch` dengan pemenang
  bersih dan terukur (pemenang poin mengikuti aturan hadiah balapan: hanya
  finis bersih dan paced), `RoomView.series` menerbitkan tally, dan panel room
  Play mencetak `Skor seri: <nama> <menang> · ...` (1 key dwibahasa, 1362 key).
  Sekaligus dibereskan sisa siklus lalu: `POST /api/rooms/{id}/finish` kini
  memberi lantai waktu balapan dengan span stream yang ditonton server, sehingga
  klaim `time_ms: 1` tidak bisa menempel pada solve yang sungguhan. Diverifikasi:
  71 tes server (baru `a_series_point_goes_to_the_clean_paced_round_winner` dan
  `a_race_time_cannot_be_shorter_than_the_watched_stream`), 23 tes core, build
  rilis, `node --check`, `check-i18n` 1362 key, smoke 11 route + room-flow +
  room-duo + semua langkah bahasa. Siklus berikutnya: pengiriman langkah per
  langkah (per-move) tetap jawaban nyata atas solving sisi klien.
- **2026-12-31 - siklus insight #5**: sumber #7 (SpeedSolving timer 2 Agu 2026,
  Qubo 5 Agu 2026, inphner 19 Sep 2026, cubestats 29 Apr 2026) dan #8 (Blupoli
  19 Sep + 19 Okt 2026, Lattice, riset NYT Games) menunjukkan bahwa yang membuat
  pemain kembali adalah *riwayat percobaannya sendiri*: "a session no longer
  disappears when the board closes", dan angka yang tampil harus yang benar-benar
  diukur. RUBHYSANT melakukan yang sebaliknya: belasan siklus keadilan membuat
  server memutuskan apakah sebuah run dihitung (dibantu solver, papan sendiri,
  langkah tidak terekam, waktu tidak wajar, jatah habis), lalu putusan itu hilang
  bersama kartu hasil - Profil hanya bisa menampilkan `stats.best` yang
  definisinya rekor. Dipilih: `GET /api/me/runs` (run milik pemanggil, terbaru
  dulu, dengan tanda `assisted`/`recorded`/`paced`, `practice`, `total`,
  `counted`, `limit` 1-50, privat) plus kartu **Riwayat**/**History** di Profil
  (9 key dwibahasa, 1358 key) yang menampilkan delapan percobaan terakhir beserta
  chip alasannya. Diverifikasi tes server baru, 67 tes server, 23 tes core, build
  rilis, cek i18n, smoke 11 route + semua langkah bahasa, dan probe rilis nyata
  (Profil membaca "3D - Cube 2x2 - Free - Solver assisted - Not counted as a
  record - 0.20s - just now"). Siklus berikutnya: per-move submission tetap
  jawaban nyata untuk solving sisi klien, dan `prize_hint` belum menyebut syarat
  pace/stream.

- **2026-12-31 — tindak lanjut siklus insight #5 (v0.4.13)**: Riwayat/History di
  Profil sudah menunjukkan apa yang layak dari tiap percobaan, tetapi tidak
  bisa dibuka — padahal rute replay (`GET /api/runs/{id}/replay`,
  `#/play/{puzzle_id}?replay={run_id}`) sudah ada dan Teater Replay hanya
  menawarkan run terbaik semesta. Setiap baris Riwayat kini punya tombol
  **Replay** (memakai key `play.replay` yang sudah ada, dengan aria-label nama
  puzzle) yang membuka Play dalam mode replay untuk run id itu; langkah smoke
  `profile-lang` mewajibkan tombolnya muncul dalam bahasa Inggris dan mencatat
  jumlahnya. Verifikasi: `node --check` profile.js/smoke-ui.mjs,
  `node scripts/check-i18n.mjs` (1358 key), smoke `--room-flow`, dan build
  rilis v0.4.13. Siklus berikutnya: per-move submission tetap jawaban nyata
  untuk solving sisi klien.

- **2026-12-31 — siklus insight #6**: sumber Blind Gaming, "Accessible games"
  katalog (https://blindgaming.no/en/accessible-games/, diakses 2026-12-31):
  Alembic (skor 86/100) dinilai sebagai *screen-reader-first browser puzzle*
  karena "every action is a button, changes are announced, and play avoids
  drag-and-drop, timers, and visual puzzles"; Everrealm (88/100) menonjolkan
  "standard buttons and fields, keyboard shortcuts, live announcements"; World
  Kitchen (78/100) "labelled forms, action buttons, a screen-reader live status
  area". Temuan: pemain screen-reader membaca keadaan kontrol lewat peran dan
  state ARIA, bukan dari teks tombol yang berubah-ubah. Di RUBHYSANT, tombol
  Suara dan Putar Otomatis di Profil hanya mengganti label (tidak punya
  `aria-pressed`), dan switch di modal Pengaturan adalah checkbox polos tanpa
  `role="switch"`/`aria-checked`. Dipilih: kedua tombol Profil kini membawa
  `aria-pressed` yang ikut berubah saat diklik, dan semua toggle modal
  Pengaturan menjadi `role="switch"` dengan `aria-checked` tersinkron; langkah
  smoke `profile-lang` dan `shell-lang` mewajibkan atribut itu dan mencatat
  nilainya. Diverifikasi dengan `node --check`, `check-i18n` (1358 key), smoke
  `--room-flow` pada binary resmi v0.4.14, dan rilis arsip v0.4.14. Siklus
  berikutnya: per-move submission tetap jawaban nyata untuk solving sisi klien.

- **2026-12-31 — tindak lanjut siklus #6 (v0.4.16)**: sumber #2 (Big Print Games
  accessibility, 30 Des: "fokus selalu terlihat") dan katalog Blind Gaming
  (31 Des: Everrealm 88/100 menonjolkan tombol dan field standar dengan
  keyboard shortcuts) menunjuk celah nyata: CSS hanya memberi
  `:focus-visible` pada `.ladder-node` dan `.puzzle-pick-item`; tombol, tautan,
  tab, input, select, dan textarea lain bergantung pada ring bawaan browser di
  tema gelap (range input bahkan `outline: none` tanpa pengganti). Dipilih:
  aturan `:focus-visible` umum 2px cyan dengan offset 2px untuk semua kontrol
  itu; langkah smoke `shell-lang` mewajibkan aturan outline tombol ada di
  stylesheet yang dikirim. Diverifikasi dengan `node --check`, `check-i18n`
  (1358 key), smoke `--room-flow` pada binary resmi v0.4.16, dan rilis arsip
  v0.4.16.

- **2026-12-31 — siklus insight #7 (rilis berikutnya)**: sumber #7 (Cubeulator accessibility, Tactile Cuber G5 timer, Blind Cube AppleVis, klick) menunjukkan timer harus mudah ditemukan pembaca layar dan hasil akhir harus terdengar, bukan hanya muncul di modal. Dipilih: HUD timer Play kini `role="timer"` dengan `aria-label` dwibahasa, dan setelah server menjawab `POST /api/sessions/{id}/complete` halaman mengumumkan ringkasan hasil lewat live region `play.say.result` (`Hasil: {time}, {moves} langkah, +{xp} XP, +{credits} Kredit Prisma.` / `Result: ...`). Smoke `play-a11y` mewajibkan `role="timer"` berlabel dan pengumuman hasil. Diverifikasi dengan `node --check`, `check-i18n` (1381 key), dan smoke `--room-flow` pada binary resmi v0.4.29 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Filter Masukan)**: sumber #2 (Big Print Games: label posisi/aria dan toggle yang melaporkan pressed) dan #7 (Cubeulator: nama, peran, dan keadaan kontrol untuk screen reader) menunjukkan halaman Masukan masih punya select status/urutan dan input cari tanpa nama aksesibel (cari hanya mengandalkan placeholder) serta chip filter jenis dan tombol jenis masukan yang hanya menandai keadaan aktif lewat kelas CSS. Dipilih: `aria-label` dwibahasa untuk filter status/urutan dan input cari (`fb.filter.statusAria`, `fb.filter.sortAria`, `fb.search`), plus `aria-pressed` pada chip filter jenis dan tombol jenis masukan; smoke `feedback-lang` memeriksa nama filter dan tepat satu chip jenis berstatus pressed. Diverifikasi dengan `node --check`, `check-i18n` (1386 key), dan smoke `--room-flow` pada binary resmi v0.4.31 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Filter & warna Bazaar)**: sumber #2/#7 kembali menunjukkan kontrol tanpa nama/keadaan aksesibel: tab kategori dan tombol Koleksi Saya di Bazaar hanya menandai aktif lewat kelas CSS, input cari dan select urutan tanpa `aria-label`, dan picker warna skin/langit di modal terbit tanpa label. Dipilih: `aria-pressed` pada tab kategori + tombol Koleksi Saya, `aria-label` untuk cari/urutan (`common.search`, `bazaar.sortAria`), dan label dwibahasa untuk tiap picker warna (`bazaar.f.colorAria`, `bazaar.f.accentAria`); smoke `bazaar-lang` memeriksa nama filter, status pressed, dan semua input warna berlabel. Diverifikasi dengan `node --check`, `check-i18n` (1391 key), dan smoke `--room-flow` pada binary resmi v0.4.31 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Form Commons)**: sumber #2/#7 menekankan tiap kontrol butuh nama aksesibel, bukan hanya teks label di sebelahnya. Di Commons, input komentar hanya mengandalkan placeholder dan modal Tulis Transmisi / Buat Kru memakai `<label>` saudara tanpa `for`/id, sehingga select, input, dan textarea terbaca tanpa nama. Dipilih: setiap field membawa `aria-label` yang memakai ulang kunci dwibahasa yang sudah ada (kanal, tag, judul, isi, nama kru, motto, komentar), dan langkah smoke baru `commons-a11y` membuka kedua modal compose lalu mewajibkan semua field berlabel. Diverifikasi dengan `node --check`, `check-i18n` (1391 key), dan smoke `--room-flow` pada binary resmi v0.4.31 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Slider Lensa 4D)**: sumber #2/#7 menekankan kontrol slider butuh nama aksesibel dan nilai yang terbaca. Di Play, slider Lensa Dimensi untuk puzzle 4D+ hanya punya `<label>` saudara berisi huruf sumbu tanpa `for`/id dan `<output>` derajat yang tidak terhubung, sehingga pembaca layar mengumumkan slider tanpa nama dan tanpa nilai. Dipilih: tiap slider diberi id yang ditautkan ke label dan output, `aria-label` dari kunci `play.lens` yang sudah ada plus sumbu (mis. "Lensa Dimensi XW"), dan `aria-valuetext` derajat yang diperbarui saat input maupun sinkronisasi lensa; smoke `play-a11y` membuka `hyper-24` dan mewajibkan ketiga slider bernama serta punya nilai derajat. Diverifikasi dengan `node --check`, `check-i18n` (1391 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree (`lens sliders 3/3 labelled`).

- **2026-12-31 — tindak lanjut siklus #2/#7 (Slider Pengaturan)**: sumber #2/#7 menekankan slider perlu nama dan nilai terformat yang terbaca. Di modal Pengaturan, tiap baris range sudah punya `aria-label` tetapi `<output>` pembacaannya tidak ditautkan dan `aria-valuetext` tidak ada, sehingga pembaca layar mendengar angka mentah (`180`) alih-alih nilai yang terlihat (`180 ms`, `45%`, `1.00×`, `45°`). Dipilih: tiap slider diberi id, `aria-valuetext` dari formatter yang sama dengan tampilan dan diperbarui saat input, serta `<output for=...>` yang tertaut ke id itu; smoke `shell-lang` mewajibkan semua slider yang dirender bernama, bernilai, dan tertaut ke pembacaan yang cocok. Diverifikasi dengan `node --check`, `check-i18n` (1399 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Aksi Commons)**: sumber #2/#7 menekankan tombol ikon butuh nama aksesibel dan toggle butuh keadaan yang terbaca. Di Commons, tombol kirim chat hanya berisi ikon `send` ber-`aria-hidden` sehingga tanpa nama, tombol suka hanya membacakan angka jumlah suka tanpa status pressed, dan toggle komentar tidak menyatakan apakah utas terbuka. Dipilih: tombol kirim chat mendapat `title` + `aria-label` (`commons.chat.send`), tiap tombol suka mendapat `aria-label` (`commons.likeAria`, mis. `Like this post (3)`) + `aria-pressed`, dan tiap toggle komentar mendapat `aria-expanded`; smoke `commons-a11y` mewajibkan tombol chat bernama, semua tombol suka bernama + pressed, dan semua toggle komentar ber-expanded. Diverifikasi dengan `node --check`, `check-i18n` (1401 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Slider Replay)**: sumber #2/#7 menekankan slider perlu nama dan nilai yang bermakna. Di teater replay Play, slider posisi langkah hanya punya `aria-label` (`Posisi langkah replay`) tanpa `aria-valuetext`, sehingga pembaca layar mendengar angka mentah tanpa total. Dipilih: `stepReplay()` dan `setReplayIndex()` berbagi `syncReplaySlider()` yang mengisi `aria-valuetext` dari frasa dwibahasa `play.coachStep` yang sudah ada (`Langkah 3 dari 11` / `Step 3 of 11`); smoke `play-a11y` membuka replay dari `GET /api/me/runs` dan mewajibkan nilai `Step n of m`. Sekaligus smoke `commons-a11y` diperbaiki menunggu post action dirender sebelum diperiksa setelah run pertama menemukan race saat Commons lambat. Diverifikasi dengan `node --check`, `check-i18n` (1401 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Toggle Putar Otomatis Play)**: sumber #2/#7 menekankan toggle perlu melaporkan keadaan pressed/checked, bukan hanya mengubah kelas CSS. Di panel Play, tombol Putar Otomatis hanya menukar `.btn-soft`/`.btn-ghost`, sehingga pembaca layar mendengar label yang sama sebelum dan sesudah dan tidak tahu apakah rotasi otomatis aktif. Dipilih: `syncAutoBtn()` mengisi `aria-pressed` dari `renderer.autoRotate` saat inisialisasi dan tiap toggle; smoke `play-a11y` memeriksa boolean awal, menekan tombol untuk memastikan state berubah, lalu mengembalikannya. Diverifikasi dengan `node --check`, `check-i18n` (1401 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Tombol Putar/Jeda Replay)**: sumber #2/#7 menekankan kontrol dan nama aksesibelnya harus mengikuti bahasa pemain. Di teater replay Play, tombol transport dibangun dengan teks Inggris hard-coded (`Play`/`Pause`), sehingga pemain Indonesia melihat kontrol Inggris di tengah bar replay dan pembaca layar pun mengumumkan kata Inggris. Dipilih: dua kunci dwibahasa `play.replayPlay` (`Putar`/`Play`) dan `play.replayPause` (`Jeda`/`Pause`) dipakai di build awal, `stopReplay()`, dan `toggleReplay()`; smoke `play-a11y` membuka replay dalam mode Indonesia dan mewajibkan slider `Langkah n dari m` serta tombol berubah `Putar` → `Jeda` → `Putar`. Diverifikasi dengan `node --check`, `check-i18n` (1405 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Selisih Rekor)**: sumber #2/#7 menekankan umpan balik yang jujur dan terukur setelah tiap percobaan. Di kartu hasil Play, rekor baru disebut saat pecah, tetapi run bersih yang lebih lambat dari rekor hanya menampilkan waktunya sendiri sehingga pemain harus mengingat rekor lama atau membuka Profil untuk tahu selisihnya. Dipilih: kartu hasil kini mencetak `Rekor tetap {time} — terpaut {gap}.` / `Record stays {time} — {gap} away.` dan live region mengucapkan `Rekor tetap {time}, terpaut {gap}.`; hanya run `recorded` yang boleh menampilkannya. Kunci baru `play.recordMissed`, `play.say.recordMissed`; smoke `play-a11y` menekan Main Lagi dan memainkan solve bersih kedua yang lebih lambat, mewajibkan kartu dan live region menyebut rekor yang terlewat beserta selisihnya. Diverifikasi dengan `node --check`, `check-i18n` (1407 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Info Box Replay)**: sumber #2/#7 menekankan seluruh halaman mengikuti bahasa pemain, bukan hanya tombol utama. Di teater replay Play, panel kiri masih mencetak teks Inggris hard-coded (`Replay Run`, `Mode`, `Puzzle`) dan nilai mode mentah dari server (`free`), sehingga pemain Indonesia melihat info box Inggris di halaman yang lain sudah Indonesia. Dipilih: judul memakai `play.replayRun` (`Putar Ulang Run`/`Replay Run`), label memakai ulang `arena.col.mode` dan `arena.col.puzzle`, dan nilai mode dirender lewat peta `profile.history.mode.*` yang sudah ada (fallback ke kunci mentah hanya untuk mode tak dikenal); smoke `play-a11y` mewajibkan info box replay Indonesia menampilkan `Putar Ulang Run`, `Mode`/`Puzzle`, dan mode terjemahan bukan `free`. Diverifikasi dengan `node --check`, `check-i18n` (1408 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Tombol Salin Manajer)**: sumber #2/#7 menekankan tombol ikon butuh nama yang menjelaskan tindakannya. Di kartu *Lokasi & Data* Manajer, tiga tombol salin ikon-only berbagi `title` yang sama (`Salin`/`Copy`), sehingga pembaca layar mendengar tiga tombol identik dan tidak tahu apakah menyalin home manager, folder versi, atau direktori data pengguna. Dipilih: tiap tombol membawa `aria-label` `Salin {label}` / `Copy {label}` (`mgr.loc.copyAria`) di samping title; smoke `manager-a11y` mewajibkan setiap tombol ikon-only Manajer punya nama aksesibel yang berbeda. Diverifikasi dengan `node --check`, `check-i18n` (1409 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Log Chat Langsung)**: sumber #2/#7 menekankan perubahan dinamis perlu diumumkan lewat live region, bukan hanya terlihat di layar. Di Commons, daftar live comms adalah `<div>` polos; di room Play, daftar obrolan room juga `<div>` polos, sehingga pembaca layar tidak mendengar pesan baru dan tidak tahu itu log percakapan. Dipilih: kedua kontainer diberi label `role="log"` + `aria-live="polite"` + `aria-relevant="additions"` (`commons.chat` dan `room.chat`); smoke `commons-a11y` mewajibkan wiring log Commons dan `room-flow` mewajibkan log chat room Play. Diverifikasi dengan `node --check`, `check-i18n` (1409 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web worktree.

- **2026-12-31 — tindak lanjut siklus #2/#7 (Log Chat Tonton Langsung Arena)**:
  sumber #2/#7 menekankan perubahan dinamis perlu live region dan nama yang
  konsisten di seluruh permukaan. Modal *Tonton Langsung* Arena masih memakai
  `<div>` polos untuk daftar obrolan, padahal log Commons dan room Play sudah
  `role="log"` + `aria-live="polite"` + `aria-relevant="additions"`. Dipilih:
  kontainer `.room-chat` modal itu memakai atribut yang sama dengan label
  `room.chat` yang sudah ada (tanpa kunci baru); smoke `room-flow` membuka
  modal untuk room yang sedang balapan, mewajibkan log berlabel dengan pesan
  tampil, lalu menutupnya. Diverifikasi dengan `node --check`, `check-i18n`
  (1409 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web
  worktree.

- **2027-01-01 — siklus #8 (produk utama — Reset lensa N-dimensi)**: arahan
  owner 1 Jan menempatkan simulasi rubik ekspansif (engine N-dimensi, WebGL2,
  WASM, desktop, CLI) sebagai prioritas utama. Di Play Lab, puzzle 4D–10D
  punya lensa proyeksi yang bisa diubah lewat slider dan seret kanan, tetapi
  tidak ada cara kembali ke proyeksi netral selain reload atau menyetel tiap
  slider ke nol manual. Dipilih: tombol **Reset lensa** / **Reset lens**
  (`play.lensReset`) di header Lensa Dimensi yang hanya tampil saat puzzle
  punya bidang lensa, mengembalikan semua bidang ke 0°, membekukan drift lensa
  otomatis, dan menyinkronkan slider/output/`aria-valuetext`; smoke `play-a11y`
  menggerakkan slider pertama ke 1.57 rad lalu menekan reset dan mewajibkan
  semua slider/output/`aria-valuetext` bernilai 0 / 0°. Diverifikasi dengan
  `node --check`, `check-i18n` (1410 key), dan smoke `--room-flow` pada binary
  resmi v0.4.32 dengan web worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #9 (produk utama — Notasi konsol N-dimensi)**: arahan
  owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama. Di
  Play Lab, puzzle 4D+ masih menampilkan contoh konsol 3D `R U R' U'`, dan
  mengetik wajah polos seperti `R` gagal dengan pesan "Puzzle 4D memerlukan
  bidang rotasi", padahal pintasan keyboard sudah memilih bidang rotasi
  bawaan. Dipilih: placeholder konsol 4D+ memakai `play.consoleND`
  (`R(YZ) U(XZ)`), dan token wajah polos (`R`, `U'`, `F2`, `A`, `K`…)
  diperluas lewat `engine.defaultPlaneForFace()` sebelum `doToken()` seperti
  pintasan keyboard, sehingga `R` menjadi `R(YZ)` di papan 4D sementara
  `R(YZ)` eksplisit tetap bekerja; smoke `play-a11y` membuka `hyper-24`,
  mewajibkan placeholder menyebut `R(YZ)`, mengetik `R`, dan mewajibkan
  riwayat mencatat `R(YZ)`. Diverifikasi dengan `node --check`, `check-i18n`
  (1411 key), dan smoke `--room-flow` pada binary resmi v0.4.32 dengan web
  worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #10 (produk utama — Lensa aktif `[`/`]`)**: arahan owner
  1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama. Di Play
  Lab, pintasan `[` / `]` selalu memutar bidang lensa pertama (`XW` di 4D,
  `XV` di 5D) meskipun pemain sedang menyetel bidang lain lewat slider, dan
  `docs/PLAYING.md` menyebutnya previous/next plane. Dipilih: panel lensa
  mengingat bidang yang slider-nya difokuskan atau digerakkan
  (`activeLensKey`), `[` / `]` memutar bidang aktif itu dan kembali ke bidang
  pertama bila belum ada pilihan, label pintasan menjadi "Putar lensa dimensi
  aktif" / "Rotate the active dimensional lens", dan `docs/PLAYING.md`
  diselaraskan. Smoke `play-a11y` membuka `hyper-24`, memfokuskan bidang kedua,
  menggesernya ke 0.5 rad, menekan `]`, dan mewajibkan bidang pertama tetap 0
  sementara bidang kedua sekitar 0.7 rad. Diverifikasi dengan `node --check`,
  `check-i18n` (1411 key), dan smoke `--room-flow` pada binary resmi v0.4.32
  dengan web worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #11 (produk utama — Reset kamera WebGL2)**: arahan owner
  1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama. Setelah
  orbit, roll, atau zoom papan 3D/4D–10D tidak ada cara kembali ke pose kamera
  awal selain memuat ulang halaman, dan logika pose bawaan masih inline di
  `NdimRenderer.setPuzzle`. Dipilih: `NdimRenderer` memiliki
  `_defaultCameraPose()` dan `resetCamera()` (default per topologi dan dimensi,
  membersihkan velocity dan roll), header lensa Play Lab memiliki tombol
  **Reset kamera** / **Reset camera** (`play.cameraReset`) yang mereset kamera
  tanpa mengubah sudut lensa dan mengumumkan `play.say.cameraReset` lewat live
  region, dan `docs/PLAYING.md` menyebut kedua tombol reset; smoke `play-a11y`
  membuka `hyper-24`, menggeser bidang lensa kedua, menekan **Reset kamera**,
  dan mewajibkan pengumuman reset kamera sementara sudut lensa tetap. Kunci
  baru `play.cameraReset` dan `play.say.cameraReset`. Diverifikasi dengan
  `node --check`, `check-i18n` (1413 key), dan smoke `--room-flow` pada binary
  resmi v0.4.32 dengan web worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #12 (produk utama — Pintasan Home kamera/lensa)**: arahan
  owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama.
  Play Lab sudah punya tombol **Reset kamera** dan **Reset lensa**, tetapi
  pemain keyboard tidak punya tombol pintas untuk keduanya dan overlay pintasan
  tidak mencantumkannya. Dipilih: `Home` memanggil `resetCamera()` (mengumumkan
  `play.say.cameraReset` lewat live region dan tidak mengubah sudut lensa),
  `Shift+Home` memanggil `resetLens()` pada puzzle 4D+, overlay pintasan
  menampilkan kedua baris (`shortcuts.nav.8`, `shortcuts.nav.9`,
  `shortcuts.keys.shiftHome`), dan `docs/PLAYING.md` mendokumentasikan keduanya;
  smoke `play-a11y` mengosongkan live region, menekan `Home`, mewajibkan
  pengumuman reset kamera dengan sudut lensa tetap, lalu menekan `Shift+Home`
  dan mewajibkan semua slider lensa kembali 0. Diverifikasi dengan
  `node --check`, `check-i18n` (1416 key), dan smoke `--room-flow` pada binary
  resmi v0.4.32 dengan web worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #13 (produk utama — Penanda lensa aktif)**: arahan owner
  1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama. Setelah
  panel lensa Play Lab mengingat bidang yang slider-nya difokuskan atau
  digerakkan, `[` / `]` memutar bidang itu tetapi tidak ada penanda yang
  terlihat setelah fokus meninggalkan slider. Dipilih: baris `.lens-row` aktif
  membawa kelas `active` (label dan output cyan) serta `aria-current="true"`;
  `syncLensActive()` berjalan saat build, fokus, dan input sehingga penanda
  mengikuti bidang pilihan sementara `[` / `]` tetap memutarnya;
  `docs/PLAYING.md` menyebut lensa aktif, dan smoke `play-a11y` mewajibkan
  baris lensa kedua saja yang bertanda aktif/current setelah difokuskan dan
  diputar. Diverifikasi dengan `node --check`, `check-i18n` (1419 key), dan
  smoke `--room-flow` pada binary resmi v0.4.33 dengan salinan web tag v0.4.33
  plus perubahan penanda ini. Kategori:
  utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #14 (produk utama — Riwayat perintah konsol gerakan)**:
  arahan owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas
  utama. Konsol gerakan Play Lab menerima rangkaian token seperti
  `R(YZ) U(XZ)'`, tetapi setelah Enter mengosongkan input pemain harus mengetik
  ulang seluruh perintah untuk mengubah satu token. Dipilih: `↑` memanggil
  ulang perintah yang sudah diketik di sesi ini (tanpa menduplikasi perintah
  berurutan yang sama), `↓` maju kembali dan memulihkan draf parsial yang ada
  saat recall dimulai; overlay pintasan menampilkan baris `↑ / ↓`
  (`shortcuts.nav.10`, `shortcuts.keys.consoleHistory`) dan
  `docs/PLAYING.md` mendokumentasikannya; smoke `play-a11y` mewajibkan `↑`
  memanggil perintah 4D `R`, tetap di entri tertua, `↓` kembali ke draf, dan
  draf baru bertahan saat recall. Diverifikasi dengan `node --check`,
  `check-i18n` (1421 key), dan smoke `--room-flow` pada binary resmi v0.4.33
  dengan salinan web tag v0.4.33 plus perubahan ini. Kategori: utama (simulasi
  rubik ekspansif).
- **2027-01-01 — siklus #15 (produk utama — gulir papan 4D–10D)**: arahan owner
  1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama. Grup
  tombol **Putar Pandangan** dan pintasan `X` / `Y` / `Z` di Play Lab dibatasi
  `puzzle.dim === 3`, sehingga di hypercube pemain hanya punya tombol panah
  (yang memutar yaw/pitch tetapi tidak pernah menggulir proyeksi), padahal
  `renderer.rotateView(2, ±1)` sudah bisa. Dipilih: grup tampilan dan ketiga
  tombol pintas dibuka untuk semua hypercube, `shortcuts.nav.4` menjadi
  `Putar pandangan papan` / `Turn the board view`, `docs/PLAYING.md` menyebut
  `Z` menggulir proyeksi 4D+, dan `NdimRenderer` mempublikasikan pose kamera
  (`data-pitch` / `data-yaw` / `data-roll` di canvas) sehingga smoke `play-a11y`
  mewajibkan grup tampilan `hyper-24` berisi enam tombol, tombol **Z**
  menggulir papan ke 0.35 dan tombol pintas `Z` ke 0.70. Diverifikasi dengan
  `node --check`, `check-i18n`, dan smoke `--room-flow` pada binary v0.4.33
  dengan `web/` worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #15 (produk utama — Reset per bidang lensa)**: arahan
  owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama.
  Tombol **Reset lensa** menolkan semua bidang proyeksi sekaligus, sehingga
  mengembalikan satu bidang ke netral sambil mempertahankan bidang lain harus
  menggeser slider-nya manual atau kehilangan seluruh susunan lensa. Dipilih:
  setiap `.lens-row` membawa tombol `↺` bernama bidangnya (`Reset lensa XW` /
  `Reset lens XW`, kunci baru `play.lensResetPlane`) yang menolkan bidang itu
  saja, memperbarui output dan `aria-valuetext`, menandai bidang aktif, dan
  membiarkan bidang lain; `docs/PLAYING.md` mencantumkan tombol baris; smoke
  `play-a11y` mengisi dua bidang, menekan tombol reset baris pertama, dan
  mewajibkan bidang pertama `0°` sementara bidang kedua tetap. Diverifikasi
  dengan `node --check`, `check-i18n` (1422 key), dan smoke `--room-flow` pada
  binary resmi v0.4.34 dengan web worktree. Kategori: utama (simulasi rubik
  ekspansif).

- **2027-01-01 — siklus #16 (produk utama — Urutan scramble Play Lab)**: arahan
  owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama.
  Mengocok run bebas hanya menampilkan toast jumlah langkah, sehingga token
  scramble yang menghasilkan papan tidak bisa dibaca, disalin, atau direproduksi
  dari UI. Dipilih: panel kiri Play Lab menampilkan token scramble sesi dalam
  blok monospace di bawah **Urutan scramble** (`data-scramble="sequence"`),
  dengan tombol **Salin scramble** yang menyalin token dipisah spasi dan
  mengonfirmasi lewat toast; blok diperbarui setelah Main Lagi dan tersembunyi
  bila sesi tidak punya scramble. Kunci baru `play.scrambleSequence`,
  `play.copyScramble`, `play.scrambleCopied`; `docs/PLAYING.md` mencantumkan
  blok dan tombolnya; smoke `play-a11y` mewajibkan token yang tampil sama
  dengan scramble sesi, tombol salin punya nama aksesibel, dan urutan
  diperbarui setelah Main Lagi. Diverifikasi dengan `node --check`,
  `check-i18n` (1425 key), dan smoke `--room-flow` pada binary resmi v0.4.34
  dengan web worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #17 (produk utama — Home mereset bidang lensa yang
  difokuskan)**: arahan owner 1 Jan menempatkan simulasi rubik ekspansif
  sebagai prioritas utama. Tombol `↺` per bidang menolkan satu bidang lensa,
  tetapi pemain keyboard yang sedang menggarap slider harus meninggalkannya
  dan menekan tombol dengan penunjuk; `Home` saat slider difokuskan tidak
  melakukan hal berguna. Dipilih: pada slider lensa 4D+, `Home` menolkan bidang
  slider itu (memperbarui nilai, output, dan `aria-valuetext` meski sedang
  difokuskan) dan `Shift+Home` mereset semua bidang lensa dari dalam slider;
  di luar input, `Home` / `Shift+Home` tetap mereset kamera / semua bidang.
  `docs/PLAYING.md` mendokumentasikan keduanya; smoke `play-a11y` mengisi dua
  bidang, memfokuskan slider kedua, menekan `Home`, dan mewajibkan bidang kedua
  `0°` sementara bidang pertama tetap `0.4`. Diverifikasi dengan `node --check`,
  `check-i18n` (1425 key), dan smoke `--room-flow` pada binary resmi v0.4.35
  dengan web worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #18 (produk utama — pengumuman reset lensa lewat live
  region)**: arahan owner 1 Jan menempatkan simulasi rubik ekspansif sebagai
  prioritas utama. Play Lab mengumumkan reset kamera lewat live region, tetapi
  **Reset lensa**, tombol `↺` per bidang, dan `Home` pada slider lensa mengubah
  proyeksi tanpa suara bagi pembaca layar. Dipilih: `resetLens()` mengumumkan
  `Semua lensa dimensi direset.` / `All dimensional lenses reset.` dan
  `resetLensPlane()` mengumumkan `Lensa XW direset.` / `Lens XW reset.` dengan
  nama bidang (kunci `play.say.lensReset`, `play.say.lensResetPlane`);
  `docs/PLAYING.md` menyebut reset lensa dan reset kamera diumumkan lewat live
  region; smoke `play-a11y` mewajibkan live region menyebut reset global, reset
  bidang lewat tombol, dan reset bidang lewat `Home` pada slider yang
  difokuskan. Diverifikasi dengan `node --check`, `check-i18n` (1427 key), dan
  smoke `--room-flow` pada binary resmi v0.4.35 dengan web worktree. Kategori:
  utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #19 (produk utama — `[` / `]` saat slider lensa
  difokuskan)**: arahan owner 1 Jan menempatkan simulasi rubik ekspansif
  sebagai prioritas utama. Pintasan `[` / `]` hanya memutar bidang lensa aktif
  saat fokus di luar input; pemain keyboard yang sedang bekerja di slider lensa
  harus mem-blur slider dulu. Dipilih: slider lensa 4D+ yang difokuskan
  menangani `[` / `]` sendiri, memutar bidang itu ±0,2 rad dan memaksa sinkron
  nilai, output, serta `aria-valuetext` meski sedang difokuskan; di luar input
  perilakunya tetap. `docs/PLAYING.md` menyebut tombol bekerja saat slider
  difokuskan; smoke `play-a11y` mengisi dua bidang, memfokuskan slider kedua,
  menekan `[`, dan mewajibkan bidang kedua sekitar 0,5 rad (`29°`) sementara
  bidang pertama tetap `0.4`. Diverifikasi dengan `node --check`, `check-i18n`
  (1427 key), dan smoke `--room-flow` pada binary resmi v0.4.35 dengan web
  worktree. Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #20 (produk utama — Salin riwayat gerakan)**: arahan
  owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas utama.
  Panel riwayat menampilkan gerakan sebagai chip, tetapi tidak ada cara
  menyalin urutan token kanonik untuk dibagikan atau direproduksi. Dipilih:
  tombol **Salin riwayat** / **Copy history** di samping judul riwayat
  (`play.historyCopy`), nonaktif sampai sesi punya gerakan; saat diklik
  menyalin token kanonik dipisah spasi dan mengonfirmasi lewat toast
  (`play.historyCopied`, memakai `play.copyFailed` / `play.manualCopy`);
  `docs/PLAYING.md` mencantumkan tombolnya; smoke `play-a11y` mewajibkan
  tombol bernama aktif setelah run bersih pertama dengan chip gerakan
  dirender. Diverifikasi dengan `node --check`, `check-i18n` (1429 key), dan
  smoke `--room-flow` pada binary resmi v0.4.36 dengan web worktree. Kategori:
  utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #21 (produk utama — Panduan Dimensi N untuk 4D+)**:
  arahan owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas
  utama. Sumber #11 menunjukkan pemain 4D berhenti karena tidak ada penjelasan
  kontrol, dan solver RUBHYSANT memang tidak mencakup dunia 4D+ — jadi halaman
  **Panduan ND** kini ada di Play Lab untuk `puzzle.dim >= 4`: satu modal
  (`data-guide="nd"`, dibuka dari tombol `Panduan ND` / `ND guide` dengan nama
  aksesibel `Panduan dimensi N`) yang menjelaskan wajah & bidang (`A`/`K`,
  `R(YZ)`), lensa & proyeksi (Shift + seret, **Reset lensa**), putaran pandangan
  (panah, `X`/`Y`/`Z`, `Home`) dan konsol berulang (sumber #12), semuanya
  dwibahasa. Smoke `play-a11y` mewajibkan tombol itu ada di halaman `hyper-24`,
  membuka 4 grup / 10 baris dan menutup dengan Escape. Diverifikasi dengan
  `node --check`, `check-i18n` (1440 key), `cargo test` (23 core, 81 server) dan
  smoke `--routes play --room-flow`, plus catatan siklus di `docs/LOOP.md`.
  Kategori: utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #22 (produk utama — token konsol huruf kecil)**:
  arahan owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas
  utama. Konsol Play Lab menolak notasi huruf kecil (`r`, `r(yz)'`, `rw`,
  `xy@z=2-`) padahal pemain mengetik gerakan manual di keyboard ponsel yang
  mulai huruf kecil; parser hanya menerima huruf wajah dan bidang kapital.
  Dipilih: token yang diketik dinormalkan sebelum diurai — huruf wajah/sumbu
  di depan menjadi kapital, huruf bidang di dalam `(...)` dan token kanonik
  ber-`@` menjadi kapital, sedangkan sufiks lebar `w` 3D tetap huruf kecil.
  `docs/PLAYING.md` mendokumentasikan entri tidak peka huruf besar/kecil;
  smoke `play-a11y` mengetik `r` dan `r(yz)` di konsol 4D dan mewajibkan
  masing-masing menambah gerakan `R(YZ)` di riwayat. Diverifikasi dengan
  `node --check`, `check-i18n` (1451 key), dan smoke `--room-flow` pada binary
  resmi v0.4.36 dengan web worktree. Kategori: utama (simulasi rubik
  ekspansif).

- **2027-01-01 — siklus #23 (produk utama — token pandangan konsol di semua
  hypercube)**: arahan owner 1 Jan menempatkan simulasi rubik ekspansif
  sebagai prioritas utama. Di papan 4D–10D tombol pandangan dan tombol `X` /
  `Y` / `Z` sudah memutar proyeksi, tetapi mengetik `z` atau `X` di konsol
  gerakan tidak: cabang token pandangan konsol masih dibatasi ke 3D, dan huruf
  pandangan kapital jatuh ke parser gerakan sebagai wajah tak dikenal.
  Dipilih: konsol memutar pandangan dengan `x` / `y` / `z` di semua hypercube
  (opsional `'` untuk arah berlawanan atau `2` untuk putaran ganda, huruf
  besar/kecil sama), tanpa menambah chip di riwayat gerakan. `docs/PLAYING.md`
  mendokumentasikannya; smoke `play-a11y` mengetik `z` dan `Z` di konsol 4D
  dan mewajibkan roll bertambah 0,35 masing-masing tanpa chip riwayat baru.
  Diverifikasi dengan `node --check`, `check-i18n` (1454 key), dan smoke
  `--room-flow` pada binary resmi v0.4.37 dengan web worktree. Kategori:
  utama (simulasi rubik ekspansif).

- **2027-01-01 — siklus #24 (produk utama — chip riwayat mundur ke gerakan)**:
  arahan owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas
  utama. Panel riwayat menampilkan gerakan sebagai chip, tetapi satu-satunya
  jalan kembali adalah Undo satu per satu, sehingga kesalahan lima gerakan di
  tengah algoritma berarti menekan Ctrl+Z lima kali. Dipilih: setiap chip
  menjadi tombol (klik, ketuk, atau Enter/Spasi) yang memundurkan papan ke
  gerakan itu, mendorong semua gerakan setelahnya ke tumpukan redo sehingga
  Ctrl+Y / Ctrl+Shift+Z memutarnya kembali, menyinkronkan progres room dan log
  move-stream, dan mengumumkan `Kembali ke gerakan N.` / `Rewound to move N.`
  lewat live region. Kunci dwibahasa baru `play.rewindAria`,
  `play.say.rewind`; `docs/PLAYING.md` mendokumentasikannya; smoke `play-a11y`
  mengklik chip pertama pada run konsol 4D dan mewajibkan satu chip tersisa,
  pengumuman mundur, serta Ctrl+Y memulihkan gerakan berikutnya. Diverifikasi
  dengan `node --check`, `check-i18n` (1469 key), dan smoke `--room-flow` pada
  binary resmi v0.4.38 dengan web worktree. Kategori: utama (simulasi rubik
  ekspansif).

- **2027-01-02 — siklus #25 (insight — makro/algoritma tersimpan)**:
  arahan owner 1 Jan menempatkan simulasi rubik ekspansif sebagai prioritas
  utama. Sumber bertanggal:
  **Hypercubing — Software** (https://hypercubing.xyz/software/, diakses
  2027-01-02) merekomendasikan Hyperspeedcube untuk memulai, lalu menulis
  eksplisit: *"If you want macro support (recorded sequences of moves) or other
  4D puzzles, Magic Cube 4D is a good option"* — makro adalah pembeda utama
  antara dua simulator 4D terdepan; **MC4D Macros**
  (https://superliminal.com/cube/macros.html) menjelaskan alasannya: puzzle
  rubik 4D diselesaikan dengan *"repeated use of a few short sequences of
  moves (called algorithms)"* dan makro mengambil alih kebosanan mengetik ulang
  urutan itu; **Hyperspeedcube** (https://ajfarkas.dev/projects/hyperspeedcube/)
  menonjolkan kontrol keyboard/papan penuh tetapi tidak punya makro. Tren
  platform cubing 2026 (SpeedcubeQuest changelog 2026-11-07
  https://speedcube.quest/change-log — "personal alg sheet", penyimpanan status
  belajar per kasus; inphner https://github.com/imInph/inphner — "your own
  custom cases", "personal alg sheet") menunjukkan hal yang sama: pemain
  menyimpan algoritma mereka sendiri.
- **Temuan**: RUBHYSANT hanya punya grup **Macro 3×3** hard-coded (Sexy, Sune,
  T-perm, Superflip) yang khusus 3D — di papan 4D–10D, tempat setiap
  penyelesaian adalah rangkaian algoritma karangan pemain sendiri, tidak ada
  cara menyimpan satu pun; pemain harus mengetik ulang urutannya dari ingatan
  setiap kali.
- **Kebutuhan nyata**: pemain 4D+ butuh perpustakaan algoritma pribadi —
  menyimpan urutan yang baru saja dimainkan, memutarnya lagi dengan satu ketuk,
  dan menghapusnya.
- **Dipilih (siklus ini)**: kartu **Algoritma Saya / My Algorithms** di panel
  kanan Play Lab — nama + **Simpan algoritma** (mengambil urutan yang baru saja
  dijalankan konsol, atau seluruh riwayat bila konsol belum dipakai), daftar
  chip yang memutar ulang urutan lewat jalur gerakan yang sama (`doMacro`,
  gerakan biasa — di-stream dan di-pace seperti gerakan lain, tidak ada yang
  ditandai), tombol hapus, semuanya disimpan per papan di perangkat pemain
  (`localStorage`, kunci `rubhysant_algs_v1`). Smoke `play-a11y` mengetik
  algoritma dua langkah di konsol 4D, menyimpannya dengan nama, memutarnya
  ulang dari daftar (+2 gerakan) dan menghapusnya. Kategori: utama (simulasi
  rubik ekspansif).

- **2027-01-02 — siklus #25b (konsistensi waktu kartu hasil ↔ ringkasan
  bersama)**: saat memverifikasi siklus di atas, smoke `play-a11y` gagal pada
  pemeriksaan `Share on the result card`: kartu hasil menampilkan `5.03 TPS`
  sedangkan teks yang disalin berbunyi `2.09s · 11 langkah · 5.25 TPS`.
  Penyebabnya nyata di kode: kartu hasil memakai waktu yang **disimpan server**
  (`res.run.time_ms`, komentar di `submitRun` bahkan menyebut "One clock on the
  card"), sedangkan `share()` memakai stopwatch halaman sendiri (`finalMs`),
  sehingga angka yang dibagikan bisa berbeda beberapa puluh milidetik dari yang
  dilihat pemain. Dipilih: satu angka (`resultMs`) dipakai kartu, pengumuman
  hasil, dan ringkasan **Bagikan**; smoke kini juga mewajibkan waktu di teks
  yang disalin sama dengan chip waktu kartu. Kategori: utama.
