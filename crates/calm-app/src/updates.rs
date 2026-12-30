//! Opt-in check for a newer CACalm release on GitHub.
//!
//! CACalm promises to work offline, so this only runs when the user turned it on or
//! pressed "Check now". It asks GitHub for the public release list, sends nothing about
//! the user, and never downloads or installs anything. Copies installed from the
//! Microsoft Store are updated by the Store and never check.

use serde::{Deserialize, Serialize};

const RELEASES_API: &str = "https://api.github.com/repos/cecepazhar/cacalm/releases?per_page=30";
const RELEASE_PAGE: &str = "https://github.com/cecepazhar/cacalm/releases/tag/";

#[derive(Debug, Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub url: String,
}

/// `v1.2.3` or `1.2.3`; anything else (e.g. `windows-setup-20261217`) is not a version.
fn parse_version(tag: &str) -> Option<(u32, u32, u32)> {
    let mut parts = tag.strip_prefix('v').unwrap_or(tag).split('.');
    let mut next = || -> Option<u32> {
        let p = parts.next()?;
        if p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        p.parse().ok()
    };
    let v = (next()?, next()?, next()?);
    parts.next().is_none().then_some(v)
}

/// The highest published version above `current`, if any. GitHub's "latest" release is
/// not used because notes-only releases without a version can hold that spot.
fn newest(releases: &[Release], current: &str) -> Option<UpdateInfo> {
    let current = parse_version(current)?;
    releases
        .iter()
        .filter(|r| !r.draft && !r.prerelease)
        .filter_map(|r| parse_version(&r.tag_name).map(|v| (v, r)))
        .filter(|(v, _)| *v > current)
        .max_by_key(|(v, _)| *v)
        .map(|((a, b, c), r)| UpdateInfo {
            version: format!("{a}.{b}.{c}"),
            url: format!("{RELEASE_PAGE}{}", r.tag_name),
        })
}

/// True when running from an MSIX package (Microsoft Store).
#[cfg(windows)]
pub fn is_store_package() -> bool {
    use windows::Win32::Foundation::APPMODEL_ERROR_NO_PACKAGE;
    use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
    let mut len = 0u32;
    // SAFETY: with no buffer the call only reports the required length.
    unsafe { GetCurrentPackageFullName(&mut len, None) != APPMODEL_ERROR_NO_PACKAGE }
}

#[cfg(not(windows))]
pub fn is_store_package() -> bool {
    false
}

/// Whether this copy should offer the update check at all.
#[tauri::command]
pub fn update_check_supported() -> bool {
    cfg!(desktop) && !is_store_package()
}

/// Returns the newer release, or `null` when CACalm is up to date.
#[tauri::command]
pub async fn check_for_update() -> Result<Option<UpdateInfo>, String> {
    if !update_check_supported() {
        return Ok(None);
    }
    #[cfg(desktop)]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let agent: ureq::Agent = ureq::Agent::config_builder()
                .timeout_global(Some(std::time::Duration::from_secs(15)))
                .https_only(true)
                .tls_config(
                    ureq::tls::TlsConfig::builder()
                        .provider(ureq::tls::TlsProvider::NativeTls)
                        .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                        .build(),
                )
                .build()
                .into();
            let releases: Vec<Release> = agent
                .get(RELEASES_API)
                .header("User-Agent", "CACalm")
                .header("Accept", "application/vnd.github+json")
                .call()
                .map_err(|e| e.to_string())?
                .body_mut()
                .read_json()
                .map_err(|e| e.to_string())?;
            Ok(newest(&releases, env!("CARGO_PKG_VERSION")))
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(desktop))]
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rel(tag: &str) -> Release {
        Release { tag_name: tag.into(), draft: false, prerelease: false }
    }

    #[test]
    fn only_plain_versions_parse() {
        assert_eq!(parse_version("v1.1.13"), Some((1, 1, 13)));
        assert_eq!(parse_version("0.1.1"), Some((0, 1, 1)));
        for bad in ["windows-setup-20261217", "v1.2", "v1.2.3.4", "v1.2.3-beta", "v+1.2.3", ""] {
            assert_eq!(parse_version(bad), None, "{bad}");
        }
    }

    #[test]
    fn picks_the_highest_published_version() {
        let mut beta = rel("v3.0.0");
        beta.prerelease = true;
        let mut draft = rel("v4.0.0");
        draft.draft = true;
        let list = [rel("windows-setup-20261217"), rel("v1.2.9"), rel("v1.2.10"), beta, draft];
        let up = newest(&list, "1.1.13").unwrap();
        assert_eq!(up.version, "1.2.10");
        assert!(up.url.ends_with("/releases/tag/v1.2.10"));
        assert_eq!(newest(&list, "1.2.10"), None);
    }
}
