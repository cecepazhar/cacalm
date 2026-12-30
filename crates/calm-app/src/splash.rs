//! Splash screen desktop ala CAFramework: jendela kecil terpisah, tanpa bingkai dan
//! transparan, dengan kartu bersudut bulat (lihat `frontend/static/splash.html`).
//! Jendela utama dibuat tersembunyi; begitu frontend melapor siap (`splash_ready`) dan
//! splash sudah tampil minimal `MIN_MS`, jendela utama tampil dan splash ditutup.
//! Paling lama `MAX_MS` sejak splash terlihat, jendela utama tetap ditampilkan walau
//! frontend belum siap. Overlay di dalam halaman (`app.html`) menutupi sisa waktunya.

use tauri::{AppHandle, Manager};

/// Ruang transparan di sekeliling kartu untuk bayangan CSS (px, per sisi).
pub const SHADOW_PAD: u32 = 28;
pub const LABEL: &str = "splash";

const MIN_MS: u64 = 3000;
const MAX_MS: u64 = 5000;
const WIDTH: u32 = 560;
const HEIGHT: u32 = 340;
const RADIUS: u32 = 20;
const TAGLINE: &str = "Your quiet room, anywhere you work.";
const BRAND: &str = "#14b8a6";
const BY: &str = "Cecep Azhar - Founder Fathforce Studio";

/// Query string untuk splash.html. Nilai di-encode supaya aman di URL.
pub fn query(app: &tauri::App, mode: &str) -> String {
    let info = app.package_info();
    let pairs = [
        ("name", info.name.clone()),
        ("version", info.version.to_string()),
        ("tagline", TAGLINE.to_string()),
        ("brand", BRAND.to_string()),
        ("by", BY.to_string()),
        ("radius", RADIUS.to_string()),
        ("pad", SHADOW_PAD.to_string()),
        ("mode", mode.to_string()),
    ];
    pairs
        .iter()
        .map(|(k, v)| format!("{k}={}", encode(v)))
        .collect::<Vec<_>>()
        .join("&")
}

fn encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[derive(Default)]
pub struct SplashState {
    created_at: std::sync::Mutex<Option<std::time::Instant>>,
    shown_at: std::sync::Mutex<Option<std::time::Instant>>,
    ready: std::sync::atomic::AtomicBool,
    finished: std::sync::atomic::AtomicBool,
}

impl SplashState {
    fn since_visible(&self) -> std::time::Duration {
        let at = self
            .shown_at
            .lock()
            .ok()
            .and_then(|g| *g)
            .or_else(|| self.created_at.lock().ok().and_then(|g| *g));
        at.map(|t| t.elapsed()).unwrap_or_default()
    }
}

/// Android/iOS tidak bisa membuat jendela kedua; splash desktop dinonaktifkan dan
/// halaman utama memakai overlay in-page (lihat `overlay_init_script`).
#[cfg(mobile)]
pub fn create(_app: &tauri::App) -> bool {
    false
}

/// Membuat jendela splash (tersembunyi sampai halamannya selesai dimuat) dan memulai
/// pengatur waktu min/max. Mengembalikan `false` bila gagal dibuat; pemanggil lalu
/// menampilkan jendela utama seperti biasa (overlay in-page di app.html jadi fallback).
#[cfg(desktop)]
pub fn create(app: &tauri::App) -> bool {
    let handle = app.handle().clone();
    app.manage(SplashState::default());

    let url = tauri::WebviewUrl::App(format!("splash.html?{}", query(app, "window")).into());
    let w = f64::from(WIDTH + SHADOW_PAD * 2);
    let h = f64::from(HEIGHT + SHADOW_PAD * 2);
    let mut builder = tauri::WebviewWindowBuilder::new(&handle, LABEL, url);
    // Splash dan main WAJIB memakai argumen Chromium identik (satu environment WebView).
    if let Some(args) = crate::window::browser_args(app) {
        builder = builder.additional_browser_args(&args);
    }
    let built = builder
        .title(info_name(app))
        .inner_size(w, h)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .center()
        .visible(false)
        .build();
    if let Err(e) = built {
        eprintln!("splash: gagal membuat jendela splash: {e}");
        return false;
    }
    if let Ok(mut g) = handle.state::<SplashState>().created_at.lock() {
        *g = Some(std::time::Instant::now());
    }

    // Selesai saat (siap && >= min) atau (>= max).
    let timer = handle.clone();
    tauri::async_runtime::spawn(async move {
        let min = std::time::Duration::from_millis(MIN_MS);
        let max = std::time::Duration::from_millis(MAX_MS);
        // Jaring pengaman bila event page-load splash tidak pernah datang.
        let mut forced_show = false;
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            let st = timer.state::<SplashState>();
            if st
                .finished
                .load(std::sync::atomic::Ordering::SeqCst)
            {
                break;
            }
            let since = st.since_visible();
            if !forced_show
                && st.shown_at.lock().map(|g| g.is_none()).unwrap_or(false)
                && since > std::time::Duration::from_millis(1500)
            {
                forced_show = true;
                page_loaded(&timer);
            }
            if (st.ready.load(std::sync::atomic::Ordering::SeqCst) && since >= min)
                || since >= max
            {
                finish(&timer);
                break;
            }
        }
    });
    true
}

fn info_name(app: &tauri::App) -> String {
    app.package_info().name.clone()
}

/// Konfigurasi splash overlay untuk mobile. Disuntikkan sebelum paint pertama agar
/// overlay memakai nama, versi, tagline, footer, timing dan animasi yang sama dengan
/// kartu splash desktop—tanpa jendela kedua (tidak didukung Android).
#[cfg(mobile)]
pub fn overlay_init_script() -> String {
    let pairs = [
        ("name", "CACalm".to_string()),
        ("version", env!("CARGO_PKG_VERSION").to_string()),
        ("tagline", TAGLINE.to_string()),
        ("brand", BRAND.to_string()),
        ("by", BY.to_string()),
        ("radius", RADIUS.to_string()),
        ("pad", SHADOW_PAD.to_string()),
        ("mode", "overlay".to_string()),
    ];
    let query = pairs
        .iter()
        .map(|(k, v)| format!("{k}={}", encode(v)))
        .collect::<Vec<_>>()
        .join("&");
    format!(
        "window.__cacalmSplash={{mode:\"overlay\",minMs:{MIN_MS},maxMs:{MAX_MS},enabled:true,width:{},height:{},query:{:?}}};document.addEventListener('DOMContentLoaded',function(){{var c=window.__cacalmSplash;var q=new URLSearchParams(c.query);var v=q.get('version');var n=document.querySelector('#boot-splash .bs-name');if(n&&v&&!document.getElementById('boot-ver')){{var b=document.createElement('span');b.id='boot-ver';b.textContent='v'+v.replace(/^v/,'');b.style.cssText='margin-left:8px;font:11px/1 ui-monospace,SFMono-Regular,monospace;color:#71717a;border:1px solid rgba(127,127,127,.3);padding:2px 7px;border-radius:999px;vertical-align:middle';n.appendChild(b);}}var s=document.getElementById('boot-sub');if(s){{var tg=q.get('tagline');if(tg)s.textContent=tg;}}var f=document.getElementById('boot-by');if(f)f.innerHTML=q.get('by')+'<br>www.fathforce.com';}});",
        WIDTH + SHADOW_PAD * 2,
        HEIGHT + SHADOW_PAD * 2,
        query
    )
}

/// Dipanggil dari `on_page_load` saat splash.html selesai dimuat: tampilkan splash.
pub fn page_loaded(app: &AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else {
        return;
    };
    let st = app.state::<SplashState>();
    if let Ok(mut g) = st.shown_at.lock() {
        if g.is_some() {
            return;
        }
        *g = Some(std::time::Instant::now());
    }
    let _ = win.show();
}

/// Frontend jendela utama sudah siap dipakai.
pub fn ready(app: &AppHandle) {
    if std::env::var_os("CACALM_SPLASH_DEBUG").is_some() {
        eprintln!("splash_ready: diterima");
    }
    if crate::autostart::start_hidden() {
        // Started at login: the page is loaded, the window waits in the tray.
        if let Some(main) = app.get_webview_window("main")
            && !main.is_visible().unwrap_or(true)
        {
            crate::memory::on_hidden(&main);
        }
    } else if let Some(st) = app.try_state::<SplashState>() {
        st.ready.store(true, std::sync::atomic::Ordering::SeqCst);
    } else {
        show_main(app);
    }
}

/// Teruskan langkah boot ke kartu splash ("Menyiapkan suaramu…", 75).
pub fn step(app: &AppHandle, text: &str, pct: Option<f64>) {
    if std::env::var_os("CACALM_SPLASH_DEBUG").is_some() {
        eprintln!("splash_step: {text} {pct:?}");
    }
    let Some(win) = app.get_webview_window(LABEL) else {
        return;
    };
    let text = serde_json::to_string(text).unwrap_or_else(|_| "\"\"".into());
    let pct = pct.map_or("null".to_string(), |p| p.clamp(0.0, 100.0).to_string());
    let _ = win.eval(format!(
        "window.cacalmSplash && window.cacalmSplash.step({text}, {pct});"
    ));
}

fn show_main(app: &AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.set_focus();
    }
}

fn finish(app: &AppHandle) {
    let st = app.state::<SplashState>();
    if st
        .finished
        .swap(true, std::sync::atomic::Ordering::SeqCst)
    {
        return;
    }
    println!(
        "CACALM_SPLASH_MS={} ready={}",
        st.since_visible().as_millis(),
        st.ready.load(std::sync::atomic::Ordering::SeqCst)
    );
    show_main(app);
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.eval("window.cacalmSplash && window.cacalmSplash.done();");
        let win2 = win.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(260)).await;
            let _ = win2.close();
        });
    }
}

/// Skrip yang disuntikkan ke jendela utama sebelum halaman dimuat, agar `app.html`
/// tahu splash berjalan di jendela terpisah dan memakai batas waktu dari konstanta ini.
pub fn init_script(app: &tauri::App, window_mode: bool) -> String {
    let mode = if window_mode { "window" } else { "overlay" };
    if std::env::var_os("CACALM_SPLASH_DEBUG").is_some() {
        eprintln!("splash init_script: mode={mode}");
    }
    format!(
        "window.__cacalmSplash={{mode:{:?},minMs:{},maxMs:{},enabled:true,width:{},height:{},query:{:?}}};",
        mode,
        MIN_MS,
        MAX_MS,
        WIDTH + SHADOW_PAD * 2,
        HEIGHT + SHADOW_PAD * 2,
        query(app, "overlay")
    )
}
