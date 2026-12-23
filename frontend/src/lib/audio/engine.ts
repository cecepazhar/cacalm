// CACalm playback engine (Web Audio API). Single source of truth for sound —
// the native backend is intentionally not used, so nothing plays twice.
//
// Graph per voice:  BufferSource(loop) → StereoPanner → Gain ─┐
//                                                           master Gain → Compressor → output
//
// "output" is ctx.destination, except on the Linux desktop app where the mix is
// handed to a native player (native-out.ts) because WebKitGTK's GStreamer sinks
// garble it or go silent on Bluetooth.
//
// All volume changes are ramped to avoid zipper noise / clicks.
//
// Output-device resilience: PipeWire/WebKitGTK can suspend, freeze or close the
// AudioContext when the default sink changes (speakers → Bluetooth/USB). A
// devicechange listener, context state listener and watchdog detect this and
// rebuild the graph, restarting every wanted voice at its saved loop position.
// Rebuilds are a last resort (see recovery.ts): Bluetooth sinks stall the clock
// whenever a new stream opens, so rebuilding eagerly turns a hiccup into a loop.
// A rebuild budget acts as a circuit breaker; once it trips we stop rebuilding,
// tell the UI, and wait for the clock to recover or the user to press Play.

import {
  DEVICE_SETTLE_MS,
  RESUME_PROBE_MS,
  WATCHDOG_INTERVAL_MS,
  clockAdvanced,
  contextIsDead,
  isInterruptedState,
  loopPositionAt,
  nextRebuildAt,
  recentRebuilds,
  stallAction,
  wrapOffset,
} from './recovery';
import { SOUND_BY_ID } from './catalog';
import { connectOutput } from './native-out';

/** Built-in sounds that exist only as a recording (no procedural fallback). */
const RECORDING_ONLY = new Set(['r-angklung']);

/** Every other built-in catalogue sound has a procedural generator in generators.ts. */
const hasGenerator = (id: string) => SOUND_BY_ID.has(id) && !RECORDING_ONLY.has(id);

const GEN_RATE = 32000;
// Rendered loops kept in memory (each 2–10 MB). Everything not playing is released
// TRIM_AFTER_MS after playback stops.
const MAX_CACHED = 4;
const TRIM_AFTER_MS = 120_000;
const WORKER_IDLE_MS = 60_000;
const RECOVERED_FADE_SEC = 0.12;

/** Returns encoded audio to decode, or a ready buffer (hybrid sounds build their own). */
type Loader = (ctx: BaseAudioContext) => Promise<ArrayBuffer | AudioBuffer>;

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
  startedAt: number;
  duration: number;
}

class CalmEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Map<string, Voice>();
  private starting = new Set<string>();
  private cache = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer>>();
  private wanted = new Map<string, { volume: number; pan: number }>();
  private customLoaders = new Map<string, Loader>();
  private worker: Worker | null = null;
  private workerFailed = false;
  private reqId = 0;
  private waiters = new Map<number, { resolve: (v: [Float32Array, Float32Array]) => void; reject: (e: Error) => void }>();
  private masterVolume = 0.8;
  private onLoading: ((id: string, loading: boolean) => void) | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private trimTimer: ReturnType<typeof setTimeout> | null = null;
  private workerIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private deviceTimer: ReturnType<typeof setTimeout> | null = null;
  private deviceListenerAttached = false;
  private recoveryPromise: Promise<void> | null = null;
  private recovering = false;
  private recoveryAgain = false;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private retryAt = new Map<string, number>();
  private lastCtxTime = -1;
  private stalledSince = 0;
  private ctxCreatedAt = 0;
  private rebuildHistory: number[] = [];
  private outputFailed = false;
  private onOutput: ((failed: boolean) => void) | null = null;
  private testBuses = 0;

  setLoadingListener(fn: (id: string, loading: boolean) => void) {
    this.onLoading = fn;
  }

  /** Called with true when the rebuild budget is exhausted, false once audio flows again. */
  setOutputListener(fn: (failed: boolean) => void) {
    this.onOutput = fn;
  }

  private setOutputFailed(failed: boolean) {
    if (this.outputFailed === failed) return;
    this.outputFailed = failed;
    this.onOutput?.(failed);
  }

  /** Close the circuit breaker: forget past rebuilds so recovery may try again. */
  private resetBreaker() {
    this.rebuildHistory = [];
    this.setOutputFailed(false);
  }

  registerCustom(id: string, loader: Loader) {
    this.customLoaders.set(id, loader);
  }

  private buildContext(): AudioContext {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx({ latencyHint: 'playback' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.masterVolume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.3;
    this.master.connect(comp);
    void connectOutput(ctx, comp, () => this.ctx === ctx);
    ctx.onstatechange = () => this.onContextState(ctx);
    this.ctxCreatedAt = Date.now();
    this.lastCtxTime = -1;
    this.stalledSince = 0;
    this.attachDeviceListener();
    return ctx;
  }

  /** Disconnect everything and release the context. Safe to call repeatedly. */
  private teardownContext() {
    for (const v of this.voices.values()) this.disposeVoice(v);
    this.voices.clear();
    const old = this.ctx;
    if (old) {
      old.onstatechange = null;
      if (!contextIsDead(old.state)) void old.close().catch(() => {});
    }
    try {
      this.master?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.ctx = null;
    this.master = null;
    this.lastCtxTime = -1;
    this.stalledSince = 0;
  }

  /** Replace the context/graph; a fresh context binds to the current default sink. */
  private rebuildContext(): AudioContext {
    this.teardownContext();
    return this.buildContext();
  }

  private attachDeviceListener() {
    if (this.deviceListenerAttached) return;
    try {
      const md: MediaDevices | undefined = navigator.mediaDevices;
      if (!md || typeof md.addEventListener !== 'function') return;
      md.addEventListener('devicechange', this.onDeviceChange);
      this.deviceListenerAttached = true;
    } catch {
      /* mediaDevices unavailable */
    }
  }

  /**
   * The OS default output changed. Rebuilding is the only reliable way to make
   * WebKitGTK re-open the sink, so do it once the device switch has settled.
   * With nothing playing we just drop the context; the next play rebuilds it.
   */
  private onDeviceChange = () => {
    if (this.deviceTimer) clearTimeout(this.deviceTimer);
    this.deviceTimer = setTimeout(() => {
      this.deviceTimer = null;
      if (this.wanted.size > 0) {
        // A devicechange can also be emitted when WebKit opens its own stream.
        // Do NOT force a rebuild here: first probe the existing context, and
        // only rebuild if it is really dead. Bluetooth sinks would otherwise
        // be torn down and re-opened repeatedly.
        void this.recoverAudio('output device changed');
      } else if (this.ctx) {
        this.cancelIdle();
        this.teardownContext();
      }
    }, DEVICE_SETTLE_MS);
  };

  private onContextState(ctx: AudioContext) {
    if (ctx !== this.ctx) return;
    // Suspends we do ourselves happen only while idle (wanted.size === 0).
    if (this.wanted.size === 0) return;
    if (contextIsDead(ctx.state)) {
      void this.recoverAudio('context closed');
      return;
    }
    // `suspended`/`interrupted` can be a normal transient while a Bluetooth
    // sink negotiates. Try to resume; let the watchdog rebuild only after a
    // longer grace period.
    if (isInterruptedState(ctx.state)) void this.tryResume(ctx);
  }

  private ensure(): AudioContext {
    let ctx = this.ctx;
    if (!ctx || contextIsDead(ctx.state)) {
      const hadContext = ctx !== null;
      ctx = this.rebuildContext();
      // A closed context means every old voice died with it; restore the rest.
      if (hadContext && this.wanted.size > 0) void this.recoverAudio('context recreated');
    }
    if (this.wanted.size > 0 && isInterruptedState(ctx.state)) void this.tryResume(ctx);
    return ctx;
  }

  private async tryResume(ctx: AudioContext): Promise<boolean> {
    if (ctx.state === 'running') return true;
    if (contextIsDead(ctx.state)) return false;
    try {
      // Never await resume() unbounded: on a dead sink WebKitGTK can leave the
      // promise pending forever, which would stall recovery.
      await Promise.race([ctx.resume().catch(() => {}), delay(RESUME_PROBE_MS)]);
    } catch {
      return false;
    }
    const state: string = ctx.state;
    return state === 'running';
  }

  /** Resume if needed, then verify the audio clock actually advances. */
  private async contextAlive(ctx: AudioContext): Promise<boolean> {
    if (!(await this.tryResume(ctx))) return false;
    const before = ctx.currentTime;
    await delay(RESUME_PROBE_MS);
    return this.ctx === ctx && ctx.state === 'running' && clockAdvanced(before, ctx.currentTime);
  }

  private getWorker(): Worker | null {
    if (this.worker || this.workerFailed) return this.worker;
    try {
      this.worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent) => {
        const { reqId, L, R, error } = e.data as {
          reqId: number;
          L?: Float32Array;
          R?: Float32Array;
          error?: string;
        };
        const w = this.waiters.get(reqId);
        if (!w) return;
        this.waiters.delete(reqId);
        this.armWorkerIdle();
        if (error || !L || !R) w.reject(new Error(error ?? 'render failed'));
        else w.resolve([L, R]);
      };
      this.worker.onerror = () => {
        this.workerFailed = true;
        this.worker = null;
        for (const w of this.waiters.values()) w.reject(new Error('worker failed'));
        this.waiters.clear();
      };
    } catch {
      this.workerFailed = true;
      this.worker = null;
    }
    return this.worker;
  }

/** Terminates the render worker after a minute without work (it holds ~10–20 MB). */
  private armWorkerIdle() {
    if (this.workerIdleTimer) clearTimeout(this.workerIdleTimer);
    this.workerIdleTimer = setTimeout(() => {
      if (this.worker && this.waiters.size === 0) {
        this.worker.terminate();
        this.worker = null;
      }
    }, WORKER_IDLE_MS);
  }

  private get idle(): boolean {
    return this.testBuses === 0 && this.voices.size === 0 && this.wanted.size === 0 && this.pending.size === 0;
  }

  private cancelIdle() {
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    if (this.trimTimer) clearTimeout(this.trimTimer);
    this.suspendTimer = this.trimTimer = null;
  }

  /**
   * When nothing plays: suspend the AudioContext once fades finish (stops the audio
   * thread from processing silence) and later release the cached buffers.
   */
  private scheduleIdle(afterSec: number) {
    if (this.wanted.size > 0 || !this.idle || !this.ctx) return;
    this.cancelIdle();
    this.suspendTimer = setTimeout(() => {
      if (this.wanted.size === 0 && this.idle && this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    }, afterSec * 1000 + 300);
    this.trimTimer = setTimeout(() => {
      if (this.wanted.size === 0 && this.idle) this.cache.clear();
    }, TRIM_AFTER_MS);
  }

  private async render(id: string): Promise<[Float32Array, Float32Array]> {
    const worker = this.getWorker();
    if (worker) {
      try {
        return await new Promise((resolve, reject) => {
          const reqId = ++this.reqId;
          this.waiters.set(reqId, { resolve, reject });
          worker.postMessage({ reqId, id, sr: GEN_RATE });
        });
      } catch {
        // fall through to main-thread rendering
      }
    }
    const { renderSound } = await import('./generators');
    return renderSound(id, GEN_RATE);
  }

  private async load(id: string): Promise<AudioBuffer> {
    const hit = this.cache.get(id);
    if (hit) {
      this.cache.delete(id);
      this.cache.set(id, hit); // LRU bump
      return hit;
    }
    const inflight = this.pending.get(id);
    if (inflight) return inflight;
    const ctx = this.ensure();
    const p = (async () => {
      this.onLoading?.(id, true);
      try {
        let buf: AudioBuffer | null = null;
        const custom = this.customLoaders.get(id);
        if (custom) {
          try {
            const data = await custom(ctx);
            buf = data instanceof AudioBuffer ? data : await ctx.decodeAudioData(data);
          } catch (e) {
            // A built-in sound whose recording can't be fetched or decoded here
            // (e.g. no Opus decoder) falls back to its procedural generator.
            // User sounds have no generator, so their error stands.
            if (!hasGenerator(id)) throw e;
            console.warn(`CACalm: recording for ${id} unavailable, using procedural sound`, e);
          }
        }
        if (!buf) {
          const [L, R] = await this.render(id);
          buf = ctx.createBuffer(2, L.length, GEN_RATE);
          buf.copyToChannel(L as Float32Array<ArrayBuffer>, 0);
          buf.copyToChannel(R as Float32Array<ArrayBuffer>, 1);
        }
        this.cache.set(id, buf);
        this.evict();
        return buf;
      } finally {
        this.pending.delete(id);
        this.onLoading?.(id, false);
      }
    })();
    this.pending.set(id, p);
    return p;
  }

  private evict() {
    for (const key of this.cache.keys()) {
      if (this.cache.size <= MAX_CACHED) break;
      if (!this.voices.has(key) && !this.wanted.has(key)) this.cache.delete(key);
    }
  }

  /** Warm the cache without playing (e.g. for the restored mix). */
  preload(ids: string[]) {
    for (const id of ids) void this.load(id).catch(() => {});
  }

  /** Renders the given sounds now (used by the boot splash). Never rejects. */
  async warm(ids: string[]): Promise<void> {
    await Promise.all(ids.map((id) => this.load(id).catch(() => undefined)));
    // Pre-rendering created the AudioContext; put it to sleep until Play (keep the buffers).
    if (this.wanted.size === 0 && this.idle && this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  /**
   * Create the voice graph for one sound. Used by play() and by recovery.
   * `offset` is a loop position in seconds; omitted = random (breathing guides
   * always start at the inhale). Recovery passes a short fade-in to avoid clicks.
   */
  private startVoice(
    id: string,
    buffer: AudioBuffer,
    volume: number,
    pan: number,
    offset?: number,
    fadeSec = 0.45
  ): boolean {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || contextIsDead(ctx.state) || this.voices.has(id) || !this.wanted.has(id)) {
      return false;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.value = 0;
    g.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), now, fadeSec);
    src.connect(p);
    p.connect(g);
    g.connect(master);
    const start = wrapOffset(offset ?? (id.startsWith('r-breath') ? 0 : Math.random() * buffer.duration), buffer.duration);
    try {
      src.start(0, start);
    } catch (e) {
      try {
        src.disconnect();
        p.disconnect();
        g.disconnect();
      } catch {
        /* nothing connected */
      }
      console.warn('[audio] could not start', id, e);
      return false;
    }
    this.voices.set(id, { src, gain: g, pan: p, startedAt: now - start, duration: buffer.duration });
    return true;
  }

  /** Load (from cache if possible) and start one wanted voice. */
  private async startWanted(id: string, offset: number | undefined, fadeSec: number): Promise<boolean> {
    if (!this.wanted.has(id) || this.voices.has(id) || this.starting.has(id)) return false;
    this.starting.add(id);
    this.armWatchdog();
    try {
      const buf = await this.load(id);
      const want = this.wanted.get(id);
      if (!want || this.voices.has(id)) return false;
      const started = this.startVoice(id, buf, want.volume, want.pan, offset, fadeSec);
      if (started) this.retryAt.delete(id);
      return started;
    } catch (e) {
      console.warn('[audio] could not restart', id, e);
      return false;
    } finally {
      this.starting.delete(id);
    }
  }

  /** Restart every wanted sound that has no voice on the current context. */
  private startMissingVoices(offsets: Map<string, number>) {
    for (const id of this.wanted.keys()) {
      if (this.voices.has(id) || this.starting.has(id)) continue;
      void this.startWanted(id, offsets.get(id), RECOVERED_FADE_SEC);
    }
  }

  private snapshotPositions(): Map<string, number> {
    const out = new Map<string, number>();
    for (const id of this.wanted.keys()) {
      const pos = this.loopPosition(id);
      if (pos !== null) out.set(id, pos);
    }
    return out;
  }

  /**
   * Recover playback after the output device (or AudioContext) died.
   * Dedupes concurrent calls: try resume + clock probe first, and rebuild the
   * graph (restarting every wanted voice at its saved loop position) only if the
   * rebuild budget allows it. The watchdog keeps checking afterwards.
   */
  recoverAudio(reason: string, forceRebuild = false): Promise<void> {
    if (this.wanted.size === 0) return Promise.resolve();
    if (this.recoveryPromise) {
      if (forceRebuild) this.recoveryAgain = true;
      return this.recoveryPromise;
    }
    if (this.recovering) {
      if (forceRebuild) this.recoveryAgain = true;
      return Promise.resolve();
    }
    this.recovering = true;
    const p: Promise<void> = this.runRecovery(reason, forceRebuild)
      .catch((e: unknown) => console.warn('[audio] recovery failed', e))
      .finally(() => {
        this.recovering = false;
        this.recoveryPromise = null;
        if (this.recoveryAgain) {
          this.recoveryAgain = false;
          void this.recoverAudio('output changed again', true);
        }
      });
    this.recoveryPromise = p;
    return p;
  }

  private async runRecovery(reason: string, forceRebuild: boolean): Promise<void> {
    if (this.wanted.size === 0) return;
    this.cancelIdle();
    const offsets = this.snapshotPositions();
    for (;;) {
      if (this.wanted.size === 0) return;

      const current = this.ctx;
      if (current && !forceRebuild && !contextIsDead(current.state)) {
        if (await this.contextAlive(current)) {
          if (this.wanted.size === 0) return;
          this.startMissingVoices(offsets);
          return;
        }
      }
      if (this.wanted.size === 0) return;

      const now = Date.now();
      this.rebuildHistory = recentRebuilds(this.rebuildHistory, now);
      const allowedAt = nextRebuildAt(this.rebuildHistory, now);
      if (allowedAt === null) {
        // Budget exhausted: rebuilding again would only restart the Bluetooth
        // transport handshake. Keep the current context and let the watchdog
        // resume it; play() or a recovered clock closes the breaker.
        if (!this.outputFailed) {
          console.warn(
            `[audio] ${this.rebuildHistory.length} rebuilds in the last minute; pausing recovery (${reason})`
          );
        }
        this.setOutputFailed(true);
        return;
      }
      if (allowedAt > now) {
        // Too soon after the last rebuild: wait, then probe again (the sink may
        // have come back by itself in the meantime).
        await delay(allowedAt - now);
        continue;
      }

      console.warn(`[audio] rebuilding output (#${this.rebuildHistory.length + 1} this minute):`, reason);
      this.rebuildHistory.push(now);
      this.rebuildContext();
      // Start the wanted voices immediately. A fresh WebKitGTK context can take
      // longer than the probe window to advance currentTime on a Bluetooth
      // sink; the watchdog gives it a grace period before judging it.
      this.startMissingVoices(offsets);
      return;
    }
  }

  private armWatchdog() {
    if (this.watchdog) return;
    this.lastCtxTime = this.ctx?.currentTime ?? -1;
    this.stalledSince = 0;
    this.watchdog = setInterval(() => this.watchdogTick(), WATCHDOG_INTERVAL_MS);
  }

  private disarmWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.lastCtxTime = -1;
    this.stalledSince = 0;
    this.retryAt.clear();
  }

  private watchdogTick() {
    if (this.wanted.size === 0) {
      this.disarmWatchdog();
      return;
    }
    if (this.recovering) return;
    const ctx = this.ctx;
    // Breaker open and nothing left to resume: wait for play() to retry.
    if (this.outputFailed && (!ctx || contextIsDead(ctx.state))) return;
    if (!ctx) {
      void this.recoverAudio('context missing');
      return;
    }
    if (contextIsDead(ctx.state)) {
      void this.recoverAudio('context closed');
      return;
    }
    const now = Date.now();
    const t = ctx.currentTime;
    if (this.lastCtxTime < 0 || t + 0.5 < this.lastCtxTime) {
      // Fresh context (or time moved backwards): restart the stall window.
      this.lastCtxTime = t;
      this.stalledSince = 0;
    }

    // A load that failed mid-switch must not leave a wanted sound silent.
    for (const id of this.wanted.keys()) {
      if (this.voices.has(id) || this.starting.has(id)) continue;
      if (now < (this.retryAt.get(id) ?? 0)) continue;
      this.retryAt.set(id, now + 2000);
      void this.startWanted(id, undefined, RECOVERED_FADE_SEC);
    }
    if (this.recovering) return;

    if (ctx.state === 'running' && clockAdvanced(this.lastCtxTime, t)) {
      // Audio is flowing: the output recovered (by itself or after a rebuild).
      this.lastCtxTime = t;
      this.stalledSince = 0;
      // Clear the warning but keep the rebuild history: it expires on its own,
      // so a flapping sink cannot reopen the breaker after one good second.
      this.setOutputFailed(false);
      return;
    }

    if (!this.stalledSince) this.stalledSince = now;
    const action = stallAction({
      state: ctx.state,
      stalledMs: now - this.stalledSince,
      ageMs: now - this.ctxCreatedAt,
    });
    if (action === 'wait') return;
    if (action === 'resume' || this.outputFailed) {
      // Short stalls (Bluetooth transport acquire, codec renegotiation) are
      // ridden out with resume(); with the breaker open we never rebuild here.
      void this.tryResume(ctx);
      return;
    }
    this.stalledSince = 0;
    void this.recoverAudio(ctx.state === 'running' ? 'audio clock frozen' : `context ${ctx.state}`);
  }

  async play(id: string, volume: number, pan = 0): Promise<void> {
    this.cancelIdle();
    // Pressing Play is an explicit "try again": allow recovery to rebuild anew.
    if (this.outputFailed) this.resetBreaker();
    this.wanted.set(id, { volume, pan });
    this.armWatchdog();
    if (this.voices.has(id)) {
      this.setVolume(id, volume);
      this.setPan(id, pan);
      return;
    }
    if (this.starting.has(id)) return; // recovery is already restoring this voice
    const buf = await this.load(id);
    const want = this.wanted.get(id);
    if (!want || this.voices.has(id) || this.starting.has(id)) return; // stopped (or started) meanwhile
    this.ensure();
    this.startVoice(id, buf, want.volume, want.pan);
  }

  private disposeVoice(v: Voice) {
    v.src.onended = null;
    try {
      v.src.stop();
    } catch {
      /* already stopped */
    }
    try {
      v.src.disconnect();
    } catch {
      /* already disconnected */
    }
    try {
      v.pan.disconnect();
    } catch {
      /* already disconnected */
    }
    try {
      v.gain.disconnect();
    } catch {
      /* already disconnected */
    }
  }

  stop(id: string, fade = 0.8) {
    this.wanted.delete(id);
    this.retryAt.delete(id);
    if (this.wanted.size === 0) this.disarmWatchdog();
    const v = this.voices.get(id);
    if (!v) {
      this.scheduleIdle(0);
      return;
    }
    this.voices.delete(id);
    const ctx = this.ctx;
    if (!ctx || contextIsDead(ctx.state)) {
      this.disposeVoice(v);
      this.scheduleIdle(0);
      return;
    }
    const now = ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setValueAtTime(v.gain.gain.value, now);
    v.gain.gain.setTargetAtTime(0, now, fade / 4);
    try {
      v.src.stop(now + fade + 0.2);
    } catch {
      /* already stopped */
    }
    v.src.onended = () => {
      v.src.disconnect();
      v.pan.disconnect();
      v.gain.disconnect();
    };
    this.scheduleIdle(fade + 0.2);
  }

  stopAll(fade = 0.8) {
    for (const id of [...this.voices.keys(), ...this.wanted.keys()]) this.stop(id, fade);
  }

  setVolume(id: string, volume: number) {
    const w = this.wanted.get(id);
    if (w) w.volume = volume;
    const v = this.voices.get(id);
    const ctx = this.ctx;
    if (v && ctx && !contextIsDead(ctx.state)) {
      v.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), ctx.currentTime, 0.06);
    }
  }

  setPan(id: string, pan: number) {
    const w = this.wanted.get(id);
    if (w) w.pan = pan;
    const v = this.voices.get(id);
    const ctx = this.ctx;
    if (v && ctx && !contextIsDead(ctx.state)) {
      v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, 0.06);
    }
  }

  setMaster(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    const ctx = this.ctx;
    if (this.master && ctx && !contextIsDead(ctx.state)) {
      this.master.gain.setTargetAtTime(this.masterVolume, ctx.currentTime, 0.08);
    }
  }

  /** Slowly fades the master to silence (sleep timer). Resolves when done. */
  fadeOutMaster(seconds: number): Promise<void> {
    const ctx = this.ctx;
    if (!this.master || !ctx || contextIsDead(ctx.state)) return Promise.resolve();
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + seconds);
    return new Promise((r) => setTimeout(r, seconds * 1000));
  }

  restoreMaster() {
    const ctx = this.ctx;
    if (!this.master || !ctx || contextIsDead(ctx.state)) return;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.masterVolume, now, 0.1);
  }

  /** Position (seconds) inside the loop of a playing voice. */
  loopPosition(id: string): number | null {
    const v = this.voices.get(id);
    if (!v || !this.ctx) return null;
    return loopPositionAt(this.ctx.currentTime, v.startedAt, v.duration);
  }

  isPlaying(id: string): boolean {
    return this.voices.has(id);
  }

  /**
   * A gain node into the master, for sounds scheduled outside the mixer (screen test).
   * Keeps the context awake until `close` is called.
   */
  openTestBus(): { ctx: AudioContext; out: GainNode; close: () => void } {
    this.cancelIdle();
    const ctx = this.ensure();
    void this.tryResume(ctx);
    const out = ctx.createGain();
    out.connect(this.master!);
    this.testBuses++;
    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      this.testBuses--;
      if (!contextIsDead(ctx.state)) out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      setTimeout(() => {
        out.disconnect();
        this.scheduleIdle(0);
      }, 200);
    };
    return { ctx, out, close };
  }

  /** Soft bell used for timer phase changes. */
  chime(volume = 0.35) {
    this.cancelIdle();
    const ctx = this.ensure();
    void this.tryResume(ctx);
    // Let the bell ring out, then go back to sleep if nothing else is playing.
    setTimeout(() => this.scheduleIdle(0), 2500);
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);
    for (const [f, a, d] of [
      [880, 0.5, 2.2],
      [880 * 2.76, 0.15, 0.9],
      [1318.5, 0.3, 1.8],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(a, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d);
      o.connect(g);
      g.connect(out);
      o.start(now);
      o.stop(now + d + 0.05);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const engine = new CalmEngine();
