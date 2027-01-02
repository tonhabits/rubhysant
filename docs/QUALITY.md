# RUBHYSANT — Checklist Kualitas Pengalaman Inti

Checklist ini adalah kontrak kualitas produk utama RUBHYSANT (simulasi rubik
ekspansif: engine N-dimensi, WebGL2, WASM, desktop, CLI). Setiap siklus loop
wajib menutup **≥1 item material** dengan bukti (tes otomatis, screenshot, GIF,
atau rekaman di `docs/assets/`), bukan kosmetik. Standar pembanding berasal dari
riset domain di `docs/INSIGHTS-Q3.md`.

## A. Interaksi inti (terasa seperti rubik sungguhan)
- [x] **A1. Hover/pick sticker menyorot lapisan + panah arah** — `renderer.js`
  (`_hoverAt`, `_turnInfo`, `_publishHover`) menyorot seluruh sticker pada
  lapisan yang akan berputar dan menggambar panah di `turn-hint` (`play.js`,
  CSS `.turn-hint`). Bukti: smoke `hover layer + arrow`.
- [x] **A2. Drag-to-turn mengikuti pointer** — menyeret sticker 3D memutar
  lapisan secara langsung sesuai proyeksi pointer (`dragTurnState`), bukan
  menunggu klik tombol. Bukti: smoke `drag turn follows pointer + snaps 90°`.
- [x] **A3. Snap 90° + easing 150 ms tanpa stutter** — lepas drag membulatkan
  sudut ke kelipatan 90° lalu menganimasikan sisa sudut dengan easing cubic
  150 ms (`animateMove` `fromAngle`), dan antrean `queue` menjaga gerakan
  beruntun. Bukti: smoke `drag turn` + `animation queue`.
- [x] **A4. Animasi hanya memutar lapisan yang benar** — `_maskForMove` dan
  render quads/billboards/surface memutar hanya sticker lapisan, dengan warna
  lama terbawa sampai akhir (`animState[prev]`). Bukti: smoke `layer-only
  animation` + unit deterministik.
- [x] **A5. Bevel + stiker rounded + shading** — shader stiker memberi bevel
  gelap, lip terang, sheen, dan bayangan arah cahaya; pelat inti gelap di
  belakang stiker 3D. Bukti: screenshot `docs/assets/play-webgl2.png` dan GIF.
- [x] **A6. Kamera orbit dengan inertia** — drag latar memutar kamera dengan
  inersia dan `Home` mengembalikan pose; drag stiker tidak mengganggu orbit.
- [x] **A7. Notasi + keyboard penuh** — U/D/L/R/F/B (+Shift = prime), M/E/S
  pada kubus ganjil ≥ 3×3, W+face untuk wide termasuk 3×3 (center tetap),
  x/y/z rotasi kamera, panah orbit, `[`/`]` lensa 4D+, Ctrl+Z/Ctrl+Y, console
  dengan grup berulang.
- [x] **A8. Scramble, timer inspeksi 15 dtk, timer solve, move count, TPS,
  undo/redo** — tombol `Inspeksi 15 dtk` menjalankan hitung mundur 15 detik
  dengan penalti +2 detik bila terlewat; timer solve mulai pada gerakan
  pertama; HUD menampilkan langkah dan TPS; undo/redo dan rewind chip riwayat.
  Bukti: smoke `inspection countdown + penalty + TPS`.
- [x] **A9. Scramble ditampilkan dalam notasi pemain** — panel kiri dan
  tombol **Salin scramble** menampilkan label ramah (`R`, `R'`, `R(YZ)`,
  `U(XW)`) yang sama dengan riwayat/konsol, bukan token kanonik `@`; mosaik
  tetap memakai token kanonik `B(0,0)+` yang round-trip. Bukti: smoke
  `scramble sequence N friendly labels + copy` dan `4D scramble N plane
  labels` (assert tidak ada `@` pada teks scramble 3D/4D).

- [x] **A10. Salin riwayat dalam notasi pemain** — tombol **Salin riwayat** /
  **Copy history** menyalin label ramah yang sama dengan chip riwayat (`R`,
  `R'`, `R(YZ)`, `M`, `U(XW)`), bukan token kanonik `@`; chip riwayat
  menormalkan token kanonik solver/konsol menjadi label ramah dan pengumuman
  gerakan memakai label yang sama; mosaik tetap kanonik. Bukti: smoke
  `history copy friendly labels + N chips` dan `4D history copy … plane label`
  (clipboard sama dengan chip, tanpa `@`).
- [x] **A11. Algoritma sendiri bisa disimpan dan diputar ulang** — panel kanan
  Play Lab punya kartu **Algoritma Saya / My Algorithms**: urutan yang baru saja
  dijalankan konsol (atau seluruh riwayat bila konsol belum dipakai) disimpan
  dengan nama, diputar ulang lewat jalur gerakan yang sama (`doMacro` — gerakan
  biasa, di-stream dan di-pace, tidak ada yang ditandai), dan bisa dihapus;
  disimpan per papan di perangkat pemain (`localStorage`
  `rubhysant_algs_v1`, maksimal 12). Bukti: smoke `4D algorithm saved,
  replayed (+2 moves), copied and deleted`.
- [x] **A13. Algoritma tersimpan bisa dibawa keluar** — pustaka algoritma hanya
  hidup di satu perangkat dan satu papan, jadi tiap chip punya tombol `⧉`
  (**Salin algoritma** / **Copy algorithm**) yang menulis urutannya dalam
  notasi pemain yang sama dengan konsol (`R(YZ) U(XZ)'`, tanpa token kanonik
  `@`); menempelkannya kembali ke konsol memutar gerakan yang sama, sehingga
  algoritma bisa dibawa ke mesin lain atau pemain lain (dan konsol adalah
  jalur masuk untuk urutan kiriman orang lain). Bukti: smoke `4D algorithm
  copied (R(YZ) U(XZ)') and pasted back (+2 moves)`.
- [x] **A12. Satu jam untuk kartu hasil dan ringkasan bersama** — kartu hasil
  memakai waktu yang disimpan server (`res.run.time_ms`), dan teks **Bagikan**
  kini memakai angka yang sama (`resultMs`), bukan stopwatch halaman sendiri;
  sebelumnya kartu menampilkan `5.03 TPS` sementara teks yang disalin berbunyi
  `2.09s … 5.25 TPS`. Bukti: smoke `result card N.NN TPS + share summary`
  mewajibkan waktu dan TPS di teks salinan sama dengan chip kartu.

## B. Aksesibilitas
- [x] **B1. Colorblind palette** — pengaturan `colorblind` memakai palet
  Okabe–Ito (`COLORBLIND_PALETTE`) untuk semua sticker.
- [x] **B2. Reduced motion** — `prefers-reduced-motion` dan toggle pengaturan
  mematikan auto-rotate serta animasi (durasi 0).
- [x] **B3. Target sentuh besar** — pada pointer kasar (`@media (pointer:
  coarse)`) tombol aksi, gerakan, grup, filter, chip riwayat, swatch kulit
  dan tombol lensa mendapat ukuran minimum 44×44 px (`web/css/app.css`).
  Bukti: Chromium 390×844 dengan emulasi sentuh (`(pointer: coarse)`
  cocok) menunjukkan tombol aksi/HUD/gerakan/grup/filter/riwayat/lensa
  44×44 px (`.skin-dot` 44×44 px, `.lens-reset` 44×44 px).
- [x] **B4. Label ARIA + live region** — kanvas berlabel, tombol gerakan
  bernama, status papan diumumkan lewat `role="status"`, hasil/penalti
  inspeksi diumumkan.
- [x] **B5. Onboarding interaktif "cara bermain"** — tur 4 langkah
  (`tour.*`) menyorot papan, kamera/keyboard, konsol/petunjuk dan timer
  inspeksi pada elemen nyata; terbuka otomatis sekali saat pertama membuka
  Play Lab, tombol **Cara bermain** membukanya lagi, Langkah/Lewati/Esc
  menutupnya, dan status tersimpan di `rubhysant_play_tour_v1`. Bukti:
  smoke `how-to-play guide 4 steps + targets + reopen/Esc`.

## C. Pengalaman belajar dan bermain
- [x] **C1. Hint terverifikasi** — langkah/pasangan/rencana 3 langkah yang
  menambah wajah sewarna, tombol `Putar N`, dan laporan hasil rencana.
- [x] **C2. Rewind riwayat** — chip riwayat mengembalikan papan ke langkah
  tersebut, Ctrl+Y memutar ulang.
- [x] **C3. Rekor pribadi + selisih** — target rekor di HUD, hasil rekor baru
  atau "terpaut X" yang diucapkan dan tampil di kartu hasil.
- [x] **C4. Onboarding terpandu untuk pemain pertama** — panduan pertama
  (`firstrun.*`, flag `rubhysant_first_run_v1`) menampilkan empat langkah
  nyata — pilih puzzle → kocok papan → putar stiker → selesaikan — dengan
  progres `n/4`, aksi cepat **Coba 2×2**, tombol sembunyikan yang tersimpan,
  dan pembaruan `aria-live`. Bukti: smoke `first-run guide 4 steps + progress
  + hide/persist` (0/4 → 4/4, localStorage, hide).
- [x] **C5. Statistik latihan lintas sesi** — kartu **Statistik Latihan** di
  Profil membaca 50 percobaan terakhir (`/me/runs?limit=50`) dan mengelompokkan
  per puzzle: jumlah sesi, waktu terbaik, rata-rata 5 terakhir, TPS total
  (langkah / detik waktu solve), tren vs 5 sebelumnya, serta sparkline 12
  percobaan terakhir dengan label aksesibel; riwayat tetap 8 percobaan
  terakhir. Bukti: smoke `profile-lang` `practice N boards · cube-2 X TPS · N
  bars`.
- [x] **C6. Panggilan inspeksi WCA 8 dan 12 detik** — selama hitung mundur
  15 detik, HUD menampilkan dan live region mengumumkan `8 detik` / `8 seconds`
  saat 7 detik tersisa (8 detik berlalu) dan `12 detik` / `12 seconds` saat
  3 detik tersisa (12 detik berlalu), sesuai WCA A3b; panggilan hilang saat
  solve dimulai, reset, atau waktu habis. Bukti: smoke `inspection calls 8s +
  12s` dan `inspection 15s + penalty ...`.
- [x] **C7. Bagikan hasil run + chip TPS** — setelah solve, **Bagikan / Share**
  menyalin `RUBHYSANT — nama (dimD · size) · waktu · langkah · TPS · tautan`
  (plus penanda `dibantu solver` bila assisted); sebelum solve menyalin
  tautan papan. Kartu hasil menampilkan chip TPS (`data-result="tps"`).
  Bukti: smoke `result card N.NN TPS + share summary`.
- [x] **C8. Batalkan inspeksi dengan Esc** — Esc saat hitung mundur 15 detik
  menghentikan timer, mereset tampilan ke 0.00s, menghapus callout/penalti,
  mengaktifkan kembali tombol inspeksi, dan mengumumkan `Inspeksi dibatalkan.` /
  `Inspection cancelled.`; memulai lagi menjalankan alur 15 detik normal
  dengan panggilan 8/12 detik. Bukti: smoke `Esc cancels inspection` +
  `inspection calls 8s + 12s`.
- [x] **C9. Kontrol inspeksi untuk sentuh & keyboard** — selama hitung mundur
  berjalan, baris Actions menampilkan tombol **Batalkan inspeksi** /
  **Cancel inspection** (`data-inspection-cancel`) yang tersembunyi saat idle
  dan setelah batal/reset/timeout; `I` memulai inspeksi saat idle dan
  membatalkannya saat berjalan; modal pintasan mencantumkan `I` dan Esc.
  Bukti: smoke `Cancel inspection button + touch` +
  `I starts + Esc cancels inspection` + `inspection calls 8s + 12s`.
- [x] **C10. Riwayat penuh untuk solve panjang** — saat gerakan lebih dari 40,
  panel riwayat menampilkan tombol **Tampilkan semua (N)** / **Show all (N)**
  (`data-history-more`, `aria-expanded`) yang membentangkan semua chip dan
  berubah menjadi **Ringkas 40 terakhir** / **Show last 40**; tombol tersembunyi
  saat ≤40 gerakan dan setelah Reset. Bukti: smoke `history all 43 moves + last
  40 toggle`.
- [x] **C11. Kunci notasi papan ini** — kartu `<details>` **Notasi papan ini**
  di bawah perpustakaan algoritma membaca papan yang sedang dibuka: huruf
  wajahnya (`L R D U B F K A` di tesseract, `L R D U B F` di 3×3), daftar bidang
  yang ada pada dimensi itu (`XY XZ XW YZ YW ZW` di 4D) dengan contoh bidang
  bawaan (`R(YZ)`), lalu pengubah (`R'`, `R2`, `2R`, `Rw`, `M E S`) dan sintaks
  grup konsol (`(R U)*6`, `(R U)'`, `x y z`); papan mosaik memakai notasi ubin
  `B(0,0)+`. Bukti: smoke `4D notation key: Notasi papan ini · Wajah: L R D U
  B F K A · Bidang: XY XZ XW YZ YW ZW — contoh R(YZ)`.

- [x] **C12. Galat konsol dalam bahasa pemain** — `notation.js` melempar kode
  (`NOTATION_ERRORS` + `NotationError` dengan angkanya), bukan kalimat Indonesia
  tetap, sehingga pemain English yang salah ketik `(R U` membaca alasannya dalam
  bahasanya sendiri; batas 512 gerakan diperiksa sebelum token dibuat, jadi
  `(R U)*100000` menjawab "terlalu panjang" alih-alih `Maximum call stack size
  exceeded`. Bukti: `scripts/test-notation.mjs` (kode + kunci id/en) dan smoke
  `console error localized (id)`.

- [x] **C13. Contoh notasi bisa ditekan** — kartu **Notasi papan ini** hanya
  bisa dibaca, jadi pemain masih harus menyalin contohnya dengan tangan. Kini
  kartu itu membawa baris chip **Coba:** / **Try:** (`data-notation-try`,
  `data-notation-sample`) berisi contoh papan itu sendiri: `R(YZ)`, `R(YZ)'`,
  `R(YZ)2`, dan `(R(YZ) U(XZ))*2` (di 3×3: `R`, `R'`, `R2`, `(R U)*2`). Setiap
  chip menulis notasi itu ke konsol lalu memutarnya lewat jalur `doMacro` yang
  sama dengan algoritma tersimpan, jadi kunci notasi bisa disentuh dan
  dibuktikan, bukan ditranskripsi. Bukti: smoke `4D notation chips R(YZ) R(YZ)'
  R(YZ)2 (R(YZ) U(XZ))*2 · R(YZ) played (+1 move) and filled the console`.

- [x] **C14. Contoh notasi untuk papan mosaik** — C13 hanya memberi chip
  **Coba:** pada papan 3D/4D (`if (engine.family !== 'mosaic')`), jadi papan
  mosaik hanya menampilkan baris ubin `B(0,0)+` yang tetap tidak bisa ditekan —
  kunci yang sama-sama hanya bisa dibaca. Kini papan mosaik mendapat baris chip
  sendiri: `B(0,0)+`, `B(0,0)-`, dan `B(1,1)+` bila ukuran papan ≥ 3 (dibaca
  dari `engine.mosaicSize`, jadi bloknya selalu ada di papan itu), semuanya
  menulis ke konsol lalu memutar lewat jalur `doMacro` yang sama. Bukti: smoke
  `mosaic notation chips B(0,0)+ B(0,0)- B(1,1)+ · B(0,0)+ played (+1 move) and
  filled the console`.

- [x] **C15. Simpan algoritma membaca baris di konsol** — tombol **Simpan
  algoritma** hanya membaca token entri konsol yang terakhir *dijalankan*
  (`lastConsoleTokens`), jadi baris yang diketik atau disunting lalu langsung
  disimpan hilang (`Papan masih kosong`) atau diganti baris sebelumnya. Bukti
  pada halaman pra-perbaikan: `R' U2` yang diketik tanpa Enter tersimpan
  sebagai `R(YZ) U(XZ)'`. Kini teks konsol yang hidup diurai dengan normalisasi
  yang sama seperti jalur Enter (`consoleTokensNow()`), dan token yang sudah
  dimainkan tetap menjadi cadangan saat kolom kosong atau setengah ditulis.
  Bukti: `play-a11y` mengetik baris, menyimpannya tanpa memutar, dan meminta
  chip berjudul tepat `R(YZ)' U(XZ)2` lalu memutar ulang (+2 langkah); smoke
  yang sama gagal pada `play.js` pra-perbaikan.
- [x] **C16. Algoritma tersalin membawa tag papan** — `⧉` **Salin algoritma** /
  **Copy algorithm** menulis tag papan sebagai komentar konsol
  (`R(YZ) U(XZ)'  # hyper-24`); konsol memisahkan komentar sebelum parse
  (`splitConsoleComment` / `consoleBoardTag` di `web/js/notation.js`), tag
  papan yang sama dihapus dan diputar, sedangkan tag papan lain ditolak dengan
  nama papannya (`play.algWrongBoard` / `play.algWrongBoardSay`) tanpa gerakan
  — baik saat Enter maupun saat **Simpan algoritma** (`boardTagError()` bersama;
  `consoleTokensNow()` mengembalikan kosong untuk tag asing). Bukti: smoke
  `4D algorithm copied (R(YZ) U(XZ)'  # hyper-24) and pasted back (+2 moves)`,
  `a sequence tagged for another board was refused (no move)` dan `algorithm
  save rejects wrong board tag`.

## D. Produk utama N-dimensi
- [x] **D1. Engine N-dimensi deterministik** — mirror JS + WASM core untuk
  hypercube 2D–10D, mosaik, torus, Klein; inverse dan tes hint deterministik.
- [x] **D2. Lensa 4D–10D** — slider lensa, keyboard `Home`/`[`/`]`/panah,
  reset per bidang, dan pengumuman spoken.
- [x] **D3. Console N-dimensi** — token bidang `R(YZ)`, grup berulang, huruf
  kecil dinormalisasi, recall riwayat, dan view token `x/y/z`.
- [x] **D4. Panduan ND + goal** — modal Panduan ND 4 grup/10 baris dan goal
  state 64 sticker diuji smoke.
- [x] **D5. Hover + drag langsung 4D–10D** — `_pickSticker`, `_turnInfo`, dan
  `_hoverAt` tidak lagi terkunci ke 3D: hover menyorot seluruh lapisan sel
  dan panah menampilkan bidang (mis. `U(XW)`), seret memilih bidang rotasi
  yang tangent proyeksinya paling sejajar dengan arah pointer (bidang edge-on
  dihindari), pratinjau putar hidup di quads 3D–6D dan billboards 7D–10D,
  sudut seret dibatasi 90° agar snap satu putaran, dan pelepasan mengalirkan
  token kanonik yang diterima server. Bukti: smoke `4D hover layer 1:1
  (U(XW)) + arrow`, `4D drag turn → U(XW) + TPS …`; uji headless 5D
  `Y+(XW)` dan 7D `Y+(XW)`.

## E. Rilis, desktop, dan visual
- [x] **E1. Rilis resmi Linux + Windows + checksum + smoke arsip** — setiap
  rilis wajib lolos `smoke-desktop.sh`, smoke arsip, dan bukti checksum.
- [x] **E2. Dokumentasi visual README** — screenshot, GIF/APNG/SVG animasi, dan
  klip WebM/MP4 pendek di `docs/assets/`, ditampilkan langsung di README
  (GIF ≤5 MB, tanpa dependensi eksternal rapuh).
- [x] **E3. App desktop sejati** — dobel-klik tanpa jendela konsol (Windows GUI
  subsystem, Linux `.desktop`), aset ter-embed, error jelas di log/dialog.
  `windows_subsystem = "windows"` + `AttachConsole` untuk subperintah CLI di
  `crates/rubhysant-cli/src/main.rs`, entri `packaging/rubhysant.desktop`
  (`Terminal=false`, `Icon=rubhysant`), ikon jendela tertanam di
  `crates/rubhysant-desktop`. **Terbukti di rilis v0.4.40**: CI run
  `53223604365` (ubuntu/windows/macos) dan release workflow `53223604694`
  sukses; arsip resmi Linux + Windows lolos `smoke-desktop.sh` (46 web files +
  desktop entry + app icons, `rubhysant 0.4.40`, noargs + desktop window on
  `:99` alive ≥ 8 s, windows archive files ok).
- [x] **E4. Version manager/launcher** — halaman Manager dan CLI `manager`
  memilih/switch/reinstall versi dengan data pengguna aman (`docs/MANAGER.md`).
- [x] **E5. Ikon aplikasi menarik** — `docs/assets/rubhysant-icon.svg`
  (512 viewBox), PNG 512/256, `.ico` multi-ukuran 16–256, `.icns`; web
  `icon.svg`, `icon-192/512.png`, `apple-touch-icon.png`, `favicon.ico`,
  `manifest.json`; ikon jendela desktop tertanam (`with_window_icon` +
  `icon-64.rgba`); README memuat ikon; arsip rilis Linux/Windows membawa
  `rubhysant.png`/`rubhysant.ico` (Linux + `rubhysant.desktop`). Bukti:
  `node scripts/test-desktop.mjs` ok; `smoke-desktop.sh` memeriksa file ikon,
  manifest, dan entri desktop di arsip.

## Bukti siklus Q3 (1 Jan 2027)
- `node scripts/test-notation.mjs`, `node scripts/test-hint.mjs` — determinisme
  notasi dan hint.
- `node scripts/smoke-ui.mjs --room-flow` — 11 route + `play-a11y` termasuk
  hover/drag/queue/inspeksi/TPS.
- Screenshot, GIF, dan klip WebM di `docs/assets/` dirujuk di `README.md`.
- Item yang belum dicentang menjadi antrean siklus berikutnya; setiap siklus
  menutup minimal satu secara material.
