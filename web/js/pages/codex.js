// Codex — the universe encyclopedia: puzzle mathematics, notation, architecture and why Rust.

import { app } from '../store.js';
import { t, L, getLang } from '../i18n.js';
import { h, icon, fmtNum, clear } from '../ui.js';

const SECTIONS = [
  ['angka', 'Berapa Banyak Rubik?', 'sparkles'],
  ['dimensi', 'Dimensi & Geometri', 'tesseract'],
  ['notasi', 'Notasi Gerakan', 'moves'],
  ['katalog', 'Katalog 34 Dunia', 'grid'],
  ['arsitektur', 'Arsitektur Semesta', 'layers'],
  ['mengapa-rust', 'Mengapa Rust?', 'bolt'],
  ['api', 'API Universe', 'signal'],
  ['rahasia', 'Rahasia Penjelajah', 'compass'],
];

export async function renderCodex(view, param, query) {
  const puzzles = app.catalog?.puzzles || [];
  const acts = app.catalog?.acts || [];
  const trials = app.catalog?.trials || [];
  const achievements = app.catalog?.achievements || [];
  const en = getLang() === 'en';

  const body = h('article', { class: 'card codex-body' });

  // ── Intro ─────────────────────────────────────────────────────────────
  body.appendChild(h('div', { class: 'eyebrow', style: { marginBottom: '8px' } }, 'CODEX RUBHYSANT'));
  body.appendChild(h('h1', {}, t('codex.title')));
  body.appendChild(h('p', {}, t('codex.lead')));
  body.appendChild(h('div', { class: 'codex-callout' },
    h('div', {}, h('b', {}, String(puzzles.length)), h('small', {}, 'dunia simulasi twisty dalam katalog')),
    h('div', {}, h('b', {}, '10D'), h('small', {}, 'dimensi tertinggi — Dekeract 2¹⁰')),
    h('div', {}, h('b', {}, '100%'), h('small', {}, 'mesin Rust: core, server, desktop, CLI')),
  ));

  // ── 1. Numbers ────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'angka' }, '1 · Berapa Banyak Rubik di Dunia?'));
  body.appendChild(h('p', {}, 'Rubik 3×3 bukan sekadar mainan: ia adalah grup permutasi raksasa. Setiap posisi yang bisa dicapai adalah satu elemen dari grup Rubik, dan jumlahnya melebihi jumlah butir pasir di Bumi.'));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Puzzle'), h('th', { scope: 'col' }, 'Stiker'), h('th', { scope: 'col' }, 'Posisi yang mungkin'), h('th', { scope: 'col' }, 'Catatan'))),
    h('tbody', {},
      h('tr', {}, h('td', {}, '2×2×2'), h('td', {}, '24'), h('td', { class: 'mono' }, '3.674.160'), h('td', {}, 'God\'s number 11 langkah')),
      h('tr', {}, h('td', {}, '3×3×3'), h('td', {}, '54'), h('td', { class: 'mono' }, '4,3 × 10¹⁹'), h('td', {}, 'God\'s number 20 langkah (HTM)')),
      h('tr', {}, h('td', {}, '4×4×4'), h('td', {}, '96'), h('td', { class: 'mono' }, '≈ 7,4 × 10⁴⁵'), h('td', {}, 'Revenge cube')),
      h('tr', {}, h('td', {}, '5×5×5'), h('td', {}, '150'), h('td', { class: 'mono' }, '≈ 2,8 × 10⁷⁴'), h('td', {}, 'Professor cube')),
      h('tr', {}, h('td', {}, '6×6×6'), h('td', {}, '216'), h('td', { class: 'mono' }, '≈ 1,6 × 10¹¹⁶'), h('td', {}, 'V-Cube 6')),
      h('tr', {}, h('td', {}, 'Tesseract 3⁴'), h('td', {}, '216'), h('td', { class: 'mono' }, 'jauh melampaui 10¹⁰⁰'), h('td', {}, '4D — 8 sel, 24 wajah')),
      h('tr', {}, h('td', {}, 'Penteract 3⁵'), h('td', {}, '810'), h('td', { class: 'mono' }, 'tak terbayangkan'), h('td', {}, '5D — 10 sel')),
      h('tr', {}, h('td', {}, 'Dekeract 2¹⁰'), h('td', {}, '10.240'), h('td', { class: 'mono' }, '10 dimensi'), h('td', {}, 'Hanya mungkin di simulasi')),
    ),
  ));
  body.appendChild(h('p', {}, 'Untuk kubus N×N×N, jumlah posisi tumbuh secara faktorial dan eksponensial: setiap lapisan baru menambah potongan tepi dan pusat yang bisa bertukar. Di sinilah simulasi digital menjadi penting: puzzle 7D–10D tidak bisa dibuat dari plastik, tetapi bisa dihitung, dirender, dan ditaklukkan.'));
  body.appendChild(h('blockquote', {}, 'RUBHYSANT menghitung stiker, bukan potongan fisik. Model stiker ini menyatukan mosaik 2D, kubus 3D, hiperkubus 4D–10D, torus, dan botol Klein dalam satu mesin permutasi.'));

  // ── 2. Dimensions ─────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'dimensi' }, '2 · Dimensi & Geometri'));
  body.appendChild(h('h3', {}, 'Model stiker'));
  body.appendChild(h('p', {}, 'Sebuah puzzle adalah himpunan posisi stiker yang berhingga. Keadaan puzzle adalah permutasi: stiker mana yang sedang menempati posisi mana. Sebuah gerakan juga permutasi; menggabungkan gerakan berarti mengomposisikan permutasi. Karena itu mesin yang sama melayani semua keluarga puzzle.'));
  body.appendChild(h('h3', {}, 'Hiperkubus D-dimensi'));
  body.appendChild(h('p', {}, 'Hiperkubus adalah hasil kali Kartesius dari D interval. Setiap stiker punya vektor normal pada salah satu dari 2D sumbu-wajah. Gerakan slice memutar bidang (b, c) pada lapisan yang ditentukan oleh sumbu tetap a = v. Untuk D = 3, aturan kubus klasik berlaku: pusat 3×3 bersifat tetap, sehingga irisan tengah dan gerakan lebar tidak tersedia pada 3×3 seragam. Untuk D ≥ 4, irisan dalam justru wajib — di situlah letak kekayaan hiperkubus.'));
  body.appendChild(h('h3', {}, 'Torus & botol Klein'));
  body.appendChild(h('p', {}, 'Torus adalah grid periodik: setiap sumbu melingkar, sehingga irisan di tepi membungkus ke sisi seberang. Botol Klein adalah permukaan satu sisi: saat melewati batas atas/bawah, koordinat x dicerminkan. Keduanya diimplementasikan sebagai mosaik 2D dengan topologi berbeda, dan sebagai puzzle slice D-dimensi untuk torus.'));
  body.appendChild(h('h3', {}, 'Proyeksi 4D–10D'));
  body.appendChild(h('p', {}, 'Renderer WebGL2 milik RUBHYSANT memproyeksikan koordinat D-dimensi melalui rotasi lensa (bidang-bidang seperti XW, YW, ZW) lalu proyeksi perspektif bertingkat dari dimensi tertinggi ke 3D, kemudian kamera orbit. Untuk 4D–6D setiap stiker digambar sebagai kuad solid; untuk 7D–10D digunakan mode billboard + kerangka kubus agar tetap terbaca dan ringan.'));
  body.appendChild(h('div', { class: 'codex-callout' },
    h('div', {}, h('b', {}, '2D'), h('small', {}, 'Mosaik, torus, Klein — permukaan & blok 2×2')),
    h('div', {}, h('b', {}, '3D–6D'), h('small', {}, 'Kuad solid dengan lensa rotasi real-time')),
    h('div', {}, h('b', {}, '7D–10D'), h('small', {}, 'Billboard + kerangka, tetap interaktif')),
  ));

  // ── 3. Notation ───────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'notasi' }, '3 · Notasi Gerakan'));
  body.appendChild(h('p', {}, 'Setiap gerakan memiliki token kanonik yang tidak ambigu, plus label ramah untuk manusia. Server selalu memverifikasi token kanonik; UI menampilkan label ramah.'));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Bentuk'), h('th', { scope: 'col' }, 'Contoh'), h('th', { scope: 'col' }, 'Arti'))),
    h('tbody', {},
      h('tr', {}, h('td', {}, 'Kanonik slice'), h('td', { class: 'mono' }, 'XY@Z=2-'), h('td', {}, 'Putar bidang XY pada lapisan Z=2 searah -')),
      h('tr', {}, h('td', {}, 'Kanonik blok'), h('td', { class: 'mono' }, 'B(0,1)+'), h('td', {}, 'Putar blok 2×2 di (0,1) searah +')),
      h('tr', {}, h('td', {}, '3D ramah'), h('td', { class: 'mono' }, "R  R'  R2  2R  Rw  M  E  S"), h('td', {}, 'Notasi WCA; M/E/S hanya untuk kubus ganjil ≥ 5×5')),
      h('tr', {}, h('td', {}, '4D ramah'), h('td', { class: 'mono' }, "R(YZ)  U(XW)'  A(XY)"), h('td', {}, 'Wajah + bidang rotasi; A/K = sumbu W')),
      h('tr', {}, h('td', {}, 'ND ramah'), h('td', { class: 'mono' }, 'X+(YZ)  W-(VU)2'), h('td', {}, 'Sumbu + / − dengan bidang rotasi')),
    ),
  ));
  body.appendChild(h('p', {}, 'Di Ruang Main kamu bisa mengetik rangkaian gerakan di konsol, misalnya R U R\' U\', atau mengklik palet gerakan. Untuk puzzle 4D+, gunakan seret kiri untuk memutar kamera dan seret kanan (atau Shift + seret) untuk mengubah lensa dimensi.'));

  // ── 4. Catalog ────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'katalog' }, '4 · Katalog 34 Dunia'));
  body.appendChild(h('p', {}, `Katalog RUBHYSANT berisi ${puzzles.length} puzzle dalam ${acts.length} akta, ${trials.length} ujian Ladder, dan ${achievements.length} pencapaian. Setiap puzzle membawa keluarga, dimensi, jumlah stiker, mode render, dan ketersediaan solver.`));
  for (const act of acts) {
    const list = puzzles.filter((p) => p.act === act.number);
    body.appendChild(h('h3', { style: { color: act.accent } }, `Akta ${act.number} — ${L(act, 'title')}`));
    body.appendChild(h('table', { class: 'codex-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Puzzle'), h('th', { scope: 'col' }, 'Dimensi'), h('th', { scope: 'col' }, 'Ukuran'), h('th', { scope: 'col' }, 'Stiker'), h('th', { scope: 'col' }, 'Render'), h('th', { scope: 'col' }, 'Solver'))),
      h('tbody', {}, ...list.map((p) => h('tr', {},
        h('td', {}, L(p, 'name')),
        h('td', { class: 'mono' }, `${p.dim}D`),
        h('td', {}, p.size_label),
        h('td', { class: 'mono' }, fmtNum(p.sticker_count)),
        h('td', {}, p.render_mode),
        h('td', {}, p.solver ? '✓' : '—'),
      ))),
    ));
  }

  // ── 5. Architecture ───────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'arsitektur' }, '5 · Arsitektur Semesta'));
  body.appendChild(h('p', {}, 'RUBHYSANT adalah workspace Rust dengan empat crate yang berbagi satu mesin:'));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Crate'), h('th', { scope: 'col' }, 'Peran'))),
    h('tbody', {},
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-core'), h('td', {}, 'Model puzzle N-dimensi, notasi, scrambler deterministik, solver (mosaik 3×3 BFS + kubus 2×2/3×3 dua-fase), katalog, RNG.')),
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-server'), h('td', {}, 'Server universe Axum: akun Argon2, sesi, leaderboard, event, musim, Bazaar, Commons, kru, ekspedisi, Studio, room langsung, WebSocket, persistensi universe.json, dan klien web tertanam.')),
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-desktop'), h('td', {}, 'Shell desktop lintas platform (tao + wry) yang menjalankan server tertanam dan membuka jendela WebView ke semesta.')),
      h('tr', {}, h('td', { class: 'mono' }, 'rubhysant-cli'), h('td', {}, 'Biner tunggal: serve, desktop, catalog, scramble, solve, bench, export-fixtures.')),
    ),
  ));
  body.appendChild(h('h3', {}, 'Alur satu run'));
  body.appendChild(h('ol', {},
    h('li', {}, 'Klien meminta sesi: POST /api/sessions dengan mode (free, trial, daily, event, expedition, room).'),
    h('li', {}, 'Server menentukan seed, membangkitkan kocokan deterministik, dan mengirim definisi gerakan.'),
    h('li', {}, 'Klien menjalankan gerakan di mesin JS (cermin Rust) untuk umpan balik instan dan animasi WebGL.'),
    h('li', {}, 'Saat terpecahkan, klien mengirim seluruh token gerakan + waktu. Server memutar ulang kocokan + gerakan di mesin Rust, memverifikasi keadaan terpecahkan, lalu menghitung hadiah, pencapaian, progres ujian/event, dan menyimpan run.'),
    h('li', {}, 'Server menyiarkan aktivitas, room, dan presence lewat WebSocket ke semua penjelajah.')),
  );
  body.appendChild(h('p', {}, 'Persistensi bersifat self-hosted: seluruh keadaan semesta (pengguna, run, pasar, pos, kru, ekspedisi, room, musim) disimpan ke universe.json secara atomik. Tidak ada basis data eksternal yang diperlukan.'));
  body.appendChild(h('h3', {}, 'Keamanan & keadilan'));
  body.appendChild(h('ul', {},
    h('li', {}, 'Kata sandi di-hash dengan Argon2id dan salt per pengguna.'),
    h('li', {}, 'Token sesi acak 256-bit; tamu mendapat akun sementara dengan hak terbatas.'),
    h('li', {}, 'Setiap run diverifikasi ulang di server — klien tidak bisa mengklaim kemenangan tanpa solusi valid.'),
    h('li', {}, 'Run yang dibantu solver ditandai assisted dan tidak masuk papan peringkat utama.'),
  ));

  // ── 6. Why Rust ───────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'mengapa-rust' }, '6 · Mengapa Rust?'));
  body.appendChild(h('p', {}, 'RUBHYSANT dibangun 100% dalam Rust — core, server, desktop, dan CLI. Bahasa lain sempat dipertimbangkan (termasuk Blood), tetapi Rust satu-satunya yang memenuhi semua syarat produksi:'));
  body.appendChild(h('ul', {},
    h('li', {}, h('strong', {}, 'Satu mesin, empat permukaan. '), 'Crate core yang sama dipakai server, CLI, desktop, dan dicerminkan di browser. Tidak ada duplikasi logika permutasi.'),
    h('li', {}, h('strong', {}, 'Kecepatan tanpa GC. '), 'Permutasi stiker 10D (10.240 stiker) dan BFS mosaik berjalan pada kecepatan native; solver dua-fase memakai tabel pruning yang ditanam di biner.'),
    h('li', {}, h('strong', {}, 'Keamanan memori. '), 'Server menerima input publik; Rust menghilangkan seluruh kelas bug buffer overflow dan data race.'),
    h('li', {}, h('strong', {}, 'Satu biner. '), 'Server web, WebSocket, aset web tertanam, dan shell desktop dikompilasi menjadi satu executable per platform.'),
    h('li', {}, h('strong', {}, 'Ekosistem matang. '), 'Axum + Tokio untuk server, Argon2 untuk kata sandi, tao + wry untuk jendela desktop, WebGL2 untuk renderer.'),
  ));
  body.appendChild(h('p', {}, 'Blood masih eksperimental dan belum memiliki ekosistem produksi untuk server web, WebGL, dan desktop lintas platform. Karena itu keputusan teknisnya jelas: Rust. Bukan karena tren, tetapi karena ia yang paling mampu membawa semesta ini hidup di semua mesin.'));

  // ── 7. API ────────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'api' }, '7 · API Universe'));
  body.appendChild(h('p', {}, 'Server mengekspos REST JSON di /api dan WebSocket di /ws. Semua endpoint publik dapat dipanggil dari klien web, CLI, atau integrasi lain.'));
  body.appendChild(h('table', { class: 'codex-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Endpoint'), h('th', { scope: 'col' }, 'Fungsi'))),
    h('tbody', {},
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/universe'), h('td', {}, 'Statistik semesta, musim, puzzle unggulan, harian, aktivitas, online')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/catalog'), h('td', {}, '34 puzzle, akta, ujian, pencapaian')),
      h('tr', {}, h('td', { class: 'mono' }, 'POST /api/auth/{register,login,guest}'), h('td', {}, 'Autentikasi & akun tamu')),
      h('tr', {}, h('td', { class: 'mono' }, 'POST /api/sessions'), h('td', {}, 'Buat sesi bermain (semua mode)')),
      h('tr', {}, h('td', { class: 'mono' }, 'POST /api/sessions/{id}/{solve,complete}'), h('td', {}, 'Solver server & verifikasi run')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/leaderboards'), h('td', {}, 'Peringkat alltime, weekly, daily, trial, event, expedition, xp')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/runs/{id}/replay'), h('td', {}, 'Data replay run')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET /api/daily · /api/events · /api/season'), h('td', {}, 'Harian, event musiman, hadiah musim')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/market…'), h('td', {}, 'Bazaar: daftar, ambil, rating, terbitkan, pasang')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/community/posts…'), h('td', {}, 'Commons: transmisi, suka, komentar')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/crews · /api/expeditions'), h('td', {}, 'Kru & ekspedisi komunitas')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/studio/blueprints'), h('td', {}, 'Blueprint pribadi')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/rooms…'), h('td', {}, 'Room balapan langsung')),
      h('tr', {}, h('td', { class: 'mono' }, 'GET/POST /api/feedback…'), h('td', {}, 'Papan Masukan, inbox pemilik, triase massal, arsip, retry webhook')),
      h('tr', {}, h('td', { class: 'mono' }, 'WS /ws?token='), h('td', {}, 'Presence, chat global, siaran room & aktivitas')),
    ),
  ));

  // ── 8. Secrets ────────────────────────────────────────────────────────
  body.appendChild(h('h2', { id: 'rahasia' }, '8 · Rahasia Penjelajah'));
  body.appendChild(h('ul', {},
    h('li', {}, h('strong', {}, 'Komutator. '), 'Pola A B A\' B\' memindahkan sedikit stiker tanpa merusak sisanya. Di 4D+, komutator antar-bidang (mis. R(YZ) lalu U(XW)) adalah kunci menyusun lapisan.'),
    h('li', {}, h('strong', {}, 'Lensa adalah mata. '), 'Pada 4D–6D, putar lensa XW/YW/ZY untuk "membuka" sel dalam. Stiker yang tampak bertumpuk sebenarnya terpisah di sumbu keempat.'),
    h('li', {}, h('strong', {}, 'Seret kanan = lensa. '), 'Seret kiri memutar kamera 3D; seret kanan (atau Shift + seret) memutar bidang lensa. Scroll untuk zoom.'),
    h('li', {}, h('strong', {}, 'Konsol gerakan. '), 'Ketik R U R\' U\' lalu Enter untuk menjalankan rangkaian; setiap token divalidasi mesin sebelum dieksekusi.'),
    h('li', {}, h('strong', {}, 'Solver sebagai guru. '), 'Tombol Solver meminta solusi server dari keadaan saat ini. Run yang dibantu solver ditandai dan tidak masuk papan peringkat utama — gunakan untuk belajar, bukan untuk rekor.'),
    h('li', {}, h('strong', {}, 'Harian & musim. '), 'Tantangan harian memakai seed tanggal UTC; menyelesaikannya memberi XP musim untuk membuka tier hadiah di Profil.'),
  ));
  body.appendChild(h('blockquote', {}, 'Semesta tidak pernah selesai. Selalu ada dimensi berikutnya.'));

  // ── Nav ───────────────────────────────────────────────────────────────
  const nav = h('nav', { class: 'codex-nav' });
  const scrollTo = (id) => {
    const el = document.getElementById(`codex-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  for (const [id, label, ico] of SECTIONS) {
    nav.appendChild(h('button', { class: 'btn btn-ghost', dataset: { sec: id }, style: { justifyContent: 'flex-start', textAlign: 'left' }, onClick: () => scrollTo(id) }, `${icon(ico)}<span>${label}</span>`));
  }
  nav.appendChild(h('div', { class: 'divider' }));
  nav.appendChild(h('button', { class: 'btn btn-soft btn-sm', onClick: () => app.go('#/play') }, `${icon('play')}<span>Ke Ruang Main</span>`));

  // Give each h2 an id matching the nav.
  const h2s = body.querySelectorAll('h2');
  h2s.forEach((el, i) => { if (SECTIONS[i]) el.id = `codex-${SECTIONS[i][0]}`; });

  clear(view);
  view.appendChild(h('div', { class: 'codex-layout fade-up' }, nav, body));

  const q = (query.q || '').toLowerCase();
  if (q) {
    const hit = SECTIONS.find(([id, label]) => id.includes(q) || label.toLowerCase().includes(q));
    if (hit) setTimeout(() => scrollTo(hit[0]), 60);
  }

  // Highlight the section currently in view in the side nav.
  const navBtns = [...nav.querySelectorAll('button[data-sec]')];
  const setActive = (id) => {
    for (const b of navBtns) {
      const on = b.dataset.sec === id;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  };
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(e.target.id.replace('codex-', ''));
    }, { rootMargin: '-90px 0px -60% 0px', threshold: 0 });
    for (const el of body.querySelectorAll('h2[id^="codex-"]')) io.observe(el);
  }
  return () => { io?.disconnect(); };
}
