// Hybrid sounds: one recorded hit (an AI one-shot under static/audio/ai/oneshot)
// laid out on an exact grid into a seamless loop buffer. The model cannot keep
// a precise tempo, so timing comes from here: 1 s clock, 60 bpm heart, bowl every 12 s.
// Hits that run past the end wrap to the start, so the loop has no seam.

interface Pattern {
  shot: string;
  /** Loop length in seconds (a whole number of beats). */
  seconds: number;
  /** Seconds between hits. */
  every: number;
  /** Random gain per hit, ± dB. */
  gainJitterDb: number;
  /** Random playback rate per hit, ± fraction (small pitch/timbre variation). */
  rateJitter: number;
  /** Random timing per hit, ± seconds (the average tempo stays exact). */
  timeJitter: number;
  /** Rate multiplier for every second hit (tick–tock); 1 = off. */
  altRate: number;
}

export const HYBRID: Record<string, Pattern> = {
  'f-clock': { shot: 'clock-tick', seconds: 30, every: 1, gainJitterDb: 0.8, rateJitter: 0.004, timeJitter: 0, altRate: 0.93 },
  's-heartbeat': { shot: 'heartbeat-beat', seconds: 30, every: 1, gainJitterDb: 1.2, rateJitter: 0.01, timeJitter: 0.012, altRate: 1 },
  'm-bowl': { shot: 'bowl-strike', seconds: 36, every: 12, gainJitterDb: 1.5, rateJitter: 0.003, timeJitter: 0, altRate: 1 },
};

/** Small deterministic PRNG so the same loop is built every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function buildHybrid(ctx: BaseAudioContext, id: string): Promise<AudioBuffer> {
  const p = HYBRID[id];
  const res = await fetch(`/audio/ai/oneshot/${p.shot}.opus`);
  if (!res.ok) throw new Error(`AI one-shot missing: ${p.shot}`);
  const shot = await ctx.decodeAudioData(await res.arrayBuffer());
  const sr = shot.sampleRate;
  const n = Math.round(p.seconds * sr);
  // Render off the main thread: one source per hit, then fold the tail that
  // rang past the loop end back onto the start so the loop has no seam.
  const minRate = Math.min(1 - p.rateJitter, (1 - p.rateJitter) * p.altRate);
  const extra = Math.ceil(shot.duration / minRate * sr) + Math.ceil(p.timeJitter * sr) + 1;
  const off = new OfflineAudioContext(2, n + extra, sr);
  const rand = rng(id.length * 7919 + n);
  const span = (a: number) => (rand() * 2 - 1) * a;
  const hits = Math.round(p.seconds / p.every);
  for (let h = 0; h < hits; h++) {
    const s = off.createBufferSource();
    s.buffer = shot;
    s.playbackRate.value = (1 + span(p.rateJitter)) * (h % 2 ? p.altRate : 1);
    const g = off.createGain();
    g.gain.value = 10 ** (span(p.gainJitterDb) / 20);
    s.connect(g);
    g.connect(off.destination);
    s.start(Math.max(0, h * p.every + (h ? span(p.timeJitter) : 0)));
  }
  const full = await off.startRendering();
  const out = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const src = full.getChannelData(c);
    const dst = out.getChannelData(c);
    dst.set(src.subarray(0, n));
    for (let i = n; i < src.length; i++) dst[(i - n) % n] += src[i];
  }
  return out;
}
