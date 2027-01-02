//! RUBHYSANT single-binary CLI.
//!
//! `rubhysant serve` runs the self-hosted universe server (HTTP + WebSocket +
//! embedded web client). `rubhysant desktop` starts the same server in-process
//! and opens the native desktop shell. The remaining commands expose the
//! N-dimensional engine directly: catalog, scramble, solve, bench and
//! export-fixtures.

#![cfg_attr(all(target_os = "windows", not(debug_assertions)), windows_subsystem = "windows")]

use clap::{Parser, Subcommand};
use rubhysant_core::{
    basic_moves, catalog, find_puzzle, is_solved, metrics, parse_token, scramble_defs, scramble_tokens, solve_tokens,
    solver_available, state_hash, Puzzle, PuzzleKind,
};
use rubhysant_server::manager::{data_home, default_data_dir, installed_versions, read_current, versions_root, write_current};
use std::{
    fs::OpenOptions,
    io::Write,
    net::{TcpListener, TcpStream},
    path::PathBuf,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

fn emit(args: std::fmt::Arguments<'_>) {
    use std::io::Write;
    let stdout = std::io::stdout();
    let mut lock = stdout.lock();
    if writeln!(lock, "{args}").is_err() {
        std::process::exit(0);
    }
}

macro_rules! outln {
    ($($arg:tt)*) => {
        emit(format_args!($($arg)*))
    };
}

#[derive(Parser)]
#[command(
    name = "rubhysant",
    version,
    about = "RUBHYSANT — N-dimensional twisty universe: server, desktop shell and engine CLI",
    long_about = None
)]
struct Cli {
    #[command(subcommand)]
    cmd: Option<Cmd>,
}

#[derive(Subcommand)]
enum Cmd {
    /// Run the self-hosted universe server (HTTP + WebSocket + embedded web client)
    Serve {
        /// Address to bind, e.g. 127.0.0.1:8787
        #[arg(long, default_value = "127.0.0.1:8787")]
        addr: String,
        /// Directory for universe.json persistence (defaults to the stable per-user data dir)
        #[arg(long, default_value_os_t = default_data_dir())]
        data_dir: PathBuf,
        /// Start with an empty universe instead of seeding Archivists and content
        #[arg(long)]
        no_seed: bool,
        /// Serve the web client from a directory on disk instead of the embedded copy
        #[arg(long)]
        web_dir: Option<PathBuf>,
    },
    /// Launch the desktop shell with an embedded universe server
    Desktop {
        #[arg(long, default_value = "127.0.0.1:8787")]
        addr: String,
        #[arg(long, default_value_os_t = default_data_dir())]
        data_dir: PathBuf,
        #[arg(long)]
        no_seed: bool,
    },
    /// Manage installed RUBHYSANT versions (upgrade / downgrade / switch)
    Manager {
        #[command(subcommand)]
        cmd: ManagerCmd,
    },
    /// List the puzzle catalog
    Catalog {
        #[arg(long)]
        json: bool,
    },
    /// Print a deterministic scramble for a puzzle
    Scramble {
        /// Puzzle id, e.g. cube-3, hyper-34, torus-3, mosaic-klein-3
        puzzle: String,
        #[arg(long, default_value_t = 20)]
        len: usize,
        #[arg(long, default_value_t = 42)]
        seed: u64,
    },
    /// Scramble and solve a puzzle with the built-in solver
    Solve {
        puzzle: String,
        #[arg(long, default_value_t = 42)]
        seed: u64,
        #[arg(long)]
        len: Option<usize>,
        /// Apply these moves (space separated) to the solved state instead of a scramble
        #[arg(long)]
        moves: Option<String>,
    },
    /// Benchmark the engine
    Bench {
        #[arg(long, default_value_t = 200)]
        iters: usize,
    },
    /// Export deterministic fixtures for cross-checking the JS engine
    ExportFixtures {
        #[arg(long, default_value = "fixtures.json")]
        out: PathBuf,
    },
}

#[derive(Subcommand)]
enum ManagerCmd {
    /// Show the active version, data directory and installed versions
    Status,
    /// List release versions from the bundled manifest and installed copies
    Versions,
    /// Download, verify (sha256) and install a release version
    Install { tag: String },
    /// Switch the active version to an installed release
    Use { tag: String },
    /// Show or move the stable user data directory
    DataDir { path: Option<String> },
    /// Check the manager home, data directory, active version and manifest
    Doctor {
        /// Print the checks as JSON
        #[arg(long)]
        json: bool,
    },
}

#[cfg(target_os = "windows")]
fn attach_console_for_cli() {
    #[link(name = "kernel32")]
    extern "system" {
        fn AttachConsole(dw_process_id: u32) -> i32;
    }
    let args: Vec<String> = std::env::args().collect();
    let desktop_only = args.len() == 1 || (args.len() == 2 && args[1] == "desktop");
    if !desktop_only {
        let _ = unsafe { AttachConsole(u32::MAX) };
    }
}

fn main() {
    #[cfg(target_os = "windows")]
    attach_console_for_cli();
    let cli = Cli::parse();
    let code = match cli.cmd {
        None => cmd_desktop_default(),
        Some(Cmd::Serve { addr, data_dir, no_seed, web_dir }) => cmd_serve(addr, data_dir, no_seed, web_dir),
        #[cfg(feature = "desktop")]
        Some(Cmd::Desktop { addr, data_dir, no_seed }) => cmd_desktop(addr, data_dir, no_seed),
        #[cfg(not(feature = "desktop"))]
        Some(Cmd::Desktop { .. }) => {
            eprintln!("Desktop shell tidak dibangun pada biner ini (fitur 'desktop' nonaktif). Jalankan `rubhysant serve` lalu buka http://127.0.0.1:8787 di browser.");
            1
        }
        Some(Cmd::Catalog { json }) => cmd_catalog(json),
        Some(Cmd::Scramble { puzzle, len, seed }) => cmd_scramble(&puzzle, len, seed),
        Some(Cmd::Solve { puzzle, seed, len, moves }) => cmd_solve(&puzzle, seed, len, moves),
        Some(Cmd::Bench { iters }) => cmd_bench(iters),
        Some(Cmd::ExportFixtures { out }) => cmd_export_fixtures(&out),
        Some(Cmd::Manager { cmd }) => cmd_manager(cmd),
    };
    if code != 0 {
        std::process::exit(code);
    }
}

fn build_puzzle(id: &str) -> Result<Puzzle, String> {
    let def = find_puzzle(id).ok_or_else(|| format!("puzzle '{}' tidak ditemukan — jalankan `rubhysant catalog`", id))?;
    Puzzle::new(def.kind.clone())
}

fn cmd_serve(addr: String, data_dir: PathBuf, no_seed: bool, web_dir: Option<PathBuf>) -> i32 {
    if let Some(dir) = web_dir {
        std::env::set_var("RUBHYSANT_WEB_DIR", dir);
    }
    let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("gagal membuat runtime tokio: {e}");
            return 1;
        }
    };
    rt.block_on(async move {
        outln!("RUBHYSANT — menyiapkan semesta (data: {})…", data_dir.display());
        let state = rubhysant_server::AppState::new(Some(data_dir), !no_seed);
        outln!("Semesta siap. Membuka gerbang di http://{}", addr);
        if let Err(e) = rubhysant_server::serve(state, &addr).await {
            eprintln!("server berhenti: {e}");
            return 1;
        }
        0
    })
}

fn free_addr(preferred: &str) -> String {
    if TcpListener::bind(preferred).is_ok() {
        return preferred.to_string();
    }
    match TcpListener::bind("127.0.0.1:0") {
        Ok(l) => l.local_addr().map(|a| a.to_string()).unwrap_or_else(|_| preferred.to_string()),
        Err(_) => preferred.to_string(),
    }
}

fn cmd_desktop_default() -> i32 {
    #[cfg(feature = "desktop")]
    {
        cmd_desktop("127.0.0.1:8787".to_string(), default_data_dir(), false)
    }
    #[cfg(not(feature = "desktop"))]
    {
        eprintln!("RUBHYSANT: tidak ada perintah. Jalankan `rubhysant --help`, atau `rubhysant serve` lalu buka http://127.0.0.1:8787 di browser.");
        2
    }
}

fn desktop_log_path(data_dir: &PathBuf) -> PathBuf {
    let dir = if data_dir.as_os_str().is_empty() { default_data_dir() } else { data_dir.clone() };
    let _ = std::fs::create_dir_all(&dir);
    dir.join("desktop.log")
}

fn desktop_log(path: &PathBuf, msg: &str) {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let line = format!("[{secs}] {msg}\n");
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = f.write_all(line.as_bytes());
    }
    let _ = std::io::stderr().write_all(line.as_bytes());
}

fn show_desktop_error(title: &str, msg: &str) {
    #[cfg(target_os = "linux")]
    {
        for (bin, args) in [
            ("zenity", vec!["--error", "--title", title, "--text", msg]),
            ("kdialog", vec!["--title", title, "--error", msg]),
            ("xmessage", vec!["-center", msg]),
        ] {
            if std::process::Command::new(bin).args(&args).status().is_ok() {
                return;
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let safe = msg.replace('\\', "\\\\").replace('"', "\\\"");
        let safe_title = title.replace('"', "\\\"");
        let script = format!("display alert \"{safe_title}\" message \"{safe}\" as critical");
        let _ = std::process::Command::new("osascript").arg("-e").arg(script).status();
    }
    #[cfg(target_os = "windows")]
    {
        let safe = msg.replace('\'', "''");
        let safe_title = title.replace('\'', "''");
        let script = format!("Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('{safe}','{safe_title}','OK','Error')");
        let _ = std::process::Command::new("powershell").args(["-NoProfile", "-Command", &script]).status();
    }
    let _ = (title, msg);
}

fn open_in_browser(url: &str) -> bool {
    #[cfg(target_os = "linux")]
    {
        return std::process::Command::new("xdg-open").arg(url).status().map(|s| s.success()).unwrap_or(false);
    }
    #[cfg(target_os = "macos")]
    {
        return std::process::Command::new("open").arg(url).status().map(|s| s.success()).unwrap_or(false);
    }
    #[cfg(target_os = "windows")]
    {
        return std::process::Command::new("cmd").args(["/C", "start", "", url]).status().map(|s| s.success()).unwrap_or(false);
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = url;
        false
    }
}

#[cfg(target_os = "linux")]
fn display_available() -> bool {
    let has = |k: &str| std::env::var(k).map(|v| !v.trim().is_empty()).unwrap_or(false);
    has("DISPLAY") || has("WAYLAND_DISPLAY")
}

#[cfg(not(target_os = "linux"))]
fn display_available() -> bool {
    true
}

#[cfg(feature = "desktop")]
fn cmd_desktop(addr: String, data_dir: PathBuf, no_seed: bool) -> i32 {
    let log_path = desktop_log_path(&data_dir);
    let log = |m: &str| desktop_log(&log_path, m);
    log(&format!("RUBHYSANT desktop mulai (versi {}, data {})", env!("CARGO_PKG_VERSION"), data_dir.display()));
    if !display_available() {
        let msg = "Tidak ada sesi grafis (DISPLAY/Wayland kosong). Jalankan dari desktop, atau pakai `rubhysant serve` lalu buka http://127.0.0.1:8787 di browser.";
        log(msg);
        eprintln!("{msg}");
        show_desktop_error("RUBHYSANT Desktop", msg);
        return 1;
    }
    let addr = free_addr(&addr);
    let url = format!("http://{}", addr);
    let server_addr = addr.clone();
    let data_for_server = data_dir.clone();
    let server = std::thread::spawn(move || {
        let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
            Ok(rt) => rt,
            Err(e) => {
                eprintln!("gagal membuat runtime tokio: {e}");
                return;
            }
        };
        rt.block_on(async move {
            let state = rubhysant_server::AppState::new(Some(data_for_server), !no_seed);
            if let Err(e) = rubhysant_server::serve(state, &server_addr).await {
                eprintln!("server desktop berhenti: {e}");
            }
        });
    });

    // Wait for the embedded server to accept connections (seeding can take a moment).
    let mut ready = false;
    for _ in 0..600 {
        if TcpStream::connect_timeout(&addr.parse().unwrap_or_else(|_| "127.0.0.1:8787".parse().unwrap()), Duration::from_millis(250)).is_ok() {
            ready = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    if !ready {
        let msg = format!("server tertanam tidak merespons di {url}");
        log(&msg);
        eprintln!("{msg}");
        show_desktop_error("RUBHYSANT Desktop", &msg);
        return 1;
    }
    log(&format!("server tertanam siap di {url}"));
    outln!("RUBHYSANT desktop → {}", url);
    let result = rubhysant_desktop::run(&url, "RUBHYSANT — Semesta Rubik yang Hidup");
    let _ = server;
    match result {
        Ok(()) => {
            log("jendela desktop ditutup");
            0
        }
        Err(e) => {
            log(&format!("desktop gagal: {e}"));
            eprintln!("{e}");
            let fallback = open_in_browser(&url);
            log(&format!("fallback browser: {}", if fallback { "dibuka" } else { "tidak tersedia" }));
            let msg = if fallback {
                format!("{e}\n\nRUBHYSANT tetap berjalan di {url} dan dibuka di browser bawaan. Tekan Ctrl+C di terminal untuk berhenti.")
            } else {
                format!("{e}\n\nServer tetap berjalan di {url}. Buka alamat itu di browser, atau tekan Ctrl+C untuk berhenti.")
            };
            show_desktop_error("RUBHYSANT Desktop", &msg);
            loop {
                std::thread::sleep(Duration::from_secs(3600));
            }
        }
    }
}

fn cmd_catalog(json: bool) -> i32 {
    let defs = catalog();
    if json {
        match serde_json::to_string_pretty(&defs) {
            Ok(s) => outln!("{}", s),
            Err(e) => {
                eprintln!("gagal serialisasi katalog: {e}");
                return 1;
            }
        }
        return 0;
    }
    outln!("{:<22} {:>3} {:<10} {:>8} {:>6} {:>5}  {}", "ID", "DIM", "UKURAN", "STIKER", "SOLVER", "AKTA", "NAMA");
    outln!("{}", "-".repeat(88));
    for d in &defs {
        let p = Puzzle::new(d.kind.clone()).expect("catalog puzzle");
        outln!(
            "{:<22} {:>3} {:<10} {:>8} {:>6} {:>5}  {}",
            d.id,
            d.dim,
            d.size_label,
            p.sticker_count,
            if d.solver { "ya" } else { "-" },
            d.act,
            d.name
        );
    }
    outln!("\n{} dunia simulasi · {} dimensi tertinggi · {} ujian Ladder", defs.len(), defs.iter().map(|d| d.dim).max().unwrap_or(0), rubhysant_core::trials().len());
    0
}

fn cmd_scramble(puzzle: &str, len: usize, seed: u64) -> i32 {
    let p = match build_puzzle(puzzle) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("{e}");
            return 1;
        }
    };
    let defs = scramble_defs(&p, len, seed);
    outln!("{} · {} stiker · seed {} · {} gerakan", puzzle, p.sticker_count, seed, defs.len());
    for (i, d) in defs.iter().enumerate() {
        outln!("{:>3}. {:<18} {}", i + 1, d.token, d.label);
    }
    outln!("\n{}", defs.iter().map(|d| d.token.clone()).collect::<Vec<_>>().join(" "));
    0
}

fn cmd_solve(puzzle: &str, seed: u64, len: Option<usize>, moves: Option<String>) -> i32 {
    let p = match build_puzzle(puzzle) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("{e}");
            return 1;
        }
    };
    let def = find_puzzle(puzzle).expect("checked");
    let mut state = p.solved_state();
    let scramble: Vec<String>;
    if let Some(mv) = moves {
        scramble = mv.split_whitespace().map(|s| s.to_string()).collect();
    } else {
        scramble = scramble_tokens(&p, len.unwrap_or(def.scramble_len as usize), seed);
    }
    for tok in &scramble {
        match parse_token(&p, tok) {
            Ok(mvs) => {
                for mv in mvs {
                    if let Err(e) = p.apply_move(&mut state, &mv) {
                        eprintln!("gerakan tidak valid '{}': {}", tok, e);
                        return 1;
                    }
                }
            }
            Err(e) => {
                eprintln!("token tidak valid '{}': {}", tok, e);
                return 1;
            }
        }
    }
    outln!("Puzzle   : {} ({}D · {} stiker)", def.name, def.dim, p.sticker_count);
    outln!("Kocokan  : {}", scramble.join(" "));
    outln!("Solver   : {}", if solver_available(&p) { "tersedia" } else { "tidak tersedia" });
    let t0 = Instant::now();
    match solve_tokens(&p, &state) {
        Ok(sol) => {
            let elapsed = t0.elapsed();
            outln!("Solusi   : {} gerakan ({} ms)", sol.len(), elapsed.as_millis());
            outln!("{}", sol.join(" "));
            for tok in &sol {
                if let Ok(mvs) = parse_token(&p, tok) {
                    for mv in mvs {
                        let _ = p.apply_move(&mut state, &mv);
                    }
                }
            }
            let solved = is_solved(&state);
            outln!("Verifikasi: {}", if solved { "TERPECAHKAN ✓" } else { "GAGAL ✗" });
            if solved { 0 } else { 1 }
        }
        Err(e) => {
            outln!("Solver tidak dapat menyelesaikan: {}", e);
            let m = metrics(&state);
            outln!("Telemetri: {} stiker, {} di tempat, {} siklus, orde {}, paritas {}", m.stickers, m.in_place, m.cycles, m.order, m.parity);
            1
        }
    }
}

fn cmd_bench(iters: usize) -> i32 {
    let cases = ["mosaic-3", "cube-2", "cube-3", "hyper-34", "hyper-25", "torus-3", "hyper-28"];
    outln!("RUBHYSANT engine benchmark ({} iterasi)", iters);
    outln!("{:<14} {:>10} {:>12} {:>12} {:>12}", "PUZZLE", "STIKER", "KOCOK (ms)", "GERAK (ms)", "METRIK (ms)");
    outln!("{}", "-".repeat(64));
    for id in cases {
        let Ok(p) = build_puzzle(id) else { continue };
        let def = find_puzzle(id).unwrap();
        let len = def.scramble_len as usize;
        let t0 = Instant::now();
        let mut last = Vec::new();
        for i in 0..iters {
            last = scramble_tokens(&p, len, 1000 + i as u64);
        }
        let scramble_ms = t0.elapsed().as_secs_f64() * 1000.0 / iters as f64;
        let mut state = p.solved_state();
        let t1 = Instant::now();
        for _ in 0..iters {
            for tok in &last {
                if let Ok(mvs) = parse_token(&p, tok) {
                    for mv in mvs {
                        let _ = p.apply_move(&mut state, &mv);
                    }
                }
            }
        }
        let apply_ms = t1.elapsed().as_secs_f64() * 1000.0 / iters as f64;
        let t2 = Instant::now();
        let mut sink = 0usize;
        for _ in 0..iters {
            sink ^= metrics(&state).in_place;
        }
        let metrics_ms = t2.elapsed().as_secs_f64() * 1000.0 / iters as f64;
        outln!("{:<14} {:>10} {:>12.3} {:>12.3} {:>12.3}", id, p.sticker_count, scramble_ms, apply_ms, metrics_ms);
        std::hint::black_box(sink);
    }
    0
}

const RELEASES_MANIFEST: &str = include_str!("../../../web/releases.json");

fn cmd_manager(cmd: ManagerCmd) -> i32 {
    let home = data_home();
    let data = default_data_dir();
    match cmd {
        ManagerCmd::Status => {
            outln!("RUBHYSANT manager");
            outln!("  versi aplikasi : {}", env!("CARGO_PKG_VERSION"));
            outln!("  home           : {}", home.display());
            let chosen = rubhysant_server::manager::read_data_dir_in(&home).is_some();
            outln!(
                "  data pengguna  : {} ({}; tidak disentuh saat ganti versi)",
                data.display(),
                if chosen { "pilihanmu" } else { "bawaan" }
            );
            match read_current() {
                Some((tag, dir)) => outln!("  versi aktif    : {} -> {}", tag, dir.display()),
                None => outln!("  versi aktif    : (belum ada; pakai `rubhysant manager install <tag>`)"),
            }
            let installed = installed_versions();
            if installed.is_empty() {
                outln!("  terpasang      : -");
            } else {
                outln!("  terpasang      : {}", installed.join(", "));
            }
            0
        }
        ManagerCmd::Versions => {
            let installed = installed_versions();
            let active = read_current().map(|(t, _)| t);
            outln!("{:<10} {:<12} {:<16} {}", "VERSI", "TANGGAL", "STATUS", "ARSIP");
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(RELEASES_MANIFEST) {
                if let Some(list) = v.get("versions").and_then(|x| x.as_array()) {
                    for item in list {
                        let tag = item.get("tag").and_then(|x| x.as_str()).unwrap_or("?");
                        let date = item.get("date").and_then(|x| x.as_str()).unwrap_or("-");
                        let status = if active.as_deref() == Some(tag) {
                            "aktif"
                        } else if installed.iter().any(|t| t == tag) {
                            "terpasang"
                        } else {
                            "tersedia"
                        };
                        let linux = item.pointer("/assets/linux-x86_64/sha256").and_then(|x| x.as_str()).unwrap_or("-");
                        outln!("{:<10} {:<12} {:<16} linux {}", tag, date, status, &linux[..linux.len().min(16)]);
                    }
                }
            }
            if !installed.is_empty() {
                outln!("terpasang lokal: {}", installed.join(", "));
            }
            0
        }
        ManagerCmd::Install { tag } => match rubhysant_server::manager::install(&tag) {
            Ok(msg) => {
                outln!("{}", msg);
                0
            }
            Err(e) => {
                eprintln!("manager install gagal: {e}");
                1
            }
        },
        ManagerCmd::DataDir { path } => match path {
            None => {
                let chosen = rubhysant_server::manager::read_data_dir_in(&home).is_some();
                outln!("Direktori data pengguna: {}", data.display());
                outln!("  sumber  : {}", if chosen { "pilihan tersimpan (data-dir.json)" } else { "bawaan" });
                outln!("  home    : {}", home.display());
                outln!("Pindahkan dengan: rubhysant manager data-dir <path absolut>");
                0
            }
            Some(raw) => match rubhysant_server::manager::validate_data_dir(&home, &raw) {
                Ok(dir) => match rubhysant_server::manager::write_data_dir_in(&home, &dir) {
                    Ok(()) => {
                        outln!("Direktori data pengguna sekarang: {}", dir.display());
                        outln!("Berkas lama tidak dipindahkan atau dihapus; salin sendiri bila perlu.");
                        outln!("Jalankan `rubhysant serve` (atau desktop) untuk memakainya.");
                        0
                    }
                    Err(e) => {
                        eprintln!("manager data-dir gagal menyimpan: {e}");
                        1
                    }
                },
                Err(e) => {
                    eprintln!("{}", e.message());
                    1
                }
            },
        },
        ManagerCmd::Doctor { json } => {
            let mut checks = rubhysant_server::manager::doctor_checks(&home, &data);
            match serde_json::from_str::<serde_json::Value>(RELEASES_MANIFEST) {
                Ok(v) => {
                    let n = v.get("versions").and_then(|x| x.as_array()).map(|a| a.len()).unwrap_or(0);
                    if n > 0 {
                        checks.push(rubhysant_server::manager::DoctorCheck {
                            name: "release-manifest", level: "ok", detail: format!("{n} versi di manifest bawaan"),
                        });
                    } else {
                        checks.push(rubhysant_server::manager::DoctorCheck {
                            name: "release-manifest", level: "fail", detail: "manifest bawaan kosong".to_string(),
                        });
                    }
                }
                Err(e) => checks.push(rubhysant_server::manager::DoctorCheck {
                    name: "release-manifest", level: "fail", detail: format!("manifest bawaan rusak: {e}"),
                }),
            }
            let ok = rubhysant_server::manager::doctor_ok(&checks);
            if json {
                let rows: Vec<serde_json::Value> = checks.iter().map(|c| serde_json::json!({
                    "name": c.name, "level": c.level, "detail": c.detail,
                })).collect();
                outln!("{}", serde_json::to_string_pretty(&serde_json::json!({"ok": ok, "checks": rows})).unwrap_or_else(|_| "{}".to_string()));
            } else {
                outln!("RUBHYSANT manager doctor");
                for c in &checks {
                    let tag = match c.level { "ok" => "OK  ", "warn" => "WARN", _ => "FAIL" };
                    outln!("  [{}] {}: {}", tag, c.name, c.detail);
                }
                outln!("{}", if ok { "Semua pemeriksaan penting lulus." } else { "Ada pemeriksaan yang gagal — lihat baris FAIL di atas." });
            }
            if ok { 0 } else { 1 }
        }
        ManagerCmd::Use { tag } => {
            if !rubhysant_server::manager::valid_tag(&tag) {
                eprintln!("tag rilis tidak valid: {tag}");
                return 1;
            }
            let dest = versions_root().join(&tag);
            if !dest.is_dir() {
                eprintln!("versi {tag} belum terpasang di {} - jalankan `rubhysant manager install {tag}`", dest.display());
                return 1;
            }
            match write_current(&tag, &dest) {
                Ok(()) => {
                    outln!("Versi aktif sekarang: {tag} ({})", dest.display());
                    outln!("Data pengguna tetap di {} dan tidak disentuh.", data.display());
                    0
                }
                Err(e) => {
                    eprintln!("manager use gagal: {e}");
                    1
                }
            }
        }
    }
}

fn cmd_export_fixtures(out: &PathBuf) -> i32 {
    let defs = catalog();
    let mut fixtures = Vec::new();
    for (idx, def) in defs.iter().enumerate() {
        let p = match Puzzle::new(def.kind.clone()) {
            Ok(p) => p,
            Err(e) => {
                eprintln!("{}: {}", def.id, e);
                return 1;
            }
        };
        let seed = 7000 + idx as u64;
        let len = (def.scramble_len as usize).min(24).max(8);
        let scramble = scramble_tokens(&p, len, seed);
        let mut state = p.solved_state();
        for tok in &scramble {
            if let Ok(mvs) = parse_token(&p, tok) {
                for mv in mvs {
                    let _ = p.apply_move(&mut state, &mv);
                }
            }
        }
        let m = metrics(&state);
        let hash = format!("{:016x}", state_hash(&state));
        let solution = if solver_available(&p) { solve_tokens(&p, &state).unwrap_or_default() } else { Vec::new() };
        let mut check = state.clone();
        for tok in &solution {
            if let Ok(mvs) = parse_token(&p, tok) {
                for mv in mvs {
                    let _ = p.apply_move(&mut check, &mv);
                }
            }
        }
        let solved_after = is_solved(&check);
        fixtures.push(serde_json::json!({
            "puzzle_id": def.id,
            "kind": def.kind,
            "seed": seed,
            "scramble": scramble,
            "state_hash": hash,
            "metrics": {
                "stickers": m.stickers,
                "in_place": m.in_place,
                "cycles": m.cycles,
                "order": m.order,
                "parity": m.parity,
                "max_cycle": m.max_cycle,
            },
            "solution": solution,
            "solved_after_solution": solved_after,
            "generator_count": basic_moves(&p).len(),
        }));
    }
    let doc = serde_json::json!({
        "engine": "rubhysant-core",
        "version": env!("CARGO_PKG_VERSION"),
        "count": fixtures.len(),
        "fixtures": fixtures,
    });
    match std::fs::write(out, serde_json::to_string_pretty(&doc).unwrap_or_default()) {
        Ok(()) => {
            let _ = writeln!(std::io::stdout(), "{} fixture ditulis ke {}", fixtures.len(), out.display());
            0
        }
        Err(e) => {
            eprintln!("gagal menulis {}: {}", out.display(), e);
            1
        }
    }
}

#[allow(dead_code)]
fn kind_label(k: &PuzzleKind) -> &'static str {
    match k {
        PuzzleKind::Mosaic { .. } => "mosaic",
        PuzzleKind::Hypercube { .. } => "hypercube",
        PuzzleKind::Torus { .. } => "torus",
    }
}
