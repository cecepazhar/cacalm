#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--version" || a == "-V" || a == "-v") {
        println!("cacalm {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    // Must stay ahead of run(): it sets an environment variable WebKit inherits.
    #[cfg(target_os = "linux")]
    calm_app_lib::linux_audio::prefer_pipewire_sink();
    calm_app_lib::run();
}
