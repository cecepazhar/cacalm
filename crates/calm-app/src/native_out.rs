//! Native audio output for Linux.
//!
//! WebKitGTK sends Web Audio through GStreamer, and on PipeWire systems no sink
//! there is both clean and reliable: `pipewiresink` reads WebKit's buffers with
//! the wrong layout (a 1 kHz tone comes out near 2 kHz, buried in noise), while
//! `pulsesink` and `alsasink` go silent on Bluetooth outputs. So on Linux the
//! page still mixes everything in Web Audio, but an AudioWorklet taps the final
//! mix and sends it here as interleaved stereo f32; this module plays it through
//! `cpal` (ALSA, routed by PipeWire to the default output). WebKit's own output
//! only ever carries silence.
//!
//! The page renders on WebKit's clock and the device consumes on its own, so the
//! two drift apart. A small FIFO absorbs IPC jitter, and the read speed is nudged
//! (at most ±0.5 %, linear interpolation) to keep the FIFO near its target fill.

/// Starts (or keeps) the native output for a page rendering at `sample_rate`.
/// Returns false where there is no native output (other platforms, no device):
/// the page then plays through WebKit as before.
#[tauri::command]
pub fn native_audio_start(sample_rate: u32, state: tauri::State<'_, NativeOut>) -> bool {
    state.start(sample_rate)
}

/// Raw body: interleaved stereo f32 (little endian) from the page's mix.
#[tauri::command]
pub async fn native_audio_push(
    request: tauri::ipc::Request<'_>,
    state: tauri::State<'_, NativeOut>,
) -> Result<(), String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => state.push(bytes),
        _ => Err("expected raw audio bytes".into()),
    }
}

#[cfg(not(target_os = "linux"))]
#[derive(Default)]
pub struct NativeOut;

#[cfg(not(target_os = "linux"))]
impl NativeOut {
    fn start(&self, _sample_rate: u32) -> bool {
        false
    }
    fn push(&self, _bytes: &[u8]) -> Result<(), String> {
        Err("no native audio output on this platform".into())
    }
}

#[cfg(target_os = "linux")]
pub use linux::NativeOut;

#[cfg(target_os = "linux")]
mod linux {
    use super::fifo::Fifo;
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use parking_lot::Mutex;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::time::{Duration, Instant};

    /// Stop the device stream after this long without audio from the page
    /// (paused, or the page went away), so the output can suspend.
    const IDLE_AFTER: Duration = Duration::from_secs(3);
    const POLL: Duration = Duration::from_millis(40);
    const RETRY_AFTER: Duration = Duration::from_millis(800);
    /// After this many failed opens in a row the page is told to fall back to
    /// WebKit's own output instead of sending audio nowhere.
    const GIVE_UP_AFTER: u32 = 3;

    struct Shared {
        fifo: Mutex<Fifo>,
        last_push: Mutex<Option<Instant>>,
        failed: AtomicBool,
        open_failures: AtomicU32,
        in_rate: AtomicU32,
    }

    #[derive(Default)]
    pub struct NativeOut {
        shared: Mutex<Option<Arc<Shared>>>,
    }

    impl NativeOut {
        pub(super) fn start(&self, sample_rate: u32) -> bool {
            if sample_rate == 0 {
                return false;
            }
            let mut slot = self.shared.lock();
            if let Some(s) = slot.as_ref() {
                if s.in_rate.load(Ordering::Relaxed) == sample_rate {
                    return true;
                }
                // New page rate: the running thread picks it up and rebuilds.
                s.fifo.lock().reset(sample_rate);
                s.in_rate.store(sample_rate, Ordering::Relaxed);
                s.failed.store(true, Ordering::Relaxed);
                return true;
            }
            // Probe once on the calling thread so the page can fall back at once.
            if cpal::default_host().default_output_device().is_none() {
                eprintln!("[native-audio] no output device; WebKit output stays in use");
                return false;
            }
            let shared = Arc::new(Shared {
                fifo: Mutex::new(Fifo::new(sample_rate)),
                last_push: Mutex::new(None),
                failed: AtomicBool::new(false),
                open_failures: AtomicU32::new(0),
                in_rate: AtomicU32::new(sample_rate),
            });
            let worker = shared.clone();
            if std::thread::Builder::new()
                .name("cacalm-audio-out".into())
                .spawn(move || run(worker))
                .is_err()
            {
                return false;
            }
            *slot = Some(shared);
            true
        }

        pub(super) fn push(&self, bytes: &[u8]) -> Result<(), String> {
            let Some(shared) = self.shared.lock().clone() else {
                return Err("native audio output not started".into());
            };
            if shared.open_failures.load(Ordering::Relaxed) >= GIVE_UP_AFTER {
                return Err("native audio output unavailable".into());
            }
            let samples = bytes
                .chunks_exact(4)
                .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]));
            shared.fifo.lock().push(samples);
            *shared.last_push.lock() = Some(Instant::now());
            Ok(())
        }
    }

    /// Owns the cpal stream (it is not Send) for the life of the app.
    fn run(shared: Arc<Shared>) {
        let mut stream: Option<cpal::Stream> = None;
        let mut next_try = Instant::now();
        loop {
            std::thread::sleep(POLL);
            let active = shared
                .last_push
                .lock()
                .is_some_and(|t| t.elapsed() < IDLE_AFTER);
            if shared.failed.swap(false, Ordering::Relaxed) {
                stream = None;
            }
            match (&stream, active) {
                (None, true) if Instant::now() >= next_try => match open(&shared) {
                    Ok(s) => {
                        shared.open_failures.store(0, Ordering::Relaxed);
                        stream = Some(s);
                    }
                    Err(e) => {
                        eprintln!("[native-audio] cannot open output: {e}");
                        shared.open_failures.fetch_add(1, Ordering::Relaxed);
                        next_try = Instant::now() + RETRY_AFTER;
                    }
                },
                (Some(_), false) => {
                    stream = None; // dropping the stream closes the device
                    shared.fifo.lock().clear();
                }
                _ => {}
            }
        }
    }

    fn open(shared: &Arc<Shared>) -> Result<cpal::Stream, String> {
        let device = cpal::default_host()
            .default_output_device()
            .ok_or("no output device")?;
        let in_rate = shared.in_rate.load(Ordering::Relaxed);
        let config = pick_config(&device, in_rate)?;
        let channels = config.channels as usize;
        shared.fifo.lock().set_out_rate(config.sample_rate.0);
        let cb = shared.clone();
        let err = shared.clone();
        let stream = device
            .build_output_stream(
                &config,
                move |out: &mut [f32], _| cb.fifo.lock().fill(out, channels),
                move |e| {
                    eprintln!("[native-audio] stream error: {e}");
                    err.failed.store(true, Ordering::Relaxed);
                },
                None,
            )
            .map_err(|e| e.to_string())?;
        stream.play().map_err(|e| e.to_string())?;
        Ok(stream)
    }

    /// f32 at the page's rate if the device offers it, else its default f32 config.
    fn pick_config(device: &cpal::Device, rate: u32) -> Result<cpal::StreamConfig, String> {
        let wanted = cpal::SampleRate(rate);
        if let Ok(ranges) = device.supported_output_configs() {
            let mut fits: Vec<_> = ranges
                .filter(|r| r.sample_format() == cpal::SampleFormat::F32)
                .filter(|r| r.min_sample_rate() <= wanted && wanted <= r.max_sample_rate())
                .collect();
            fits.sort_by_key(|r| (r.channels() != 2, r.channels()));
            if let Some(r) = fits.into_iter().next() {
                return Ok(r.with_sample_rate(wanted).config());
            }
        }
        let def = device.default_output_config().map_err(|e| e.to_string())?;
        if def.sample_format() != cpal::SampleFormat::F32 {
            return Err(format!("unsupported sample format {:?}", def.sample_format()));
        }
        Ok(def.config())
    }
}

/// Stereo FIFO with drift-correcting, linearly interpolated reads.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod fifo {
    use std::collections::VecDeque;

    /// Fill the FIFO aims for, in seconds: enough for the page's ~46 ms IPC
    /// batches plus main-thread hiccups.
    const TARGET_SEC: f64 = 0.15;
    /// Beyond this the oldest audio is dropped, so latency cannot pile up.
    const MAX_SEC: f64 = 0.6;
    /// Largest speed correction (±0.5 %, about 9 cents: inaudible on ambience).
    const MAX_CORRECTION: f64 = 0.005;
    /// Smoothing of the fill estimate per output callback.
    const FILL_SMOOTHING: f64 = 0.02;

    pub struct Fifo {
        buf: VecDeque<[f32; 2]>,
        in_rate: u32,
        out_rate: u32,
        frac: f64,
        avg_fill: f64,
        primed: bool,
    }

    impl Fifo {
        pub fn new(in_rate: u32) -> Self {
            Self {
                buf: VecDeque::new(),
                in_rate,
                out_rate: in_rate,
                frac: 0.0,
                avg_fill: 0.0,
                primed: false,
            }
        }

        fn target(&self) -> f64 {
            TARGET_SEC * self.in_rate as f64
        }

        pub fn reset(&mut self, in_rate: u32) {
            *self = Self { out_rate: self.out_rate, ..Self::new(in_rate) };
        }

        pub fn clear(&mut self) {
            let rate = self.in_rate;
            self.reset(rate);
        }

        pub fn set_out_rate(&mut self, rate: u32) {
            self.out_rate = rate.max(1);
        }

        #[allow(dead_code)]
        pub fn len(&self) -> usize {
            self.buf.len()
        }

        /// Interleaved stereo samples; a trailing odd sample is ignored.
        pub fn push(&mut self, samples: impl Iterator<Item = f32>) {
            let mut it = samples;
            while let (Some(l), Some(r)) = (it.next(), it.next()) {
                self.buf.push_back([l, r]);
            }
            let max = (MAX_SEC * self.in_rate as f64) as usize;
            if self.buf.len() > max {
                let keep = self.target() as usize;
                let drop = self.buf.len() - keep;
                self.buf.drain(..drop);
                self.avg_fill = keep as f64;
            }
        }

        /// Fills a device buffer of `channels`-channel frames.
        pub fn fill(&mut self, out: &mut [f32], channels: usize) {
            let channels = channels.max(1);
            let target = self.target();
            if !self.primed {
                if (self.buf.len() as f64) < target {
                    out.fill(0.0);
                    return;
                }
                self.primed = true;
                self.avg_fill = self.buf.len() as f64;
            }
            self.avg_fill += (self.buf.len() as f64 - self.avg_fill) * FILL_SMOOTHING;
            let error = ((self.avg_fill - target) / target).clamp(-1.0, 1.0);
            let step = self.in_rate as f64 / self.out_rate as f64 * (1.0 + MAX_CORRECTION * error);

            for frame in out.chunks_mut(channels) {
                if self.buf.len() < 2 {
                    // Underrun: go quiet and wait for a full target again.
                    self.primed = false;
                    frame.fill(0.0);
                    continue;
                }
                let (a, b) = (self.buf[0], self.buf[1]);
                let t = self.frac as f32;
                let l = a[0] + (b[0] - a[0]) * t;
                let r = a[1] + (b[1] - a[1]) * t;
                match frame {
                    [only] => *only = 0.5 * (l + r),
                    [fl, fr, rest @ ..] => {
                        *fl = l;
                        *fr = r;
                        rest.fill(0.0);
                    }
                    [] => {}
                }
                self.frac += step;
                while self.frac >= 1.0 && !self.buf.is_empty() {
                    self.buf.pop_front();
                    self.frac -= 1.0;
                }
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        fn ramp(n: usize) -> Vec<f32> {
            (0..n).flat_map(|i| [i as f32, -(i as f32)]).collect()
        }

        #[test]
        fn silent_until_primed() {
            let mut f = Fifo::new(1000); // target 150 frames
            f.push(ramp(100).into_iter());
            let mut out = vec![1.0; 20];
            f.fill(&mut out, 2);
            assert!(out.iter().all(|&s| s == 0.0));
            assert_eq!(f.len(), 100);
        }

        #[test]
        fn passes_audio_through_at_equal_rates() {
            let mut f = Fifo::new(1000);
            f.push(ramp(150).into_iter());
            let mut out = vec![0.0; 20];
            f.fill(&mut out, 2);
            assert_eq!(&out[..6], &[0.0, -0.0, 1.0, -1.0, 2.0, -2.0]);
            assert_eq!(f.len(), 140);
        }

        #[test]
        fn caps_latency_by_dropping_oldest() {
            let mut f = Fifo::new(1000); // max 600 frames
            f.push(ramp(700).into_iter());
            assert_eq!(f.len(), 150);
        }

        #[test]
        fn speeds_up_when_too_full() {
            let mut f = Fifo::new(1000);
            f.push(ramp(290).into_iter()); // under max, well above target
            for _ in 0..2000 {
                f.push(ramp(1).into_iter()); // keep it from draining
                let mut out = vec![0.0; 2];
                f.fill(&mut out, 2);
            }
            // Equal rates would consume exactly what was pushed; correction consumes more.
            assert!(f.len() < 290, "fill {}", f.len());
        }

        #[test]
        fn maps_to_mono_and_surround() {
            let mut f = Fifo::new(1000);
            f.push(ramp(200).into_iter());
            let mut mono = vec![9.0; 1];
            f.fill(&mut mono, 1);
            assert_eq!(mono, [0.0]);
            let mut six = vec![9.0; 6];
            f.fill(&mut six, 6);
            assert_eq!(&six[2..], &[0.0, 0.0, 0.0, 0.0]);
        }
    }
}
