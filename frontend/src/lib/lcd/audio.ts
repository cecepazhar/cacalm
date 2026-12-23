// Sounds for the screen test, scheduled on the audio clock a little ahead of time.
// They go through the mixer's master, so the volume slider and mute apply.

import { engine } from '$lib/audio/engine';
import { SWEEPS, SWEEP_SECONDS, SYNC_SECONDS, type SoundView, type TestSound } from './tests';

const LOOKAHEAD = 0.6; // s
const TICK_MS = 150;

// C major pentatonic over a slow I–vi–IV–V: always consonant.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const CHORDS = [
  [48, 55, 64],
  [45, 52, 60],
  [41, 48, 57],
  [43, 50, 59],
];
const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export interface TestAudio {
  /** Seconds since start as heard now (output latency included). */
  time(): number;
  notes: SoundView['notes'];
  stop(): void;
}

export function startTestSound(kind: TestSound, variant: number): TestAudio {
  const { ctx, out, close } = engine.openTestBus();
  const t0 = ctx.currentTime + 0.15;
  const notes: SoundView['notes'] = [];
  let next = 0; // index of the next event to schedule

  function tone(
    at: number,
    hz: number,
    o: { gain: number; attack: number; length: number; pan?: number; type?: OscillatorType }
  ) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const p = ctx.createStereoPanner();
    osc.type = o.type ?? 'sine';
    osc.frequency.value = hz;
    p.pan.value = o.pan ?? 0;
    const start = Math.max(ctx.currentTime, t0 + at);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(o.gain, start + o.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + o.length);
    osc.connect(g).connect(p).connect(out);
    osc.start(start);
    osc.stop(start + o.length + 0.05);
  }

  /** Schedules event `i` and returns when event `i + 1` is due. */
  function schedule(i: number): number {
    if (kind === 'demo') {
      const at = i * 0.5;
      if (i % 8 === 0) {
        for (const m of CHORDS[(i / 8) % CHORDS.length])
          tone(at, midi(m), { gain: 0.045, attack: 1.2, length: 4.8, type: 'triangle' });
      }
      // A wandering line that leaves gaps, so the rings can be told apart.
      if (i % 8 !== 7) {
        const step = Math.round(4.5 + 4.5 * Math.sin(i * 0.9) * Math.cos(i * 0.23));
        const pan = Math.sin(i * 0.7) * 0.9;
        const hz = midi(72 + SCALE[step]);
        tone(at, hz, { gain: 0.09, attack: 0.004, length: 1.6, pan });
        tone(at, hz * 3, { gain: 0.012, attack: 0.002, length: 0.4, pan });
        notes.push({ at, pan, pitch: step / 9 });
        if (notes.length > 24) notes.shift();
      }
      return at + 0.5;
    }
    if (kind === 'channels') {
      const sides = variant === 0 ? [i % 2 ? 1 : -1] : variant === 1 ? [-1] : variant === 2 ? [1] : [-1, 1];
      for (const pan of sides) tone(i, pan < 0 ? 440 : 554.4, { gain: 0.14, attack: 0.15, length: 0.7, pan });
      return i + 1;
    }
    if (kind === 'sync') {
      const at = i * SYNC_SECONDS;
      tone(at, 1200, { gain: 0.22, attack: 0.001, length: 0.09, type: 'triangle' });
      return at + SYNC_SECONDS;
    }
    // Sweep: one oscillator per pass, faded at both ends.
    const [a, b] = SWEEPS[variant];
    const start = Math.max(ctx.currentTime, t0 + i * SWEEP_SECONDS);
    const end = t0 + (i + 1) * SWEEP_SECONDS;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(a, start);
    osc.frequency.exponentialRampToValueAtTime(b, end);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.12, start + 0.4);
    g.gain.setValueAtTime(0.12, end - 0.4);
    g.gain.linearRampToValueAtTime(0, end);
    osc.connect(g).connect(out);
    osc.start(start);
    osc.stop(end);
    return (i + 1) * SWEEP_SECONDS;
  }

  let due = 0;
  const pump = () => {
    while (t0 + due < ctx.currentTime + LOOKAHEAD) due = schedule(next++);
  };
  pump();
  const timer = setInterval(pump, TICK_MS);

  return {
    time: () => ctx.currentTime - t0 - (ctx.outputLatency || 0),
    notes,
    stop() {
      clearInterval(timer);
      close();
    },
  };
}
