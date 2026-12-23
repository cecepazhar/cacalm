use tauri::WebviewWindow;
#[cfg(desktop)]
use tauri::WebviewWindowBuilder;
#[cfg(mobile)]
use tauri::Manager;

/// Argumen Chromium untuk SEMUA webview aplikasi. Jendela splash dan jendela utama
/// wajib memakai argumen yang sama persis (satu environment WebView per aplikasi).
pub fn browser_args(app: &tauri::App) -> Option<String> {
    app.config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .and_then(|w| w.additional_browser_args.clone())
}

/// `splash_window`: splash berjalan di jendela terpisah, jadi jendela utama dibuat
/// tersembunyi dan baru tampil saat splash selesai (lihat `splash.rs`).
/// Hal yang sama berlaku saat CACalm dibuka otomatis ketika login (`autostart.rs`).
/// Tanpa splash, jendela utama langsung ditampilkan dan overlay in-page jadi fallback.
#[cfg(desktop)]
pub fn create_main_window(app: &tauri::App, splash_window: bool) -> tauri::Result<WebviewWindow> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .ok_or(tauri::Error::WindowNotFound)?;

    let mut builder = WebviewWindowBuilder::from_config(app.handle(), &config)?
        .initialization_script(crate::splash::init_script(app, splash_window));
    if let Some(args) = browser_args(app) {
        builder = builder.additional_browser_args(&args);
    }

    let window = builder.build()?;
    if !splash_window {
        let _ = window.show();
    }
    crate::memory::install(&window);
    Ok(window)
}

/// Android/iOS: Tauri membuat satu window dari tauri.conf.json saat startup.
/// Karena konfigurasi desktop menyimpan `visible: false` untuk menunggu splash
/// native, pastikan window utama ditampilkan — overlay in-page yang menutupi
/// masa boot (lihat `splash::overlay_init_script`).
#[cfg(mobile)]
pub fn create_main_window(app: &tauri::App, _splash_window: bool) -> tauri::Result<WebviewWindow> {
    let window = app
        .get_webview_window("main")
        .ok_or(tauri::Error::WindowNotFound)?;
    let _ = window.show();
    crate::memory::install(&window);
    Ok(window)
}
