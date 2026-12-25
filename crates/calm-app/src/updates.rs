//! Opt-in check for a newer CACalm release on GitHub, and installing it on request.
//!
//! CACalm promises to work offline, so the check only runs when the user turned it on or
//! pressed "Check now". It asks GitHub for the public release list and sends nothing about
//! the user. Copies installed from the Microsoft Store are updated by the Store and never
//! check.
//!
//! Nothing is downloaded until the user presses "Install & restart". The Windows installer
//! version and the AppImage can then replace themselves; the package must carry a valid
//! signature for `plugins.updater.pubkey` in tauri.conf.json. Other copies (portable, deb,
//! rpm, macOS), and builds without that key, only link to the release page.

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
    /// This copy can install the release itself.
    pub installable: bool,
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Progress {
    pub downloaded: u64,
    pub total: Option<u64>,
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
            installable: false,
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

/// Whether this copy can replace itself with a downloaded release.
#[cfg(desktop)]
fn can_install(app: &tauri::AppHandle) -> bool {
    let has_key = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|u| u["pubkey"].as_str())
        .is_some_and(|k| !k.is_empty());
    #[cfg(windows)]
    let own_installer = {
        // Only the NSIS installer puts an uninstaller next to the exe; the portable copy
        // would otherwise turn into a second, installed CACalm.
        std::env::current_exe().is_ok_and(|exe| exe.with_file_name("uninstall.exe").is_file())
    };
    #[cfg(target_os = "linux")]
    let own_installer = {
        use tauri::Manager;
        app.env().appimage.is_some()
    };
    #[cfg(not(any(windows, target_os = "linux")))]
    let own_installer = false;
    has_key && own_installer && update_check_supported()
}

#[cfg(desktop)]
fn releases_api() -> String {
    // Lets a debug build be tested against a local server.
    #[cfg(debug_assertions)]
    if let Ok(url) = std::env::var("CACALM_RELEASES_API") {
        return url;
    }
    RELEASES_API.into()
}

/// The signed update manifest of one release. Built from the chosen release rather than
/// GitHub's `releases/latest`, which can point at a notes-only release.
#[cfg(desktop)]
fn manifest_url(update: &UpdateInfo) -> String {
    #[cfg(debug_assertions)]
    if let Ok(url) = std::env::var("CACALM_UPDATE_MANIFEST") {
        return url;
    }
    format!("{}/latest.json", update.url.replace("/releases/tag/", "/releases/download/"))
}

#[cfg(desktop)]
async fn find_newest() -> Result<Option<UpdateInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(std::time::Duration::from_secs(15)))
            .https_only(!cfg!(debug_assertions))
            .tls_config(
                ureq::tls::TlsConfig::builder()
                    .provider(ureq::tls::TlsProvider::NativeTls)
                    .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                    .build(),
            )
            .build()
            .into();
        let releases: Vec<Release> = agent
            .get(releases_api())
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

/// Returns the newer release, or `null` when CACalm is up to date.
#[tauri::command]
pub async fn check_for_update(
    #[allow(unused_variables)] app: tauri::AppHandle,
) -> Result<Option<UpdateInfo>, String> {
    if !update_check_supported() {
        return Ok(None);
    }
    #[cfg(desktop)]
    {
        let installable = can_install(&app);
        Ok(find_newest().await?.map(|u| UpdateInfo { installable, ..u }))
    }
    #[cfg(not(desktop))]
    Ok(None)
}

/// Downloads the newest release, verifies its signature, installs it and restarts CACalm.
/// Only returns when something failed; the running version is then left as it was.
#[tauri::command]
pub async fn install_update(
    #[allow(unused_variables)] app: tauri::AppHandle,
    #[allow(unused_variables)] on_progress: tauri::ipc::Channel<Progress>,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_updater::UpdaterExt;
        use tauri_plugin_window_state::AppHandleExt;

        if !can_install(&app) {
            return Err("this copy cannot update itself".into());
        }
        let newest = find_newest().await?.ok_or("already up to date")?;
        let manifest = manifest_url(&newest).parse().map_err(|_| "bad manifest URL")?;
        let handle = app.clone();
        let update = app
            .updater_builder()
            .endpoints(vec![manifest])
            .map_err(|e| e.to_string())?
            // Windows: the plugin starts the installer and ends this process.
            .on_before_exit(move || {
                let _ = handle.save_window_state(crate::window_state_flags());
                handle.cleanup_before_exit();
            })
            .build()
            .map_err(|e| e.to_string())?
            .check()
            .await
            .map_err(|e| e.to_string())?
            .ok_or("the release has no newer package")?;

        let mut downloaded = 0u64;
        let package = update
            .download(
                |chunk, total| {
                    downloaded += chunk as u64;
                    let _ = on_progress.send(Progress { downloaded, total });
                },
                || {},
            )
            .await
            .map_err(|e| e.to_string())?;

        crate::autostart::set_show_once(true);
        if let Err(e) = update.install(package) {
            crate::autostart::set_show_once(false);
            return Err(e.to_string());
        }
        app.restart();
    }
    #[cfg(not(desktop))]
    Err("not supported".into())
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
        assert_eq!(
            manifest_url(&up),
            "https://github.com/cecepazhar/cacalm/releases/download/v1.2.10/latest.json"
        );
        assert_eq!(newest(&list, "1.2.10"), None);
    }
}
