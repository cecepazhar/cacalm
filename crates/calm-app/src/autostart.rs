//! "Start with the computer": on by default, switched in Settings.
//!
//! Installer, portable, Linux and macOS copies use tauri-plugin-autostart, which adds
//! `LAUNCH_ARG`. The Microsoft Store package may not write the `Run` registry key, so it
//! uses the StartupTask declared in packaging/msix/appxmanifest.template.xml instead.
//!
//! The Store package is enabled by the manifest; other copies enable themselves once, on
//! their first run, so a later "off" is never overridden.
//!
//! A login launch stays in the tray: no splash and no window until the user opens it.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};

pub const LAUNCH_ARG: &str = "--autostart";

/// Written just before an update installs. The relaunch repeats the old arguments,
/// including `LAUNCH_ARG`, but someone who just pressed "Install" expects the window.
const SHOW_ONCE_FILE: &str = "show-after-update";

static START_HIDDEN: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Autostart {
    On,
    Off,
    /// Turned off in Windows Settings / Task Manager or by policy; the app may not undo it.
    Blocked,
}

/// Whether the main window must stay hidden during this launch.
pub fn start_hidden() -> bool {
    START_HIDDEN.load(Ordering::SeqCst)
}

/// Decides once, at startup. Without a working tray icon a hidden window would leave the
/// user no visible way in, so then the window opens normally.
#[cfg(desktop)]
pub fn init(tray_visible: bool) -> bool {
    let show_once = show_once_path().is_some_and(|p| std::fs::remove_file(p).is_ok());
    let hidden = tray_visible && !show_once && launched_at_login();
    START_HIDDEN.store(hidden, Ordering::SeqCst);
    hidden
}

#[cfg(desktop)]
fn show_once_path() -> Option<std::path::PathBuf> {
    Some(calm_core::paths::app_data_dir().ok()?.join(SHOW_ONCE_FILE))
}

/// Makes the next launch show its window even if it repeats `LAUNCH_ARG`.
#[cfg(desktop)]
pub fn set_show_once(on: bool) {
    if let Some(path) = show_once_path() {
        let _ = if on { std::fs::write(path, "") } else { std::fs::remove_file(path) };
    }
}

/// Marks that the default has been applied to this user.
const DEFAULT_APPLIED_FILE: &str = "autostart-default-applied";

/// Turns autostart on once for installer, portable, Linux and macOS copies. Debug builds
/// are skipped so a development run never registers itself.
#[cfg(desktop)]
pub fn enable_by_default(app: &tauri::AppHandle) {
    use tauri_plugin_autostart::ManagerExt;
    if cfg!(debug_assertions) || crate::updates::is_store_package() {
        return;
    }
    let Ok(dir) = calm_core::paths::app_data_dir() else {
        return;
    };
    let marker = dir.join(DEFAULT_APPLIED_FILE);
    if marker.exists() {
        return;
    }
    match app.autolaunch().enable() {
        Ok(()) => {
            let _ = std::fs::write(marker, "");
        }
        Err(e) => eprintln!("Failed to enable autostart: {e}"),
    }
}

pub fn is_login_launch(args: &[String]) -> bool {
    args.iter().skip(1).any(|a| a == LAUNCH_ARG)
}

#[cfg(desktop)]
fn launched_at_login() -> bool {
    #[cfg(windows)]
    if crate::updates::is_store_package() {
        return store::launched_at_login();
    }
    is_login_launch(&std::env::args().collect::<Vec<_>>())
}

#[tauri::command]
pub async fn autostart_status(
    #[allow(unused_variables)] app: tauri::AppHandle,
) -> Result<Autostart, String> {
    #[cfg(windows)]
    if crate::updates::is_store_package() {
        return store::run(store::status).await;
    }
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        let on = app.autolaunch().is_enabled().map_err(|e| e.to_string())?;
        Ok(if on { Autostart::On } else { Autostart::Off })
    }
    #[cfg(not(desktop))]
    Err("not supported".into())
}

/// Returns the state that is really in effect afterwards.
#[tauri::command]
pub async fn set_autostart(
    #[allow(unused_variables)] app: tauri::AppHandle,
    #[allow(unused_variables)] on: bool,
) -> Result<Autostart, String> {
    #[cfg(windows)]
    if crate::updates::is_store_package() {
        return store::run(move || store::set(on)).await;
    }
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;
        let manager = app.autolaunch();
        if on { manager.enable() } else { manager.disable() }.map_err(|e| e.to_string())?;
    }
    autostart_status(app).await
}

#[cfg(windows)]
mod store {
    use super::Autostart;
    use windows::ApplicationModel::Activation::ActivationKind;
    use windows::ApplicationModel::{AppInstance, StartupTask, StartupTaskState};
    use windows::core::{Result, h};

    /// The WinRT calls block, so they run off the UI thread.
    pub async fn run(
        f: impl FnOnce() -> Result<Autostart> + Send + 'static,
    ) -> std::result::Result<Autostart, String> {
        tauri::async_runtime::spawn_blocking(f)
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())
    }

    pub fn launched_at_login() -> bool {
        AppInstance::GetActivatedEventArgs()
            .and_then(|args| args.Kind())
            .is_ok_and(|kind| kind == ActivationKind::StartupTask)
    }

    /// Must match `TaskId` in appxmanifest.template.xml.
    fn task() -> Result<StartupTask> {
        StartupTask::GetAsync(h!("CACalmStartup"))?.join()
    }

    fn from_state(state: StartupTaskState) -> Autostart {
        match state {
            StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy => Autostart::On,
            StartupTaskState::Disabled => Autostart::Off,
            _ => Autostart::Blocked,
        }
    }

    pub fn status() -> Result<Autostart> {
        Ok(from_state(task()?.State()?))
    }

    pub fn set(on: bool) -> Result<Autostart> {
        let task = task()?;
        if on {
            return Ok(from_state(task.RequestEnableAsync()?.join()?));
        }
        task.Disable()?;
        Ok(from_state(task.State()?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_launch_argument_counts_as_login() {
        let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(is_login_launch(&args(&["CACalm.exe", "--autostart"])));
        assert!(!is_login_launch(&args(&["CACalm.exe"])));
        assert!(!is_login_launch(&args(&["--autostart"])));
        assert!(!is_login_launch(&args(&["CACalm.exe", "--autostart=1"])));
    }
}
