//! RUBHYSANT single-binary CLI.
//!
//! `rubhysant serve` runs the self-hosted universe server (HTTP + WebSocket +
//! embedded web client). `rubhysant desktop` starts the same server in-process
//! and opens the native desktop shell. The remaining commands expose the
//! N-dimensional engine directly: catalog, scramble, solve, bench and
//! export-fixtures.

use clap::{Parser, Subcommand};
use rubhysant_core::{
    basic_moves, catalog, find_puzzle, is_solved, metrics, parse_token, scramble_defs, scramble_tokens, solve_tokens,
    solver_available, state_hash, Puzzle, PuzzleKind,
};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Write,
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, Instant},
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
    cmd: Cmd,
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
}

fn data_home() -> PathBuf {
    if let Ok(v) = std::env::var("RUBHYSANT_HOME") {
        if !v.trim().is_empty() {
            return PathBuf::from(v);
        }
    }
    #[cfg(target_os = "windows")]
    if let Ok(appdata) = std::env::var("APPDATA") {
        if !appdata.trim().is_empty() {
            return PathBuf::from(appdata).join("rubhysant");
        }
    }
    if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
        if !xdg.trim().is_empty() {
            return PathBuf::from(xdg).join("rubhysant");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        if !home.trim().is_empty() {
            return PathBuf::from(home).join(".local/share/rubhysant");
        }
    }
    PathBuf::from("rubhysant-home")
}

fn default_data_dir() -> PathBuf {
    if let Ok(v) = std::env::var("RUBHYSANT_DATA_DIR") {
        if !v.trim().is_empty() {
            return PathBuf::from(v);
        }
    }
    data_home().join("data")
}

fn main() {
    let cli = Cli::parse();
    let code = match cli.cmd {
        Cmd::Serve { addr, data_dir, no_seed, web_dir } => cmd_serve(addr, data_dir, no_seed, web_dir),
        #[cfg(feature = "desktop")]
        Cmd::Desktop { addr, data_dir, no_seed } => cmd_desktop(addr, data_dir, no_seed),
        #[cfg(not(feature = "desktop"))]
        Cmd::Desktop { .. } => {
            eprintln!("Desktop shell tidak dibangun pada biner ini (fitur 'desktop' nonaktif).");
            1
        }
        Cmd::Catalog { json } => cmd_catalog(json),
        Cmd::Scramble { puzzle, len, seed } => cmd_scramble(&puzzle, len, seed),
        Cmd::Solve { puzzle, seed, len, moves } => cmd_solve(&puzzle, seed, len, moves),
        Cmd::Bench { iters } => cmd_bench(iters),
        Cmd::ExportFixtures { out } => cmd_export_fixtures(&out),
        Cmd::Manager { cmd } => cmd_manager(cmd),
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

#[cfg(feature = "desktop")]
fn cmd_desktop(addr: String, data_dir: PathBuf, no_seed: bool) -> i32 {
    let addr = free_addr(&addr);
    let url = format!("http://{}", addr);
    let server_addr = addr.clone();
    let server = std::thread::spawn(move || {
        let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
            Ok(rt) => rt,
            Err(e) => {
                eprintln!("gagal membuat runtime tokio: {e}");
                return;
            }
        };
        rt.block_on(async move {
            let state = rubhysant_server::AppState::new(Some(data_dir), !no_seed);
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
        eprintln!("server tertanam tidak merespons di {}", url);
        return 1;
    }
    outln!("RUBHYSANT desktop → {}", url);
    let result = rubhysant_desktop::run(&url, "RUBHYSANT — Semesta Rubik yang Hidup");
    let _ = server;
    match result {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e}");
            1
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

fn current_file() -> PathBuf {
    data_home().join("current.json")
}

fn versions_root() -> PathBuf {
    data_home().join("versions")
}

fn read_current() -> Option<(String, PathBuf)> {
    let raw = fs::read_to_string(current_file()).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let tag = v.get("tag")?.as_str()?.to_string();
    let dir = v
        .get("dir")
        .and_then(|d| d.as_str())
        .map(PathBuf::from)
        .unwrap_or_else(|| versions_root().join(&tag));
    Some((tag, dir))
}

fn write_current(tag: &str, dir: &Path) -> Result<(), String> {
    fs::create_dir_all(data_home()).map_err(|e| e.to_string())?;
    let doc = serde_json::json!({ "tag": tag, "dir": dir.display().to_string(), "updated_at": rubhysant_server::now() });
    let tmp = current_file().with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&doc).unwrap()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, current_file()).map_err(|e| e.to_string())
}

fn platform_slug() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "windows-x86_64"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "linux-x86_64"
    }
}

fn archive_name(tag: &str, slug: &str) -> String {
    if slug.starts_with("windows") {
        format!("rubhysant-{tag}-{slug}.zip")
    } else {
        format!("rubhysant-{tag}-{slug}.tar.gz")
    }
}

fn release_base(tag: &str) -> String {
    std::env::var("RUBHYSANT_RELEASE_BASE")
        .unwrap_or_else(|_| format!("https://github.com/tonhabits/rubhysant/releases/download/{tag}"))
        .trim_end_matches('/')
        .to_string()
}

fn download(url: &str, dest: &Path) -> Result<(), String> {
    let status = Command::new("curl")
        .args(["-fsSL", "-o"])
        .arg(dest)
        .arg(url)
        .status()
        .map_err(|e| format!("curl tidak dapat dijalankan: {e}"))?;
    if !status.success() {
        return Err(format!("gagal mengunduh {url}"));
    }
    Ok(())
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    h.update(&bytes);
    Ok(hex::encode(h.finalize()))
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let ty = entry.file_type().map_err(|e| e.to_string())?;
        let to = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_all(&entry.path(), &to)?;
        } else {
            fs::copy(entry.path(), &to).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn installed_versions() -> Vec<String> {
    let mut tags: Vec<String> = fs::read_dir(versions_root())
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .filter_map(|e| e.file_name().into_string().ok())
                .filter(|n| !n.starts_with('.'))
                .collect()
        })
        .unwrap_or_default();
    tags.sort();
    tags
}

fn cmd_manager(cmd: ManagerCmd) -> i32 {
    let home = data_home();
    let data = default_data_dir();
    match cmd {
        ManagerCmd::Status => {
            outln!("RUBHYSANT manager");
            outln!("  versi aplikasi : {}", env!("CARGO_PKG_VERSION"));
            outln!("  home           : {}", home.display());
            outln!("  data pengguna  : {} (tidak disentuh saat ganti versi)", data.display());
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
        ManagerCmd::Install { tag } => match manager_install(&tag) {
            Ok(msg) => {
                outln!("{}", msg);
                0
            }
            Err(e) => {
                eprintln!("manager install gagal: {e}");
                1
            }
        },
        ManagerCmd::Use { tag } => {
            let dest = versions_root().join(&tag);
            if !dest.exists() {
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

fn manager_install(tag: &str) -> Result<String, String> {
    if tag.is_empty() || !tag.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_') {
        return Err(format!("tag rilis tidak valid: {tag}"));
    }
    let slug = platform_slug();
    let file = archive_name(tag, slug);
    let base = release_base(tag);
    let work = std::env::temp_dir().join(format!("rubhysant-install-{}-{}", tag, rubhysant_server::now()));
    let _ = fs::remove_dir_all(&work);
    fs::create_dir_all(&work).map_err(|e| e.to_string())?;
    let cleanup = |work: &Path| {
        let _ = fs::remove_dir_all(work);
    };
    if let Err(e) = download(&format!("{base}/SHA256SUMS-packages"), &work.join("SHA256SUMS-packages")) {
        cleanup(&work);
        return Err(e);
    }
    let archive = work.join(&file);
    if let Err(e) = download(&format!("{base}/{file}"), &archive) {
        cleanup(&work);
        return Err(e);
    }
    let sums = match fs::read_to_string(work.join("SHA256SUMS-packages")) {
        Ok(s) => s,
        Err(e) => {
            cleanup(&work);
            return Err(e.to_string());
        }
    };
    let expected = sums.lines().find_map(|line| {
        let mut it = line.split_whitespace();
        let hash = it.next()?;
        let name = it.next()?.trim_start_matches('*');
        (name == file).then(|| hash.to_string())
    });
    let Some(expected) = expected else {
        cleanup(&work);
        return Err(format!("checksum untuk {file} tidak ada di SHA256SUMS-packages"));
    };
    let actual = match sha256_file(&archive) {
        Ok(h) => h,
        Err(e) => {
            cleanup(&work);
            return Err(e);
        }
    };
    if !actual.eq_ignore_ascii_case(&expected) {
        cleanup(&work);
        return Err(format!("sha256 tidak cocok untuk {file}: dapat {actual}, harap {expected}"));
    }
    let extract_dir = work.join("extract");
    fs::create_dir_all(&extract_dir).map_err(|e| e.to_string())?;
    let mut tar = Command::new("tar");
    if file.ends_with(".zip") {
        tar.arg("-xf");
    } else {
        tar.arg("-xzf");
    }
    let status = tar
        .arg(&archive)
        .arg("-C")
        .arg(&extract_dir)
        .status()
        .map_err(|e| format!("tar tidak dapat dijalankan: {e}"))?;
    if !status.success() {
        cleanup(&work);
        return Err(format!("gagal mengekstrak {file}"));
    }
    let target_name = format!("rubhysant-{tag}-{slug}");
    let mut extracted = extract_dir.join(&target_name);
    if !extracted.is_dir() {
        extracted = fs::read_dir(&extract_dir)
            .map_err(|e| e.to_string())?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .find(|p| p.is_dir())
            .ok_or_else(|| "arsip tidak berisi direktori aplikasi".to_string())?;
    }
    fs::create_dir_all(versions_root()).map_err(|e| e.to_string())?;
    let dest = versions_root().join(tag);
    let staging = versions_root().join(format!(".{tag}.new"));
    let _ = fs::remove_dir_all(&staging);
    copy_dir_all(&extracted, &staging)?;
    if dest.exists() {
        let old = versions_root().join(format!(".{tag}.old"));
        let _ = fs::remove_dir_all(&old);
        fs::rename(&dest, &old).map_err(|e| e.to_string())?;
        fs::rename(&staging, &dest).map_err(|e| e.to_string())?;
        let _ = fs::remove_dir_all(&old);
    } else {
        fs::rename(&staging, &dest).map_err(|e| e.to_string())?;
    }
    write_current(tag, &dest)?;
    cleanup(&work);
    Ok(format!(
        "Terpasang {tag} (sha256 {actual} OK) -> {}\nVersi aktif: {tag}. Data pengguna tetap di {} dan tidak disentuh.\nJalankan versi aktif dari: {}",
        dest.display(),
        default_data_dir().display(),
        dest.join(if cfg!(target_os = "windows") { "rubhysant.exe" } else { "rubhysant" }).display()
    ))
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
