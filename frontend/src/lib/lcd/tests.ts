// Screen test patterns. Everything is drawn in physical pixels (the canvas is never
// scaled), because a scaled 1-pixel line or gradient would test the scaler, not the panel.
// Nothing here flashes: full-screen colours change only when the user asks.

import type { L10n } from '$lib/audio/catalog';

export type TestSound = 'demo' | 'channels' | 'sweep' | 'sync';

export interface ScreenTest {
  id: string;
  icon: string;
  name: L10n;
  /** What to look or listen for. */
  hint: L10n;
  variants: L10n[];
  sound?: TestSound;
  /** Redrawn every frame; other tests are drawn once per change. */
  animated?: boolean;
  draw(c: CanvasRenderingContext2D, w: number, h: number, variant: number, t: number, s: SoundView): void;
}

/** What the audio side is doing right now, so picture and sound stay in step. */
export interface SoundView {
  /** Seconds on the audio clock since the test started (falls back to wall time). */
  time: number;
  /** Notes played in the demo: start time, pan −1…1, height 0…1. */
  notes: { at: number; pan: number; pitch: number }[];
  /** Pixels per CSS pixel, for readable text on dense displays. */
  dpr: number;
}

const same = (s: string): L10n => ({ en: s, id: s });
const TAU = Math.PI * 2;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function fill(c: CanvasRenderingContext2D, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, color = '#fff') {
  c.fillStyle = color;
  c.font = `500 ${Math.round(px)}px "Segoe UI", system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
}

// --- Demo -------------------------------------------------------------------

export const DEMO_SCENE_SECONDS = 14;
const DEMO_SCENES = 4;

/** Deterministic pseudo-random in 0…1 (same star field every run). */
const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function ribbons(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const hue = (i * 30 + t * 12) % 360;
    c.strokeStyle = `hsl(${hue} 95% 55% / 0.75)`;
    c.lineWidth = h * 0.02;
    c.beginPath();
    for (let x = 0; x <= w + 24; x += 24) {
      const u = x / w;
      const y =
        h * (0.5 + 0.055 * (i - 5.5) * Math.cos(t * 0.35 + u * 2.4)) +
        h * 0.12 * Math.sin(u * 5 + t * 0.8 + i * 0.35);
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }
}

function starfield(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const cx = w / 2;
  const cy = h / 2;
  const span = Math.max(w, h) * 0.6;
  c.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const a = rnd(i, 1) * TAU + t * 0.03;
    const z = 1 - ((rnd(i, 2) + t * 0.16) % 1); // 1 far … 0 near
    const r = (0.06 + 0.5 * rnd(i, 3)) / (z + 0.08);
    const r0 = (0.06 + 0.5 * rnd(i, 3)) / (z + 0.105);
    c.strokeStyle = `hsl(${170 + rnd(i, 4) * 90} 80% ${70 + 25 * (1 - z)}% / ${clamp((1 - z) * 1.6)})`;
    c.lineWidth = 1 + (1 - z) * h * 0.0035;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r0 * span, cy + Math.sin(a) * r0 * span);
    c.lineTo(cx + Math.cos(a) * r * span, cy + Math.sin(a) * r * span);
    c.stroke();
  }
}

function orbits(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const R = Math.min(w, h) * 0.42;
  c.globalCompositeOperation = 'lighter';
  for (let ring = 0; ring < 7; ring++) {
    const n = 10 + ring * 6;
    const dir = ring % 2 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + dir * t * (0.5 - ring * 0.05);
      const rr = R * ((ring + 1) / 7) * (1 + 0.06 * Math.sin(t * 1.1 + ring));
      c.fillStyle = `hsl(${(ring * 45 + i * 4 + t * 20) % 360} 90% 58%)`;
      c.beginPath();
      c.arc(w / 2 + Math.cos(a) * rr * 1.5, h / 2 + Math.sin(a) * rr, h * (0.006 + ring * 0.0012), 0, TAU);
      c.fill();
    }
  }
}

function skyline(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#020617');
  g.addColorStop(0.55, '#134e4a');
  g.addColorStop(0.72, '#f59e0b');
  g.addColorStop(0.73, '#0b1220');
  g.addColorStop(1, '#020617');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const horizon = h * 0.725;
  c.fillStyle = '#fde68a';
  c.beginPath();
  c.arc(w / 2, horizon, h * 0.14, Math.PI, TAU);
  c.fill();
  // Floor lines rushing towards the viewer: smooth motion across the whole width.
  c.strokeStyle = '#2dd4bf';
  for (let i = 0; i < 16; i++) {
    const z = (i + ((t * 1.4) % 1)) / 16;
    c.globalAlpha = z;
    c.lineWidth = 1 + z * h * 0.004;
    const y = horizon + (h - horizon) * z * z;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
  }
  c.globalAlpha = 0.6;
  c.lineWidth = Math.max(1, h * 0.0015);
  for (let i = -14; i <= 14; i++) {
    c.beginPath();
    c.moveTo(w / 2 + i * w * 0.03, horizon);
    c.lineTo(w / 2 + i * w * 0.2, h);
    c.stroke();
  }
}

function drawDemo(c: CanvasRenderingContext2D, w: number, h: number, variant: number, _t: number, s: SoundView) {
  const t = Math.max(0, s.time); // negative until the first sound reaches the speakers
  const len = DEMO_SCENE_SECONDS;
  const scene = variant === 0 ? Math.floor(t / len) % DEMO_SCENES : variant - 1;
  c.save();
  fill(c, w, h, '#04070d');
  [ribbons, starfield, orbits, skyline][scene](c, w, h, t);
  c.restore();
  // Soft cross-fade through dark between scenes.
  if (variant === 0) {
    const p = t % len;
    const edge = Math.min(p, len - p);
    if (edge < 1) fill(c, w, h, `rgb(4 7 13 / ${1 - edge})`);
  }
  // Every note you hear is a ring: left/right follows the speaker, height the pitch.
  for (const n of s.notes) {
    const age = t - n.at;
    if (age < 0 || age > 1.8) continue;
    const k = age / 1.8;
    c.strokeStyle = `rgb(255 255 255 / ${(1 - k) * 0.85})`;
    c.lineWidth = h * 0.004 * (1 - k) + 1;
    c.beginPath();
    c.arc(w * (0.5 + n.pan * 0.4), h * (0.78 - n.pitch * 0.56), h * (0.012 + 0.09 * Math.sqrt(k)), 0, TAU);
    c.stroke();
  }
}

// --- Manual tests -----------------------------------------------------------

const SOLID = ['#ffffff', '#000000', '#ff0000', '#00ff00', '#0000ff', '#00ffff', '#ff00ff', '#ffff00', '#808080'];

export const SCREEN_TESTS: ScreenTest[] = [
  {
    id: 'demo',
    icon: 'sparkles',
    name: { en: 'Demo', id: 'Demo' },
    hint: { en: 'Motion should be smooth, and each ring appears with its note', id: 'Gerakan harus mulus, tiap cincin muncul bersama nadanya' },
    variants: [
      { en: 'Full show', id: 'Pertunjukan penuh' },
      { en: 'Colour ribbons', id: 'Pita warna' },
      { en: 'Star flight', id: 'Lintasan bintang' },
      { en: 'Orbits', id: 'Orbit' },
      { en: 'Horizon', id: 'Cakrawala' },
    ],
    sound: 'demo',
    animated: true,
    draw: drawDemo,
  },
  {
    id: 'solid',
    icon: 'square',
    name: { en: 'Dead pixels', id: 'Dead pixel' },
    hint: { en: 'Look for dots that stay dark or keep the wrong colour', id: 'Cari titik yang tetap gelap atau warnanya berbeda' },
    variants: [
      { en: 'White', id: 'Putih' },
      { en: 'Black', id: 'Hitam' },
      { en: 'Red', id: 'Merah' },
      { en: 'Green', id: 'Hijau' },
      { en: 'Blue', id: 'Biru' },
      same('Cyan'),
      same('Magenta'),
      { en: 'Yellow', id: 'Kuning' },
      { en: 'Grey', id: 'Abu-abu' },
    ],
    draw: (c, w, h, v) => fill(c, w, h, SOLID[v]),
  },
  {
    id: 'gradient',
    icon: 'wave',
    name: { en: 'Gradients', id: 'Gradasi' },
    hint: { en: 'Ramps should be smooth, without visible steps or colour tints', id: 'Gradasi harus halus, tanpa garis bertingkat atau semburat warna' },
    variants: [
      { en: 'Grey', id: 'Abu-abu' },
      { en: 'Red, green, blue', id: 'Merah, hijau, biru' },
      { en: 'Full spectrum', id: 'Spektrum penuh' },
      { en: '32 steps', id: '32 tingkat' },
    ],
    draw(c, w, h, v) {
      if (v === 3) {
        for (let i = 0; i < 32; i++) {
          const g = Math.round((i / 31) * 255);
          const x = Math.round((i * w) / 32);
          c.fillStyle = `rgb(${g} ${g} ${g})`;
          c.fillRect(x, 0, Math.round(((i + 1) * w) / 32) - x, h);
        }
        return;
      }
      const rows = v === 1 ? ['#f00', '#0f0', '#00f'] : ['#fff'];
      rows.forEach((color, i) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        if (v === 2) for (let k = 0; k <= 12; k++) g.addColorStop(k / 12, `hsl(${k * 30} 100% 50%)`);
        else {
          g.addColorStop(0, '#000');
          g.addColorStop(1, color);
        }
        c.fillStyle = g;
        const y = Math.round((i * h) / rows.length);
        c.fillRect(0, y, w, Math.round(((i + 1) * h) / rows.length) - y);
      });
      if (v === 2) {
        // Fade the lower half to black to show dark colours as well.
        const g = c.createLinearGradient(0, h * 0.4, 0, h);
        g.addColorStop(0, 'rgb(0 0 0 / 0)');
        g.addColorStop(1, '#000');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
    },
  },
  {
    id: 'sharpness',
    icon: 'grid',
    name: { en: 'Sharpness', id: 'Ketajaman' },
    hint: { en: 'Lines must be crisp and even. Blur means the resolution or scaling is off', id: 'Garis harus tajam dan rata. Bila kabur, resolusi atau skala layar belum tepat' },
    variants: [
      { en: 'Pixel grid', id: 'Kisi piksel' },
      { en: 'Alignment grid', id: 'Kisi posisi' },
      { en: 'Text', id: 'Teks' },
    ],
    draw(c, w, h, v, _t, s) {
      if (v === 0) {
        // Checkerboard, vertical and horizontal lines at 1, 2 and 3 physical pixels.
        fill(c, w, h, '#000');
        c.fillStyle = '#fff';
        for (let col = 0; col < 3; col++) {
          const n = col + 1;
          const x0 = Math.round((col * w) / 3);
          const x1 = Math.round(((col + 1) * w) / 3);
          const tile = document.createElement('canvas');
          for (let row = 0; row < 3; row++) {
            tile.width = tile.height = n * 2;
            const tc = tile.getContext('2d')!;
            tc.fillStyle = '#fff';
            if (row === 0) {
              tc.fillRect(0, 0, n, n);
              tc.fillRect(n, n, n, n);
            } else if (row === 1) tc.fillRect(0, 0, n, n * 2);
            else tc.fillRect(0, 0, n * 2, n);
            c.fillStyle = c.createPattern(tile, 'repeat')!;
            const y0 = Math.round((row * h) / 3);
            c.fillRect(x0, y0, x1 - x0, Math.round(((row + 1) * h) / 3) - y0);
          }
        }
      } else if (v === 1) {
        fill(c, w, h, '#000');
        c.fillStyle = '#fff';
        const step = Math.round(h / 12);
        for (let x = Math.round(w / 2) % step; x < w; x += step) c.fillRect(x, 0, 1, h);
        for (let y = Math.round(h / 2) % step; y < h; y += step) c.fillRect(0, y, w, 1);
        // Outermost pixels: all four edges must be visible.
        c.fillStyle = '#2dd4bf';
        c.fillRect(0, 0, w, 1);
        c.fillRect(0, h - 1, w, 1);
        c.fillRect(0, 0, 1, h);
        c.fillRect(w - 1, 0, 1, h);
        c.strokeStyle = '#2dd4bf';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(w / 2, h / 2, h * 0.4, 0, TAU);
        c.stroke();
        label(c, `${w} × ${h}`, w / 2, h / 2, h * 0.045);
      } else {
        const half = Math.round(w / 2);
        fill(c, w, h, '#fff');
        c.fillStyle = '#000';
        c.fillRect(half, 0, w - half, h);
        const sizes = [9, 10, 11, 12, 14, 16, 20, 28, 40];
        let y = h * 0.14;
        for (const px of sizes) {
          const size = px * s.dpr;
          const text = `${px}px  CACalm 0123456789 Il1 O0 rn m`;
          label(c, text, half / 2, y, size, '#000');
          label(c, text, half + (w - half) / 2, y, size, '#fff');
          y += size * 1.2 + h * 0.03;
        }
      }
    },
  },
  {
    id: 'contrast',
    icon: 'target',
    name: { en: 'Contrast', id: 'Kontras' },
    hint: { en: 'On a well-adjusted screen every numbered square is just visible', id: 'Pada layar yang tersetel baik, semua kotak bernomor masih terlihat' },
    variants: [
      { en: 'Dark detail', id: 'Detail gelap' },
      { en: 'Bright detail', id: 'Detail terang' },
    ],
    draw(c, w, h, v) {
      fill(c, w, h, v === 0 ? '#000' : '#fff');
      const cols = 8;
      const size = Math.min(w / (cols + 2), h / 3.4);
      for (let i = 0; i < 16; i++) {
        const d = i + 1 + (i > 7 ? (i - 7) * 2 : 0);
        const g = v === 0 ? d : 255 - d;
        const x = w / 2 + ((i % cols) - cols / 2) * size * 1.08;
        const y = h / 2 + (i < cols ? -1.08 : 0.08) * size;
        c.fillStyle = `rgb(${g} ${g} ${g})`;
        c.fillRect(Math.round(x), Math.round(y), Math.round(size), Math.round(size));
        label(c, String(g), x + size / 2, y + size / 2, size * 0.16, v === 0 ? '#4b5563' : '#9ca3af');
      }
    },
  },
  {
    id: 'uniformity',
    icon: 'monitor',
    name: { en: 'Backlight', id: 'Cahaya latar' },
    hint: { en: 'In a dark room, look for glow at the edges and cloudy patches', id: 'Di ruangan gelap, cari cahaya bocor di tepi dan bercak tidak rata' },
    variants: [same('0%'), same('5%'), same('20%'), same('50%'), same('80%')],
    draw(c, w, h, v) {
      const g = [0, 13, 51, 128, 204][v];
      fill(c, w, h, `rgb(${g} ${g} ${g})`);
    },
  },
  {
    id: 'motion',
    icon: 'wind',
    name: { en: 'Motion', id: 'Gerakan' },
    hint: { en: 'Follow a block with your eyes: trails mean ghosting, jumps mean dropped frames', id: 'Ikuti balok dengan mata: jejak berarti ghosting, lompatan berarti frame hilang' },
    variants: [
      { en: 'Dark background', id: 'Latar gelap' },
      { en: 'Grey background', id: 'Latar abu-abu' },
      { en: 'Light background', id: 'Latar terang' },
    ],
    animated: true,
    draw(c, w, h, v, t) {
      fill(c, w, h, ['#000', '#808080', '#fff'][v]);
      const ink = v === 2 ? '#000' : '#fff';
      [240, 480, 960].forEach((speed, i) => {
        const y = Math.round(h * (0.2 + i * 0.2));
        const bh = Math.round(h * 0.11);
        const bw = Math.round(bh * 1.6);
        const span = w + bw;
        const x = Math.round((t * speed) % span) - bw;
        c.fillStyle = ['#2dd4bf', ink, '#f59e0b'][i];
        c.fillRect(x, y, bw, bh);
        c.fillStyle = v === 2 ? '#fff' : '#000';
        for (let k = 1; k < 5; k++) c.fillRect(x + Math.round((k * bw) / 5), y + Math.round(bh / 4), k, Math.round(bh / 2));
        label(c, `${speed} px/s`, w / 2, y - h * 0.025, h * 0.018, v === 1 ? '#000' : '#6b7280');
      });
    },
  },
  {
    id: 'channels',
    icon: 'headphones',
    name: { en: 'Left / right', id: 'Kiri / kanan' },
    hint: { en: 'The sound must come from the side that lights up', id: 'Suara harus datang dari sisi yang menyala' },
    variants: [
      { en: 'Alternate', id: 'Bergantian' },
      { en: 'Left', id: 'Kiri' },
      { en: 'Right', id: 'Kanan' },
      { en: 'Both', id: 'Keduanya' },
    ],
    sound: 'channels',
    animated: true,
    draw(c, w, h, v, _t, s) {
      fill(c, w, h, '#09090b');
      const level = channelLevel(v, s.time);
      (['L', 'R'] as const).forEach((side, i) => {
        const x = w * (i === 0 ? 0.28 : 0.72);
        const k = level[i];
        const r = h * 0.17;
        c.fillStyle = `rgb(20 184 166 / ${0.08 + 0.8 * k})`;
        c.beginPath();
        c.arc(x, h * 0.45, r * (1 + 0.06 * k), 0, TAU);
        c.fill();
        c.strokeStyle = '#14b8a6';
        c.lineWidth = Math.max(2, h * 0.003);
        c.beginPath();
        c.arc(x, h * 0.45, r, 0, TAU);
        c.stroke();
        label(c, side, x, h * 0.45, h * 0.12);
      });
    },
  },
  {
    id: 'sweep',
    icon: 'volume',
    name: { en: 'Frequency sweep', id: 'Sapuan frekuensi' },
    hint: { en: 'Start at a low volume. Listen for buzzing, rattles or gaps', id: 'Mulai dengan volume kecil. Dengarkan dengung, getaran, atau suara yang hilang' },
    variants: [
      { en: '40 Hz – 14 kHz', id: '40 Hz – 14 kHz' },
      { en: 'Bass 40 – 200 Hz', id: 'Bass 40 – 200 Hz' },
    ],
    sound: 'sweep',
    animated: true,
    draw(c, w, h, v, _t, s) {
      fill(c, w, h, '#09090b');
      const { hz, p } = sweepAt(v, s.time);
      const [a, b] = SWEEPS[v];
      const x0 = w * 0.1;
      const x1 = w * 0.9;
      const y = h * 0.62;
      c.lineWidth = Math.max(1, h * 0.002);
      for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
        if (f < a || f > b) continue;
        const x = x0 + (x1 - x0) * (Math.log(f / a) / Math.log(b / a));
        c.strokeStyle = '#3f3f4e';
        c.beginPath();
        c.moveTo(x, y - h * 0.02);
        c.lineTo(x, y + h * 0.02);
        c.stroke();
        label(c, f >= 1000 ? `${f / 1000}k` : String(f), x, y + h * 0.045, h * 0.018, '#a1a1aa');
      }
      c.fillStyle = '#272732';
      c.fillRect(x0, y - h * 0.004, x1 - x0, h * 0.008);
      c.fillStyle = '#14b8a6';
      c.fillRect(x0, y - h * 0.004, (x1 - x0) * p, h * 0.008);
      c.beginPath();
      c.arc(x0 + (x1 - x0) * p, y, h * 0.012, 0, TAU);
      c.fill();
      label(c, hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`, w / 2, h * 0.4, h * 0.11);
    },
  },
  {
    id: 'sync',
    icon: 'clock',
    name: { en: 'Picture and sound', id: 'Gambar dan suara' },
    hint: { en: 'You should hear the click exactly when the ball lands. Bluetooth often lags', id: 'Bunyi klik harus tepat saat bola mendarat. Bluetooth sering terlambat' },
    variants: [{ en: 'Every 2 seconds', id: 'Tiap 2 detik' }],
    sound: 'sync',
    animated: true,
    draw(c, w, h, _v, _t, s) {
      fill(c, w, h, '#09090b');
      const p = ((s.time % SYNC_SECONDS) + SYNC_SECONDS) % SYNC_SECONDS / SYNC_SECONDS; // 0 = landing
      const ground = h * 0.66;
      const r = h * 0.035;
      const near = Math.max(0, 1 - Math.min(p, 1 - p) * 12);
      c.fillStyle = '#272732';
      c.fillRect(w * 0.25, ground, w * 0.5, Math.max(2, h * 0.004));
      c.fillStyle = `rgb(20 184 166 / ${near})`;
      c.fillRect(w * 0.4, ground, w * 0.2, Math.max(2, h * 0.004));
      c.fillStyle = '#ededed';
      c.beginPath();
      c.arc(w / 2, ground - r - h * 0.4 * 4 * p * (1 - p), r, 0, TAU);
      c.fill();
    },
  },
];

// --- Timing shared with audio.ts --------------------------------------------

export const SYNC_SECONDS = 2;
export const SWEEP_SECONDS = 20;
export const SWEEPS: [number, number][] = [
  [40, 14000],
  [40, 200],
];

export function sweepAt(variant: number, time: number): { hz: number; p: number } {
  const [a, b] = SWEEPS[variant];
  const p = (Math.max(0, time) % SWEEP_SECONDS) / SWEEP_SECONDS;
  return { hz: a * Math.pow(b / a, p), p };
}

/** Loudness 0…1 of [left, right] at `time`: one soft tone per second. */
export function channelLevel(variant: number, time: number): [number, number] {
  if (time < 0) return [0, 0];
  const beat = Math.floor(time);
  const p = time - beat;
  const env = p < 0.7 ? Math.sin((p / 0.7) * Math.PI) : 0;
  if (variant === 0) return beat % 2 === 0 ? [env, 0] : [0, env];
  return [variant === 2 ? 0 : env, variant === 1 ? 0 : env];
}
