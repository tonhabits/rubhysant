//! Release manager state shared by the CLI and the `/api/manager` endpoints.
//!
//! Layout under the manager home (`RUBHYSANT_HOME` or the per-user data dir):
//! - `versions/<tag>/` — extracted release archives (never user data)
//! - `current.json` — active version pointer
//! - `data/` — stable user data directory (default for serve/desktop)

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
    data_home().join("data")
}

pub fn versions_root() -> PathBuf {
    data_home().join("versions")
}

pub fn current_file() -> PathBuf {
    data_home().join("current.json")
}

pub fn read_current() -> Option<(String, PathBuf)> {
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

pub fn write_current(tag: &str, dir: &Path) -> Result<(), String> {
    fs::create_dir_all(data_home()).map_err(|e| e.to_string())?;
    let doc = serde_json::json!({ "tag": tag, "dir": dir.display().to_string(), "updated_at": crate::now() });
    let tmp = current_file().with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&doc).unwrap()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, current_file()).map_err(|e| e.to_string())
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

pub fn installed_versions() -> Vec<String> {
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

#[cfg(test)]
mod tests {
    use super::valid_tag;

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
}
