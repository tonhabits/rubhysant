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

## Implikasi & roadmap untuk RUBHYSANT

| Kebutuhan nyata | Kondisi RUBHYSANT (2026-12-30) | Peluang |
|---|---|---|
| Papan terbaca pembaca layar | Kanvas WebGL + telemetri angka; belum ada pengumuman langkah/status | **Siklus ini**: live region aria + tombol "Baca papan" di Play |
| Belajar bertahap / coach | Ada Solver dan Ladder, belum ada mode latihan langkah demi langkah | Mode coach/tutorial interaktif untuk 3D/4D |
| Variasi puzzle & event komunitas | Katalog 2D–10D + event komunitas buatan pengguna | Event resmi baru mengikuti sinyal WCA (mis. varian 3D kecil) |
| Tantangan harian adil & transparan | Daily board UTC + aturan hadiah terdokumentasi | Ringkasan aturan/streak yang jujur di UI dan API |
| LiveOps & leaderboard hidup | Event komunitas, room race, season | Kalender event/season rutin dan notifikasi yang tidak mengganggu |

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
