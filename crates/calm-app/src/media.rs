//! Windows media controls (SMTC): the play/pause key on keyboards and headsets, and
//! the CACalm entry in the Windows media flyout.
//!
//! CACalm plays through Web Audio, which WebView2 does not announce to Windows, so the
//! native window registers itself. Buttons are forwarded to the page as `media-button`
//! events; the page reports what is playing through `media_update`.

#[cfg(windows)]
mod imp {
    use std::sync::Mutex;
    use tauri::{Emitter, Manager};
    use windows::Foundation::TypedEventHandler;
    use windows::Media::{
        MediaPlaybackStatus, MediaPlaybackType, SystemMediaTransportControls,
        SystemMediaTransportControlsButton, SystemMediaTransportControlsButtonPressedEventArgs,
    };
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::ISystemMediaTransportControlsInterop;
    use windows::core::{HSTRING, factory};

    #[derive(Default)]
    pub struct Controls(Mutex<Option<SystemMediaTransportControls>>);

    fn create(window: &tauri::WebviewWindow) -> Result<SystemMediaTransportControls, String> {
        let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0);
        let app = window.app_handle().clone();
        let register = || -> windows::core::Result<SystemMediaTransportControls> {
            let interop =
                factory::<SystemMediaTransportControls, ISystemMediaTransportControlsInterop>()?;
            // SAFETY: `hwnd` is the live main window, owned by this process.
            let smtc: SystemMediaTransportControls = unsafe { interop.GetForWindow(hwnd)? };
            smtc.SetIsPlayEnabled(true)?;
            smtc.SetIsPauseEnabled(true)?;
            smtc.SetIsStopEnabled(true)?;
            smtc.ButtonPressed(&TypedEventHandler::<
                SystemMediaTransportControls,
                SystemMediaTransportControlsButtonPressedEventArgs,
            >::new(move |_, args| {
                let Some(args) = args.as_ref() else {
                    return Ok(());
                };
                let button = match args.Button()? {
                    SystemMediaTransportControlsButton::Play => "play",
                    SystemMediaTransportControlsButton::Pause
                    | SystemMediaTransportControlsButton::Stop => "pause",
                    _ => return Ok(()),
                };
                let _ = app.emit_to("main", "media-button", button);
                Ok(())
            }))?;
            // Hidden until the first sound plays.
            smtc.SetIsEnabled(false)?;
            Ok(smtc)
        };
        register().map_err(|e| e.to_string())
    }

    pub fn install(window: &tauri::WebviewWindow) {
        let controls = Controls::default();
        match create(window) {
            Ok(smtc) => {
                if let Ok(mut slot) = controls.0.lock() {
                    *slot = Some(smtc);
                }
            }
            Err(e) => eprintln!("Media controls unavailable: {e}"),
        }
        window.app_handle().manage(controls);
    }

    pub fn update(app: &tauri::AppHandle, title: &str, playing: bool) -> Result<(), String> {
        let Some(state) = app.try_state::<Controls>() else {
            return Ok(());
        };
        let slot = state.0.lock().map_err(|e| e.to_string())?;
        let Some(smtc) = slot.as_ref() else {
            return Ok(());
        };
        let apply = || -> windows::core::Result<()> {
            // Nothing selected: leave the flyout.
            smtc.SetIsEnabled(!title.is_empty())?;
            smtc.SetPlaybackStatus(if playing {
                MediaPlaybackStatus::Playing
            } else {
                MediaPlaybackStatus::Paused
            })?;
            let display = smtc.DisplayUpdater()?;
            display.SetType(MediaPlaybackType::Music)?;
            let music = display.MusicProperties()?;
            music.SetTitle(&HSTRING::from(title))?;
            music.SetArtist(&HSTRING::from("CACalm"))?;
            display.Update()
        };
        apply().map_err(|e| e.to_string())
    }
}

/// Registers the media controls for the main window. Failure only means no media keys.
pub fn install(window: &tauri::WebviewWindow) {
    #[cfg(windows)]
    imp::install(window);
    #[cfg(not(windows))]
    let _ = window;
}

/// The page reports the current mix name and whether it is playing.
///
/// `async` keeps it off the UI thread: Windows handles these calls in another process, so
/// a slow answer must not stall the window.
#[tauri::command]
pub async fn media_update(app: tauri::AppHandle, title: String, playing: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        let title: String = title.chars().take(200).collect();
        imp::update(&app, &title, playing)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, title, playing);
        Ok(())
    }
}
