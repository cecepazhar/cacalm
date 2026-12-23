# CACalm

**Your quiet room, anywhere you work.**
Free calm & focus soundscapes for Windows, macOS and Linux — made by
**[Fathforce Studio](https://www.fathforce.com)**.

## Why CACalm exists

> I used to play “rain sounds” videos on YouTube through long coding sessions.
> My data quota ran out fast, my laptop slowed down, and ads cut into my focus
> at the worst moments.
>
> So I built CACalm: calm sounds that already live on your computer. No
> internet, no ads, no account. Free, forever.
>
> It is the quiet room I was looking for. Now it is yours too.
>
> — **Cecep Saeful Azhar Hidayat, ST**, Founder of Fathforce Studio ·
> [cecepazhar.com](https://www.cecepazhar.com) · hi@cecepazhar.com

## Why it works for focus

- **Saves data, stays light** — every sound is already on your device. No
  streaming, no data quota spent.
- **Ready for focus** — a Pomodoro focus timer, work scenes and sounds made for
  long sessions, not just a playlist.
- **No ads, no account** — nothing breaks your focus, nothing tracks you.
- **Free & open source** — free forever, MIT licensed.

## Features

- **40 soundscapes in 5 categories**, all bundled in the app:
  - **Nature**: rain, thunderstorm, ocean waves, stream, wind, forest birds, crickets, frogs, tropical forest, cave drips, snowy wind
  - **Sleep**: brown, pink, white and green noise, fan, airplane cabin, night train, heartbeat, rain on roof, delta 2 Hz
  - **Focus**: coffee shop, typing, quiet library, ticking clock, beta 14 Hz, gamma 40 Hz, isochronic 10 Hz
  - **Relax**: fireplace, alpha 10 Hz, 4-7-8 breathing, box breathing, music box, angklung (Cing Cangkeling), warm pad, 8D ambient
  - **Meditate**: singing bowl, wind chimes, 432 Hz drone, theta 6 Hz
- **How the sounds are made**: ambience (rain, birds, café, fire…) is
  AI-generated with ElevenLabs and shipped as gapless loops; binaural beats,
  coloured noise, breathing guides, the 432 Hz drone and 8D ambient are
  generated on your device for exact frequencies and timing. See
  [docs/audio-review](docs/audio-review/README.md).
- **Scenes**: one-tap mixes such as Deep Sleep, Deep Focus, Rainy Café, Calm Shore, Breathe and Meditation
- **Immersive modes**: full-screen scenes (Romantic, Night Sleep, Power Nap, Dark Forest, Hearth Fire); your own mix comes back when you leave
- **Screen test**: animated demo plus dead pixel, gradient, sharpness, contrast, backlight, motion, left/right, frequency sweep and audio/video sync tests
- **Mixer**: per-sound volume, balance, mute and solo; save your own mixes
- **Breathing guide**: an on-screen count that stays in sync with the breathing sounds
- **Sleep timer**: 15–90 minutes with a gentle 30 second fade-out
- **Focus timer**: Pomodoro cycles with a soft chime between phases
- **My Sounds**: import your own MP3, WAV, FLAC or OGG files and layer them in
- **Background playback**: closing the window keeps CACalm playing in the system tray
- **Media keys** (Windows): play/pause from the keyboard, a headset or the media flyout
- **New version check**: optional and off by default (not in the Microsoft Store version)
- **No account, no ads, no telemetry.** English and Bahasa Indonesia, light and dark themes

## Download

Grab the installer for your OS from
[Releases](https://github.com/cecepazhar/cacalm/releases):

| OS      | File |
|---------|------|
| Windows | `CACalm_x.y.z_x64-setup.exe` |
| macOS   | `CACalm_x.y.z_aarch64.dmg` (Apple Silicon) or `_x64.dmg` (Intel) |
| Linux   | `.deb` (Debian/Ubuntu) or `.AppImage` (any distro) |

## Build from source

Prerequisites: Rust stable, Node.js 20+, and the
[`caui`](https://github.com/cecepazhar/caui) repo checked out next to this one
(`../caui`). On Linux, also install the Tauri system dependencies
(`libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`).

```bash
cd frontend
npm install
npm run build
cd ..
frontend/node_modules/.bin/tauri build            # all bundles for this OS
frontend/node_modules/.bin/tauri build --bundles nsis   # Windows installer only
```

Installers for all three platforms are built by the
[`Release` workflow](.github/workflows/release.yml) when a `v*` tag is pushed.

## Architecture

- `frontend/`: SvelteKit + Tailwind UI. All audio runs in the Web Audio API.
  AI-generated loops in `static/audio/ai/` are registered as custom buffers and
  decoded once; the Web Worker in `src/lib/audio/generators.ts` still renders
  procedural fallbacks. `engine.ts` mixes them with click-free fades and a master limiter.
- `crates/calm-core`: Pomodoro timer, sound library (SQLite) and presets.
- `crates/calm-app`: Tauri shell (tray, global shortcuts, window controls, file import).

## License

MIT © 2026 Cecep Saeful Azhar Hidayat — [Fathforce Studio](https://www.fathforce.com)
