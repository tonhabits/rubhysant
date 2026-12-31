//! Release manager state shared by the CLI and the `/api/manager` endpoints.
//!
//! Layout under the manager home (`RUBHYSANT_HOME` or the per-user data dir):
//! - `versions/<tag>/` — extracted release archives (never user data)
//! - `current.json` — active version pointer
//! - `data/` or the path in `data-dir.json` — stable user data directory
//!   (default for serve/desktop; the Manager page can point it elsewhere)

use std::fs;
use std::path::{Path, PathBuf};

pub fn data_home() -> PathBuf {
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

pub fn default_data_dir() -> PathBuf {
    if let Ok(v) = std::env::var("RUBHYSANT_DATA_DIR") {
        if !v.trim().is_empty() {
            return PathBuf::from(v);
        }
    }
    if let Some(p) = read_data_dir_in(&data_home()) {
        return p;
    }
    data_home().join("data")
}

/// The chosen data directory is remembered in `<home>/data-dir.json`, so the
/// Manager can move the user data somewhere else without the user editing an
/// environment variable. `RUBHYSANT_DATA_DIR` still wins over the stored choice.
pub fn data_dir_file_in(home: &Path) -> PathBuf {
    home.join("data-dir.json")
}

pub fn read_data_dir_in(home: &Path) -> Option<PathBuf> {
    let raw = fs::read_to_string(data_dir_file_in(home)).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let p = v.get("path")?.as_str()?.trim().to_string();
    if p.is_empty() {
        return None;
    }
    Some(PathBuf::from(p))
}

pub fn write_data_dir_in(home: &Path, path: &Path) -> Result<(), String> {
    fs::create_dir_all(home).map_err(|e| e.to_string())?;
    let doc = serde_json::json!({ "path": path.display().to_string(), "updated_at": crate::now() });
    let file = data_dir_file_in(home);
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&doc).unwrap()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

pub fn write_data_dir(path: &Path) -> Result<(), String> {
    write_data_dir_in(&data_home(), path)
}

/// Why a directory the user picked cannot hold the user data.
#[derive(Debug)]
pub enum DataDirError {
    Empty,
    NotAbsolute,
    ParentRef,
    InsideVersions,
    IsManagerHome,
    NotADirectory,
    Unwritable(String),
    NotSaved(String),
}

impl DataDirError {
    /// The `err.manager.*` key an English-mode client translates, or `None`
    /// when the sentence carries an operating-system detail that cannot be
    /// translated (the Indonesian sentence is then the honest answer).
    pub fn key(&self) -> Option<&'static str> {
        match self {
            DataDirError::Empty => Some("err.manager.data_dir_required"),
            DataDirError::NotAbsolute => Some("err.manager.data_dir_absolute"),
            DataDirError::ParentRef => Some("err.manager.data_dir_parent"),
            DataDirError::InsideVersions => Some("err.manager.data_dir_versions"),
            DataDirError::IsManagerHome => Some("err.manager.data_dir_manager_home"),
            DataDirError::NotADirectory => Some("err.manager.data_dir_file"),
            DataDirError::Unwritable(_) | DataDirError::NotSaved(_) => None,
        }
    }

    pub fn message(&self) -> String {
        match self {
            DataDirError::Empty => "Path direktori data kosong.".to_string(),
            DataDirError::NotAbsolute => "Path direktori data harus absolut (contoh: /home/you/rubhysant-data).".to_string(),
            DataDirError::ParentRef => "Path direktori data tidak boleh memuat `..`.".to_string(),
            DataDirError::InsideVersions => {
                "Direktori data tidak boleh berada di dalam folder versi terpasang.".to_string()
            }
            DataDirError::IsManagerHome => {
                "Direktori data tidak boleh berupa folder manager itu sendiri: universe.json akan tercampur dengan current.json dan folder versi.".to_string()
            }
            DataDirError::NotADirectory => "Path itu adalah sebuah file, bukan direktori.".to_string(),
            DataDirError::Unwritable(e) => format!("Direktori data tidak dapat dipakai: {e}"),
            DataDirError::NotSaved(e) => format!("Pilihan direktori data tidak dapat disimpan: {e}"),
        }
    }
}

/// Expand a leading `~` against the user's home directory so a typed
/// `~/rubhysant-data` means what the user thinks it means.
fn expand_home(raw: &str) -> PathBuf {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .or_else(|_| std::env::var("APPDATA"))
        .unwrap_or_default();
    if raw == "~" {
        return PathBuf::from(home);
    }
    if let Some(rest) = raw.strip_prefix("~/").or_else(|| raw.strip_prefix("~\\")) {
        if !home.is_empty() {
            return PathBuf::from(home).join(rest);
        }
    }
    PathBuf::from(raw)
}

/// Check a data directory the user picked: an absolute path this process can
/// write to, never inside the manager home's `versions/` tree (release archives
/// and user data never mix) and never an existing file.
pub fn validate_data_dir(home: &Path, raw: &str) -> Result<PathBuf, DataDirError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(DataDirError::Empty);
    }
    let path = expand_home(trimmed);
    if path.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(DataDirError::ParentRef);
    }
    if !path.is_absolute() {
        return Err(DataDirError::NotAbsolute);
    }
    let versions = home.join("versions");
    if path == versions || path.starts_with(&versions) {
        return Err(DataDirError::InsideVersions);
    }
    // The manager home holds `current.json` and `versions/`; user data belongs in
    // a folder of its own (`<home>/data` by default), never in the home root.
    if path == home {
        return Err(DataDirError::IsManagerHome);
    }
    if path.is_file() {
        return Err(DataDirError::NotADirectory);
    }
    fs::create_dir_all(&path).map_err(|e| DataDirError::Unwritable(e.to_string()))?;
    // A directory can exist and still be read-only: write a probe file so the
    // answer is proven instead of assumed.
    let probe = path.join(".rubhysant-write-probe");
    fs::write(&probe, b"ok").map_err(|e| DataDirError::Unwritable(e.to_string()))?;
    let _ = fs::remove_file(&probe);
    Ok(path)
}

/// One diagnostic line from `rubhysant manager doctor`: what was checked,
/// whether it is ok / a warning / a failure, and the detail to show the user.
#[derive(Debug, Clone)]
pub struct DoctorCheck {
    pub name: &'static str,
    pub level: &'static str,
    pub detail: String,
}

impl DoctorCheck {
    fn ok(name: &'static str, detail: impl Into<String>) -> Self {
        Self { name, level: "ok", detail: detail.into() }
    }
    fn warn(name: &'static str, detail: impl Into<String>) -> Self {
        Self { name, level: "warn", detail: detail.into() }
    }
    fn fail(name: &'static str, detail: impl Into<String>) -> Self {
        Self { name, level: "fail", detail: detail.into() }
    }
}

/// Read-only-ish health checks for the manager home and the chosen data
/// directory: every answer is proven with a real path probe instead of assumed.
/// `doctor_ok` is false when any check failed (warnings keep exit code 0).
pub fn doctor_checks(home: &Path, data_dir: &Path) -> Vec<DoctorCheck> {
    let mut out = Vec::new();
    match fs::create_dir_all(home).and_then(|_| fs::write(home.join(".rubhysant-home-probe"), b"ok")) {
        Ok(_) => {
            let _ = fs::remove_file(home.join(".rubhysant-home-probe"));
            out.push(DoctorCheck::ok("manager-home", format!("{} (dapat ditulis)", home.display())));
        }
        Err(e) => out.push(DoctorCheck::fail("manager-home", format!("{} tidak dapat ditulis: {e}", home.display()))),
    }
    let choice = data_dir_file_in(home);
    if choice.exists() {
        match read_data_dir_in(home) {
            Some(p) => out.push(DoctorCheck::ok("data-dir-choice", format!("data-dir.json -> {}", p.display()))),
            None => out.push(DoctorCheck::fail("data-dir-choice", format!("{} tidak dapat dibaca atau rusak", choice.display()))),
        }
    } else {
        out.push(DoctorCheck::ok("data-dir-choice", "bawaan / RUBHYSANT_DATA_DIR (tidak ada data-dir.json)"));
    }
    match validate_data_dir(home, &data_dir.display().to_string()) {
        Ok(dir) => out.push(DoctorCheck::ok("data-dir", format!("{} (dapat ditulis)", dir.display()))),
        Err(e) => out.push(DoctorCheck::fail("data-dir", e.message())),
    }
    let pointer = home.join("current.json");
    if pointer.exists() {
        match read_current_in(home) {
            Some((tag, dir)) if dir.is_dir() => out.push(DoctorCheck::ok("active-version", format!("{tag} -> {}", dir.display()))),
            Some((tag, dir)) => out.push(DoctorCheck::fail("active-version", format!("{tag} menunjuk {} yang tidak ada", dir.display()))),
            None => out.push(DoctorCheck::fail("active-version", format!("{} rusak atau tanpa tag", pointer.display()))),
        }
    } else {
        out.push(DoctorCheck::warn("active-version", "belum ada versi aktif (pakai `rubhysant manager install <tag>`)"));
    }
    let installed = installed_versions_in(home);
    out.push(DoctorCheck::ok("versions", if installed.is_empty() { "belum ada versi terpasang".to_string() } else { format!("{} terpasang: {}", installed.len(), installed.join(", ")) }));
    out
}

pub fn doctor_ok(checks: &[DoctorCheck]) -> bool {
    !checks.iter().any(|c| c.level == "fail")
}

pub fn versions_root() -> PathBuf {
    data_home().join("versions")
}

pub fn current_file() -> PathBuf {
    data_home().join("current.json")
}

pub fn read_current() -> Option<(String, PathBuf)> {
    read_current_in(&data_home())
}

pub fn read_current_in(home: &Path) -> Option<(String, PathBuf)> {
    let raw = fs::read_to_string(home.join("current.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let tag = v.get("tag")?.as_str()?.to_string();
    let dir = v
        .get("dir")
        .and_then(|d| d.as_str())
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join("versions").join(&tag));
    Some((tag, dir))
}

pub fn write_current_in(home: &Path, tag: &str, dir: &Path) -> Result<(), String> {
    fs::create_dir_all(home).map_err(|e| e.to_string())?;
    let doc = serde_json::json!({ "tag": tag, "dir": dir.display().to_string(), "updated_at": crate::now() });
    let file = home.join("current.json");
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&doc).unwrap()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

pub fn write_current(tag: &str, dir: &Path) -> Result<(), String> {
    write_current_in(&data_home(), tag, dir)
}

/// A release tag must be a single safe path component: it is used verbatim as
/// a directory name under `versions/`, so `.`, `..`, separators and blank
/// names are rejected instead of resolving to the home or data directory.
pub fn valid_tag(tag: &str) -> bool {
    let mut chars = tag.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphanumeric() => {}
        _ => return false,
    }
    tag.len() <= 40 && chars.all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
}

pub fn installed_versions_in(home: &Path) -> Vec<String> {
    let mut tags: Vec<String> = fs::read_dir(home.join("versions"))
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

pub fn installed_versions() -> Vec<String> {
    installed_versions_in(&data_home())
}

pub fn platform_slug() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "windows-x86_64"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "linux-x86_64"
    }
}

pub fn archive_name(tag: &str, slug: &str) -> String {
    if slug.starts_with("windows") {
        format!("rubhysant-{tag}-{slug}.zip")
    } else {
        format!("rubhysant-{tag}-{slug}.tar.gz")
    }
}

pub fn release_base(tag: &str) -> String {
    std::env::var("RUBHYSANT_RELEASE_BASE")
        .unwrap_or_else(|_| format!("https://github.com/tonhabits/rubhysant/releases/download/{tag}"))
        .trim_end_matches('/')
        .to_string()
}

fn download(url: &str, dest: &Path) -> Result<(), String> {
    let status = std::process::Command::new("curl")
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

pub fn sha256_file(path: &Path) -> Result<String, String> {
    use sha2::{Digest, Sha256};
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

/// Download, verify and install a release archive, then point `current.json` at
/// it. The user data directory is never touched. Shared by the CLI
/// (`rubhysant manager install`) and `POST /api/manager/install`.
pub fn install(tag: &str) -> Result<String, String> {
    install_with(tag, &release_base(tag), &data_home(), &default_data_dir())
}

pub fn install_with(tag: &str, base: &str, home: &Path, data_dir: &Path) -> Result<String, String> {
    if !valid_tag(tag) {
        return Err(format!("tag rilis tidak valid: {tag}"));
    }
    let slug = platform_slug();
    let file = archive_name(tag, slug);
    let base = base.trim_end_matches('/');
    let work = std::env::temp_dir().join(format!("rubhysant-install-{tag}-{}-{}", std::process::id(), crate::now_ms()));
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
    let mut tar = std::process::Command::new("tar");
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
    let versions = home.join("versions");
    fs::create_dir_all(&versions).map_err(|e| e.to_string())?;
    let dest = versions.join(tag);
    let staging = versions.join(format!(".{tag}.new"));
    let _ = fs::remove_dir_all(&staging);
    copy_dir_all(&extracted, &staging)?;
    if dest.exists() {
        let old = versions.join(format!(".{tag}.old"));
        let _ = fs::remove_dir_all(&old);
        fs::rename(&dest, &old).map_err(|e| e.to_string())?;
        fs::rename(&staging, &dest).map_err(|e| e.to_string())?;
        let _ = fs::remove_dir_all(&old);
    } else {
        fs::rename(&staging, &dest).map_err(|e| e.to_string())?;
    }
    write_current_in(home, tag, &dest)?;
    cleanup(&work);
    Ok(format!(
        "Terpasang {tag} (sha256 {actual} OK) -> {}\nVersi aktif: {tag}. Data pengguna tetap di {} dan tidak disentuh.\nJalankan versi aktif dari: {}",
        dest.display(),
        data_dir.display(),
        dest.join(if cfg!(target_os = "windows") { "rubhysant.exe" } else { "rubhysant" }).display()
    ))
}

#[cfg(test)]
mod tests {
    use super::valid_tag;

    #[test]
    fn chosen_data_dir_is_stored_validated_and_never_inside_versions() {
        let root = std::env::temp_dir().join(format!("rubhysant-datadir-test-{}-{}", std::process::id(), crate::now_ms()));
        let home = root.join("home");
        std::fs::create_dir_all(home.join("versions")).unwrap();

        // Nothing chosen yet, so the default is <home>/data.
        assert!(super::read_data_dir_in(&home).is_none());

        // A fresh folder is created and probed for writability.
        let picked = root.join("user-data");
        let ok = super::validate_data_dir(&home, &picked.display().to_string()).expect("a writable absolute folder is accepted");
        assert_eq!(ok, picked);
        assert!(picked.is_dir(), "the picked folder is created");
        assert!(!picked.join(".rubhysant-write-probe").exists(), "the write probe is cleaned up");
        super::write_data_dir_in(&home, &ok).expect("the choice is stored");
        assert_eq!(super::read_data_dir_in(&home).as_deref(), Some(picked.as_path()));
        assert!(home.join("data-dir.json").is_file());

        // The stored choice survives a re-read through the same file and is what
        // `default_data_dir` would hand to the next launch when no env var wins.
        let doc: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(home.join("data-dir.json")).unwrap()).unwrap();
        assert_eq!(doc["path"], serde_json::json!(picked.display().to_string()));
        assert!(doc["updated_at"].as_i64().unwrap() > 0);

        // Paths a user can mistype are refused instead of silently landing somewhere odd.
        assert!(matches!(super::validate_data_dir(&home, "   "), Err(super::DataDirError::Empty)));
        assert!(matches!(super::validate_data_dir(&home, "rubhysant-data"), Err(super::DataDirError::NotAbsolute)));
        assert!(matches!(super::validate_data_dir(&home, "/tmp/../etc/rubhysant"), Err(super::DataDirError::ParentRef)));
        let inside = home.join("versions").join("v0.4.7");
        assert!(matches!(super::validate_data_dir(&home, &inside.display().to_string()), Err(super::DataDirError::InsideVersions)));
        // The manager home root holds current.json and versions/, so user data
        // may not be parked on top of it.
        assert!(matches!(super::validate_data_dir(&home, &home.display().to_string()), Err(super::DataDirError::IsManagerHome)));
        let file = root.join("not-a-dir.txt");
        std::fs::write(&file, b"x").unwrap();
        assert!(matches!(super::validate_data_dir(&home, &file.display().to_string()), Err(super::DataDirError::NotADirectory)));

        // Each refusal carries the key an English client can translate, and the
        // Indonesian sentence stays as the stored fallback.
        assert_eq!(super::DataDirError::InsideVersions.key(), Some("err.manager.data_dir_versions"));
        assert!(super::DataDirError::NotAbsolute.message().contains("absolut"));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn tag_must_be_a_safe_path_component() {
        for ok in ["v0.2.1", "v1.0.0-rc.1", "nightly_7"] {
            assert!(valid_tag(ok), "{ok} should be accepted");
        }
        for bad in ["", ".", "..", "../etc", "a/b", "v1\\x", " v0.2.1", "-x", ".hidden"] {
            assert!(!valid_tag(bad), "{bad} should be rejected");
        }
        assert!(!valid_tag(&"v".repeat(41)));
    }

    #[test]
    fn install_verifies_checksum_and_switches_pointer() {
        let slug = super::platform_slug();
        let tag = "v9.9.9";
        let root = std::env::temp_dir().join(format!("rubhysant-mgr-test-{}-{}", std::process::id(), crate::now_ms()));
        let pkg = root.join("pkg");
        let release = root.join("release");
        let home = root.join("home");
        let data = home.join("data");
        let app_dir = pkg.join(format!("rubhysant-{tag}-{slug}"));
        std::fs::create_dir_all(app_dir.join("web")).unwrap();
        std::fs::write(app_dir.join("rubhysant"), b"#!/bin/sh\necho test\n").unwrap();
        std::fs::write(app_dir.join("web/index.html"), b"<html>ok</html>").unwrap();
        std::fs::create_dir_all(&release).unwrap();
        let file = super::archive_name(tag, slug);
        let archive = release.join(&file);
        let status = std::process::Command::new("tar")
            .args(["-czf"])
            .arg(&archive)
            .arg("-C")
            .arg(&pkg)
            .arg(format!("rubhysant-{tag}-{slug}"))
            .status()
            .expect("tar");
        assert!(status.success(), "tar must create the test archive");
        let sha = super::sha256_file(&archive).unwrap();
        std::fs::write(release.join("SHA256SUMS-packages"), format!("{sha}  {file}\n")).unwrap();
        let base = format!("file://{}", release.display());
        let out = super::install_with(tag, &base, &home, &data).expect("install from local release");
        assert!(out.contains("sha256") && out.contains("OK"), "{out}");
        assert!(home.join("versions").join(tag).join("rubhysant").is_file());
        assert!(home.join("versions").join(tag).join("web/index.html").is_file());
        let (active, dir) = super::read_current_in(&home).expect("current pointer");
        assert_eq!(active, tag);
        assert_eq!(dir, home.join("versions").join(tag));
        assert!(!data.exists(), "install must not create or touch the data dir");

        // A tampered archive must fail before anything is written.
        let home2 = root.join("home2");
        std::fs::write(release.join("SHA256SUMS-packages"), format!("{}  {file}\n", "0".repeat(64))).unwrap();
        let err = super::install_with(tag, &base, &home2, &data).expect_err("checksum mismatch must abort");
        assert!(err.contains("sha256 tidak cocok"), "{err}");
        assert!(!home2.join("versions").join(tag).exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn doctor_reports_healthy_home_and_broken_state() {
        let root = std::env::temp_dir().join(format!("rubhysant-doctor-test-{}-{}", std::process::id(), crate::now_ms()));
        let home = root.join("home");
        let data = home.join("data");
        let checks = super::doctor_checks(&home, &data);
        assert!(super::doctor_ok(&checks), "a fresh home should have no failures: {:?}", checks);
        assert!(checks.iter().any(|c| c.name == "active-version" && c.level == "warn"));
        assert!(checks.iter().any(|c| c.name == "data-dir" && c.level == "ok"));
        // A corrupt pointer and a corrupt choice file are reported as failures.
        std::fs::write(home.join("current.json"), b"{not json").unwrap();
        std::fs::write(super::data_dir_file_in(&home), b"not json").unwrap();
        let broken = super::doctor_checks(&home, &data);
        assert!(!super::doctor_ok(&broken));
        assert!(broken.iter().any(|c| c.name == "active-version" && c.level == "fail"));
        assert!(broken.iter().any(|c| c.name == "data-dir-choice" && c.level == "fail"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
