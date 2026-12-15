// Native output bridge (Linux desktop only).
//
// WebKitGTK plays Web Audio through GStreamer, and on PipeWire systems none of
// its sinks is both clean and reliable (pipewiresink garbles the signal, while
// pulsesink/alsasink go silent on Bluetooth). There the final mix is tapped by an
// AudioWorklet and sent to Rust (src/native_out.rs), which plays it with cpal.
// Everywhere else, or if anything here fails, the mix goes to ctx.destination.

import { isTauri } from '$lib/env';

const WORKLET_URL = '/pcm-tap.worklet.js';
/** Blocks queued while an IPC call is in flight (~46 ms each); older ones are dropped. */
const MAX_QUEUED = 16;

type Invoke = (cmd: string, args?: unknown) => Promise<unknown>;

let invokeFn: Promise<Invoke | null> | null = null;
/** Set once the native side says it is unusable; the rest of the session uses WebKit. */
let disabled = false;

function getInvoke(): Promise<Invoke | null> {
  if (!invokeFn) {
    invokeFn = isTauri()
      ? import('@tauri-apps/api/core').then((m) => m.invoke as Invoke).catch(() => null)
      : Promise.resolve(null);
  }
  return invokeFn;
}

/**
 * Routes `input` to the speakers: through the native output where it is in use,
 * otherwise straight to ctx.destination. `stillCurrent` guards against the
 * context having been replaced while this was being set up.
 */
export async function connectOutput(
  ctx: AudioContext,
  input: AudioNode,
  stillCurrent: () => boolean
): Promise<void> {
  const direct = () => {
    if (stillCurrent()) input.connect(ctx.destination);
  };
  if (disabled || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return direct();
  const invoke = await getInvoke();
  if (!invoke) return direct();

  let tap: AudioWorkletNode;
  try {
    if (!(await invoke('native_audio_start', { sampleRate: ctx.sampleRate }))) {
      disabled = true;
      return direct();
    }
    await ctx.audioWorklet.addModule(WORKLET_URL);
    if (!stillCurrent()) return;
    tap = new AudioWorkletNode(ctx, 'pcm-tap', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
  } catch (e) {
    console.warn('[audio] native output unavailable, using WebKit output', e);
    return direct();
  }

  let queue: Float32Array[] = [];
  let inFlight = false;
  const fallBack = (e: unknown) => {
    console.warn('[audio] native output failed, switching to WebKit output', e);
    disabled = true;
    tap.port.onmessage = null;
    queue = [];
    try {
      input.disconnect(tap);
    } catch {
      /* already gone */
    }
    direct();
  };
  const pump = () => {
    if (inFlight || queue.length === 0 || disabled) return;
    const parts = queue;
    queue = [];
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Float32Array(n);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    inFlight = true;
    invoke('native_audio_push', new Uint8Array(out.buffer))
      .then(() => {
        inFlight = false;
        pump();
      })
      .catch((e) => {
        inFlight = false;
        fallBack(e);
      });
  };
  tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
    queue.push(e.data);
    if (queue.length > MAX_QUEUED) queue.splice(0, queue.length - MAX_QUEUED);
    pump();
  };
  input.connect(tap);
  tap.connect(ctx.destination); // keeps the worklet pulled; it outputs silence
}
