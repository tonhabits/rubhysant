# RUBHYSANT — Riset Kualitas Bermain Rubik (Sprint Q3, 1 Jan 2027)

Riset ini menjawab arahan owner 1 Jan 2027 15:38 UTC: bermain rubik harus
terasa seperti rubik sungguhan. Sumber dibaca dan ditonton untuk menangkap apa
yang membuat aplikasi rubik terasa nyata, bukan sekadar kumpulan tombol.

## 1. WCA Regulations — inspeksi 15 detik dan penalti
- **Sumber**: WCA Regulations (April 2026), Art. A3/A4 —
  https://regulations.worldcubeassociation.org/wca-regulations.pdf (diakses 1 Jan 2027).
- **Temuan**: setiap attempt punya inspeksi maksimal 15 detik; melewati 15 detik
  memberi penalti +2 detik, melewati 17 detik DNF; judge memanggil "8 seconds"
  dan "12 seconds"; timer mulai saat pemain mulai solve.
- **Kebutuhan nyata**: timer inspeksi 15 detik yang terlihat, suara/teks
  pengingat, dan waktu solve yang jujur memasukkan penalti. Tanpa itu latihan
  tidak terasa seperti pertandingan.
- **Tindak lanjut (siklus 85)**: HUD menampilkan chip `8 detik` / `8 seconds`
  saat 7 detik tersisa (8 detik berlalu) dan `12 detik` / `12 seconds` saat
  3 detik tersisa (12 detik berlalu), diumumkan lewat live region dan hilang
  saat solve dimulai, reset, atau waktu habis — panggilan judge WCA A3b kini
  terasa nyata, bukan hanya penalti +2 detik di ujung.

## 2. csTimer — timer, TPS, scramble, keyboard
- **Sumber**: csTimer — https://cstimer.net/ (diakses 1 Jan 2027); pembanding
  fitur PowerCubers vs csTimer —
  https://powercubers.com/compare/cstimer (diakses 1 Jan 2027).
- **Temuan**: csTimer mendukung WCA inspection, timing 1 ms, hold Space sampai
  hijau lalu lepas, statistik rata-rata, input keyboard untuk gerakan, scramble
  WCA, dan tampilan waktu/move count. Pemain serius mengukur TPS (turn per
  second) dan melihat move count di samping timer.
- **Kebutuhan nyata**: timer harus mulai dari gerakan pertama, berhenti saat
  papan terpecahkan, dan HUD menampilkan move count + TPS. Inspeksi harus
  terpisah dari waktu solve.

## 3. Grubiks — kubus 3D yang langsung terasa bisa disentuh
- **Sumber**: Grubiks 3×3 — https://www.grubiks.com/puzzles/rubiks-cube-3x3x3/
  dan solver — https://www.grubiks.com/solvers/rubiks-cube-3x3x3/ (diakses 1 Jan 2027).
- **Temuan**: pemain memutar kubus dengan drag/swipe, mengetuk tile untuk
  memilih warna, dan melihat langkah solver satu per satu; instruksi menekankan
  "drag or swipe the cube to rotate it" dan "tap the tiles".
- **Kebutuhan nyata**: pointer harus menjadi kontrol utama: hover menyorot
  lapisan yang akan berputar, drag memutar lapisan mengikuti jari/pointer, dan
  gerakan mendarat di 90° tanpa patah.

## 4. CubeSkills / J Perm — cara orang benar-benar memutar kubus
- **Sumber**: J Perm, "Rubik's Cube: Finger Tricks Tutorial (Beginner to
  Advanced)" — https://youtube.com/watch?v=wLuVF9Dk3AQ (diakses 1 Jan 2027);
  J Perm beginner method — https://youtube.com/embed/7Ron6MN45LY (diakses 1 Jan 2027).
- **Temuan**: pemain memegang kubus dengan satu tangan dan memutar lapisan
  dengan jari; gerakan penting adalah rotasi lapisan 90° yang bersih, bukan
  seluruh kubus berputar. Algoritma diajarkan sebagai urutan gerakan pendek yang
  dapat diulang (`R U R' U'`), dan pemain butuh notasi yang konsisten untuk
  mencatat/mengulang.
- **Kebutuhan nyata**: animasi harus memutar **lapisan yang benar** (bukan
  seluruh kubus), mendukung antrean gerakan cepat, notasi/console, undo/redo,
  dan rotasi kamera terpisah dari rotasi lapisan.

## 5. Twisty Timer / cube-timer — pengalaman latihan yang fokus
- **Sumber**: cube-timer (open source) — https://github.com/puseca25/cube-timer
  (diakses 1 Jan 2027); TwistyCube About — https://twistycube.com/about/
  (diakses 1 Jan 2027).
- **Temuan**: aplikasi yang terasa serius menampilkan scramble jelas, inspeksi
  15 detik, timer besar, statistik, dan mode belajar; pengguna mengharapkan
  keyboard penuh (Space untuk mulai, Esc batal) dan kontrol yang tidak membuat
  mereka keluar dari alur bermain.
- **Kebutuhan nyata**: onboarding singkat + petunjuk visual di kanvas, kontrol
  keyboard lengkap, dan pengaturan aksesibilitas (colorblind, reduced motion,
  target sentuh besar) yang benar-benar mengubah pengalaman.
- **Tindak lanjut (siklus 88)**: Esc kini membatalkan inspeksi yang sedang
  berjalan — hitung mundur berhenti, timer kembali 0.00s, callout/penalti
  dibersihkan, tombol inspeksi aktif lagi, dan live region mengumumkan
  pembatalan; memulai lagi menjalankan alur 15 detik normal.
- **Tindak lanjut (siklus 89)**: pembatalan inspeksi tidak lagi hanya untuk
  keyboard — selama hitung mundur berjalan, baris Actions menampilkan tombol
  **Batalkan inspeksi** / **Cancel inspection** (`data-inspection-cancel`) yang
  bisa disentuh, dan `I` memulai atau membatalkan inspeksi; modal pintasan
  mencantumkan tombol dan `I`/Esc. Smoke mengklik tombol untuk batal, memulai
  lagi dengan `I`, membatalkan dengan Esc, lalu tetap menuntut alur 15 detik
  penuh dengan panggilan 8/12 detik.
- **Tindak lanjut (siklus 90)**: panel riwayat tidak lagi diam-diam memotong
  solve panjang di 40 gerakan terakhir — saat gerakan lebih dari 40, tombol
  **Tampilkan semua (N)** / **Show all (N)** (`data-history-more`,
  `aria-expanded`) membentangkan semua chip dan berubah menjadi **Ringkas 40
  terakhir** / **Show last 40**; tombol tersembunyi saat ≤40 gerakan dan setelah
  Reset. Smoke memainkan 43 gerakan di 2×2 dan memeriksa semuanya.

## Keputusan sprint Q3 (bukti ada di docs/QUALITY.md)
1. Hover/pick sticker menyorot lapisan + panah arah; drag memutar lapisan
   mengikuti pointer dan snap 90° dengan easing 150 ms (renderer.js, play.js).
2. Animasi diperbaiki menjadi rotasi lapisan saja dengan warna yang benar;
   antrean gerakan menjaga gerakan cepat tidak saling menimpa.
3. Timer inspeksi 15 detik + penalti +2 detik, TPS di HUD, dan bevel/shading
   stiker untuk kesan kubus fisik.
4. Bukti visual: screenshot, GIF/APNG, dan klip pendek di `docs/assets/`
   ditampilkan langsung di README.

## 6. Notasi WCA 3×3 — Rw dan M/E/S adalah kosakata pemain
- **Sumber**: J Perm, "Rubik's Cube: Finger Tricks Tutorial" dan panduan
  notasi WCA (diakses 1 Jan 2027); `docs/PLAYING.md` sendiri mencantumkan
  `Rw`, `M/E/S` untuk kubus besar.
- **Temuan**: pemain 3×3 menulis `Rw` (dua lapis kanan) dan `M`/`E`/`S`
  (irisan tengah) sebagai notasi sehari-hari, terutama untuk algoritma
  edge-only seperti H-perm (`M2 U M2 U2 M2 U M2`). Menolak token itu di 3×3
  membuat konsol terasa bukan rubik sungguhan, padahal pusat 3×3 tetap di
  tempat pada gerakan irisan.
- **Kebutuhan nyata**: dukung `Rw` dan `M/E/S` pada 3×3 dengan center tetap,
  tampilkan di palet dan pintasan keyboard, dan samakan parser Rust + JS agar
  riwayat yang diketik ulang atau dialirkan ke server diterima.

## 7. Statistik latihan lintas sesi — angka yang membuat latihan terasa maju
- **Sumber**: csTimer — https://cstimer.net/ dan cube-timer —
  https://github.com/puseca25/cube-timer (diakses 1 Jan 2027); temuan yang
  sama dengan bagian 2 dan 5.
- **Temuan**: pemain tidak hanya butuh satu rekor; mereka melihat rata-rata
  bergulir (ao5), TPS, dan grafik waktu terakhir untuk tahu apakah latihan
  sedang membaik. Daftar percobaan mentah tanpa agregasi tidak menjawab
  pertanyaan itu.
- **Kebutuhan nyata**: Profil mengelompokkan percobaan per puzzle dengan
  terbaik, rata-rata 5 terakhir, TPS, tren vs 5 sebelumnya, dan sparkline 12
  percobaan terakhir; latihan (bukan hanya rekor) ikut dihitung.

## 8. Manipulasi langsung 4D+ — hover dan seret adalah bahasa pemain hypercube
- **Sumber**: MagicCube4D FAQ — https://superliminal.com/cube/faq.html ;
  MagicCube4D port modern (Kyle Cranmer) —
  https://theoryandpractice.org/cube4d/hypercube/ ; CubeSimulator 4D —
  https://cubesimulator.com/4d-rubiks-cube/ ; Hyperspeedcube —
  https://ajfarkas.dev/projects/hyperspeedcube/ (diakses 2 Jan 2027).
- **Temuan**: di MagicCube4D, "stiker" 4D adalah kotak 3D dan satu wajah 4D
  punya 24 orientasi putar (bukan 4 seperti 3D), sehingga satu wajah punya
  beberapa bidang rotasi yang sah. Port modern MagicCube4D menyorot stiker
  yang di-hover; CubeSimulator 4D menulis "Drag any sticker toward where it
  should go — its cell turns so the sticker follows your drag"; Hyperspeedcube
  menonjolkan kontrol mouse/keyboard yang dapat dikustomisasi.
- **Kebutuhan nyata**: RUBHYSANT sudah punya hover/seret di 3D tetapi mengunci
  pemilihan stiker dan bidang ke `dim === 3`, sehingga pemain 4D–10D hanya
  bisa menekan tombol atau mengetik konsol. Hover harus menyorot seluruh
  lapisan sel dan panah bidang, dan arah seret harus memilih bidang rotasi
  yang tangent proyeksinya paling sejajar dengan pointer — bukan bidang tetap
  yang bisa edge-on.

## 9. Notasi scramble yang dibaca pemain — bukan token internal
- **Sumber**: csTimer — https://cstimer.net/ (diakses 2 Jan 2027); WCA
  Regulations Art. 4 (scramble memakai notasi baku) —
  https://regulations.worldcubeassociation.org/wca-regulations.pdf (diakses
  2 Jan 2027); bagian 6 mencatat kosakata WCA `Rw`/`M/E/S`.
- **Temuan**: timer dan pembangkit scramble menampilkan urutan dalam notasi
  baku yang bisa dibaca dan diketik pemain (`R U R' U'`, `Rw`, `M`), dan
  tombol salin menyalin teks yang sama; token internal seperti `YZ@X=2+`
  tidak punya arti bagi pemain dan tidak bisa ditempel ke konsol atau
  dibagikan ke teman.
- **Kebutuhan nyata**: panel kiri Play Lab dan tombol **Salin scramble** harus
  memakai notasi ramah yang sama dengan riwayat/konsol (`R`, `R'`,
  `R(YZ)`, `M`, `U(XW)`), sementara papan dan stream room tetap memakai token
  kanonik server. Mosaik mempertahankan token kanonik `B(0,0)+` karena label
  ringkasnya (`B00+`) tidak bisa di-parse balik. Hal yang sama berlaku untuk
  **Salin riwayat**: chip riwayat menampilkan notasi pemain, jadi tombol salin
  harus menyalin teks yang terlihat, bukan token internal.

## 10. Berbagi hasil run — angka yang layak dibagikan
- **Sumber**: Speedsolving Timer announcement —
  https://speedsolving.com/threads/new-speedsolving-timer.97451 (diakses 2 Jan
  2027); csTimer confirm time tool via cubingcontent —
  https://cubingcontent.com/2023/03/14/cstimer (diakses 2 Jan 2027).
- **Temuan**: timer komunitas menampilkan hasil di profil publik/privat dan
  alat `confirm time` menyalin waktu, DNF/+2, dan komentar; pemain berbagi
  hasil bukan hanya tautan aplikasi, tetapi angka waktu, jumlah langkah, dan
  konteks puzzle. Hasil yang bisa ditempel ke chat/forum membuat latihan
  terasa tercatat dan mengundang pemain lain.
- **Kebutuhan nyata**: tombol **Bagikan / Share** harus menyalin ringkasan
  hasil setelah solve (nama puzzle, dimensi/ukuran, waktu, langkah, TPS,
  tautan) dan menandai run yang dibantu solver; kartu hasil perlu chip TPS
  agar angka yang dibagikan terlihat di layar. Sebelum solve, tombol tetap
  menyalin tautan papan.

## 11. Algoritma membawa papan asalnya
- **Sumber**: Hypercubing — Software, https://hypercubing.xyz/software/ (diakses
  2 Jan 2027); macro dan urutan yang dipakai komunitas hypercube ditulis untuk
  papan/dimensi tertentu.
- **Temuan**: salinan algoritma tanpa nama papan (`R(YZ) U(XZ)'`) tidak bisa
  dibedakan milik 3×3 atau 2⁴; menempelkannya di papan yang salah gagal atau
  memutar gerakan lain.
- **Kebutuhan nyata**: teks salinan membawa tag papan sebagai komentar konsol
  (`R(YZ) U(XZ)'  # hyper-24`), konsol memverifikasi tag sebelum memutar dan
  menolak papan salah dengan pesan yang menyebut papannya; urutan polos tetap
  diterima.
- **Tindak lanjut (siklus 94)**: tag papan ditambahkan pada salinan algoritma
  dan divalidasi di konsol (Enter) serta jalur **Simpan algoritma**
  (`boardTagError()` bersama; `consoleTokensNow()` mengosongkan hasil untuk tag
  asing); smoke membuktikan round-trip 4D, penolakan Enter dan penolakan simpan.
