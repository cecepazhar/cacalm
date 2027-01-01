use calm_core::{PomodoroTimer, PresetManager, SoundLibrary};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

use calm_core::remote::{self, Remote};

/// The remote address among the launch arguments: `None` for an ordinary launch,
/// `Some(None)` for a `cacalm:` address that is not one of ours.
fn remote_request(args: &[String]) -> Option<Option<Remote>> {
    args.iter()
        .skip(1)
        .find(|a| a.to_ascii_lowercase().starts_with(remote::SCHEME))
        .map(|a| remote::parse(a))
}

/// Set when CACalm was started by `cacalm://play`; the page takes it once it can play.
static PLAY_ON_START: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn take_remote_play() -> bool {
    PLAY_ON_START.swap(false, Ordering::SeqCst)
}

pub mod autostart;
pub mod commands;
pub mod splash;
pub mod window;
pub mod media;
pub mod memory;
pub mod native_out;
pub mod settings;
pub mod shortcuts;
pub mod tray;
pub mod updates;

pub use commands::{
    delete_preset, delete_sound, get_app_version, get_settings, get_timer_snapshot, import_sound,
    list_presets, list_sounds, load_preset, minimize_to_tray, open_external, set_sound_playing, open_main_window, read_sound_file,
    save_preset, set_shortcuts_enabled, set_tray_enabled, timer_pause, timer_reset, timer_resume,
    timer_skip, timer_tick, toggle_shortcuts, toggle_timer_state, toggle_tray, update_settings,
    window_close, window_is_maximized, window_set_fullscreen, app_quit, system_power, backup_write, backup_read, window_maximize, window_minimize, window_start_dragging,
};

/// Set when the user explicitly quits, so the close-to-tray handler lets the
/// window close instead of hiding it.
pub static QUITTING: AtomicBool = AtomicBool::new(false);

/// Whether the WebView currently has sounds playing (reported by the UI).
pub static SOUND_PLAYING: AtomicBool = AtomicBool::new(false);

/// Fully quits CACalm (tray "Quit").
pub fn quit_app<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    QUITTING.store(true, Ordering::SeqCst);
    // Quitting from a full-screen mode must not save a full-screen sized window.
    #[cfg(desktop)]
    if let Some(w) = app.get_webview_window("main")
        && w.is_fullscreen().unwrap_or(false)
    {
        commands::apply_fullscreen(&w, false);
    }
    for (_, w) in app.webview_windows() {
        let _ = w.destroy();
    }
    app.exit(0);
}

/// Remembers size, position and maximized state. First launch uses tauri.conf.json
/// (maximized). VISIBLE is excluded: the window stays hidden until the boot splash
/// has painted, so the user never sees a blank WebView. FULLSCREEN is excluded:
/// full screen belongs to an open mode, never to the next launch.
#[cfg(desktop)]
pub fn window_state_flags() -> tauri_plugin_window_state::StateFlags {
    use tauri_plugin_window_state::StateFlags;
    StateFlags::all() & !StateFlags::VISIBLE & !StateFlags::FULLSCREEN
}

/// Tauri managed state — holds the live engine instances and app settings.
pub struct AppState {
    pub timer: Mutex<PomodoroTimer>,
    pub library: Result<SoundLibrary, String>,
    pub preset_mgr: Result<PresetManager, String>,
    pub settings: Mutex<settings::AppSettings>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            timer: Mutex::new(PomodoroTimer::default()),
            library: SoundLibrary::open().map_err(|e| e.to_string()),
            preset_mgr: PresetManager::new().map_err(|e| e.to_string()),
            settings: Mutex::new(settings::load_settings()),
        }
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    // Plugin desktop tidak tersedia di Android (target hanya mendeklarasikan
    // dependency-plugin ini untuk windows/linux/macos).
    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_dialog::init())
            .plugin(tauri_plugin_fs::init())
            .plugin(tauri_plugin_process::init())
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            // A second launch focuses the running CACalm instead of starting another audio engine.
            // It also carries `cacalm://play` and `pause`, which leave the window alone.
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                if autostart::is_login_launch(&args) {
                    return;
                }
                match remote_request(&args) {
                    None => open_main_window(app),
                    Some(Some(Remote::Open)) => open_main_window(app),
                    Some(Some(Remote::Play)) => {
                        let _ = app.emit("media-button", "play");
                    }
                    Some(Some(Remote::Pause)) => {
                        let _ = app.emit("media-button", "pause");
                    }
                    // An address we do not know does nothing.
                    Some(None) => {}
                }
            }))
            .plugin(
                tauri_plugin_autostart::Builder::new()
                    .arg(autostart::LAUNCH_ARG)
                    .build(),
            )
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(
                tauri_plugin_window_state::Builder::default()
                    .with_state_flags(window_state_flags())
                    // Jendela splash tidak boleh mengubah/menyimpan state jendela utama.
                    .with_denylist(&[splash::LABEL])
                    .build(),
            );
    }

    // Android punya satu WebView: splash berjalan sebagai overlay di halaman utama.
    // Suntik konfigurasi (nama, versi, tagline, footer, timing) sebelum paint pertama.
    #[cfg(mobile)]
    {
        builder = builder.append_invoke_initialization_script(splash::overlay_init_script());
    }

    #[cfg(desktop)]
    {
        // Splash.html yang selesai dimuat baru ditampilkan (tanpa kilatan kosong).
        // Jendela utama dibuka oleh splash.rs setelah frontend siap / timeout maksimal.
        builder = builder.on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
                && webview.label() == splash::LABEL
            {
                splash::page_loaded(webview.app_handle());
            }
        });
    }

    builder = builder
        .manage(AppState::new())
        .manage(native_out::NativeOut::default())
        .setup(|app| {
            let launch: Vec<String> = std::env::args().collect();
            PLAY_ON_START.store(
                remote_request(&launch) == Some(Some(Remote::Play)),
                Ordering::SeqCst,
            );
            let handle = app.handle();
            let settings = {
                let state = handle.state::<AppState>();
                state
                    .settings
                    .lock()
                    .map(|s| s.clone())
                    .unwrap_or_default()
            };

            let tray = tray::setup_tray(handle, &settings);
            if let Err(e) = &tray {
                eprintln!("Failed to setup system tray: {e}");
            }

            // Started at login: stay in the tray, without splash or window.
            #[cfg(desktop)]
            let hidden = {
                autostart::enable_by_default(handle);
                autostart::init(tray.is_ok() && settings.tray_enabled)
            };
            #[cfg(not(desktop))]
            let hidden = false;

            // Splash lebih dulu (muncul lebih cepat), lalu jendela utama yang tetap
            // tersembunyi sampai splash selesai atau batas maksimal tercapai.
            let splash_window = hidden || splash::create(app);
            let main_window = window::create_main_window(app, splash_window)?;
            media::install(&main_window);

            if let Err(e) = shortcuts::register_global_shortcuts(handle, &settings) {
                eprintln!("Failed to register global shortcuts: {e}");
            }


            Ok(())
        })
        .on_window_event(|window, event| {
            // Close-to-tray hanya berlaku untuk jendela utama, bukan kartu splash.
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let state = app.state::<AppState>();
                // Keep running in the tray only while sound is playing; a paused
                // CACalm simply quits when its window is closed.
                let should_minimize = !QUITTING.load(Ordering::SeqCst)
                    && SOUND_PLAYING.load(Ordering::SeqCst)
                    && state
                        .settings
                        .lock()
                        .map(|s| s.minimize_to_tray && s.tray_enabled)
                        .unwrap_or(false);

                if should_minimize {
                    api.prevent_close();
                    let _ = window.hide();
                    if let Some(w) = app.get_webview_window(window.label()) {
                        memory::on_hidden(&w);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            take_remote_play,
            commands::get_timer_snapshot,
            commands::timer_pause,
            commands::timer_resume,
            commands::timer_reset,
            commands::timer_skip,
            commands::timer_tick,
            commands::list_sounds,
            commands::import_sound,
            commands::delete_sound,
            commands::list_presets,
            commands::save_preset,
            commands::load_preset,
            commands::delete_preset,
            commands::get_app_version,
            commands::get_settings,
            commands::update_settings,
            commands::toggle_tray,
            commands::toggle_shortcuts,
            commands::set_shortcuts_enabled,
            commands::set_tray_enabled,
            commands::minimize_to_tray,
            commands::read_sound_file,
            commands::open_external,
            commands::set_sound_playing,
            commands::window_start_dragging,
            commands::splash_ready,
            commands::splash_step,
            commands::window_minimize,
            commands::window_maximize,
            commands::window_close,
            commands::window_is_maximized,
            commands::window_set_fullscreen,
            commands::set_keep_awake,
            media::media_update,
            updates::update_check_supported,
            updates::check_for_update,
            updates::install_update,
            autostart::autostart_status,
            autostart::set_autostart,
            commands::app_quit,
            commands::system_power,
            commands::window_attention,
            commands::backup_write,
            commands::backup_read,
            native_out::native_audio_start,
            native_out::native_audio_push
        ]);

    builder
        .run(tauri::generate_context!())
        .expect("error while running CACalm");
}
