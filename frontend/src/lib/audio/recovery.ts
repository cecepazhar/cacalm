// Pure timing/policy helpers for output-device recovery in the audio engine.
// Kept free of DOM and Web Audio access so they can be unit-tested without mocks.
//
// Policy: tearing down an AudioContext is expensive on Bluetooth sinks (every new
// stream re-acquires the A2DP transport, which itself stalls the clock for 1–3 s).
// So a stall is answered with resume() first; the graph is rebuilt only when the
// context is closed or has been stalled for a long time, never while it is still
// young, and never more often than the rebuild budget allows.

/** How long we let currentTime advance before declaring a resumed context dead. */
export const RESUME_PROBE_MS = 1000;
/** Watchdog cadence while sounds are wanted. */
export const WATCHDOG_INTERVAL_MS = 1000;
/** Stalls shorter than this are ignored on a running context (Bluetooth jitter). */
export const STALL_TOLERANCE_MS = 2000;
/** A suspended/interrupted context gets this long to resume before a rebuild. */
export const NON_RUNNING_GRACE_MS = 8000;
/** A running context whose clock has not moved this long is rebuilt. */
export const FROZEN_REBUILD_MS = 12000;
/** A freshly built context is never rebuilt for stalling before this age. */
export const FRESH_CONTEXT_GRACE_MS = 8000;
/** Minimum gap after the previous rebuild, for the 2nd and 3rd rebuild in the window (ms). */
export const REBUILD_BACKOFF_MS = [2000, 5000] as const;
/** Rebuild budget: at most this many rebuilds per REBUILD_WINDOW_MS. */
export const MAX_REBUILDS_PER_WINDOW = 3;
export const REBUILD_WINDOW_MS = 60_000;
/** Settle time after a devicechange before rebinding the context. */
export const DEVICE_SETTLE_MS = 400;
/** Smallest clock delta that counts as progress (seconds). */
export const CLOCK_EPSILON = 0.0005;

/** True when the context cannot be resumed and has to be recreated. */
export function contextIsDead(state: string): boolean {
  return state === 'closed';
}

/** States that should be fixed with resume() before resorting to a rebuild. */
export function isInterruptedState(state: string): boolean {
  return state === 'suspended' || state === 'interrupted';
}

/** Whether currentTime moved enough to prove the audio thread is alive. */
export function clockAdvanced(before: number, after: number): boolean {
  return after - before > CLOCK_EPSILON;
}

export type StallAction = 'wait' | 'resume' | 'rebuild';

/**
 * What the watchdog should do about a context whose clock is not advancing.
 * `stalledMs` is how long the clock has not moved, `ageMs` the context's age.
 */
export function stallAction(input: { state: string; stalledMs: number; ageMs: number }): StallAction {
  const { state, stalledMs, ageMs } = input;
  if (contextIsDead(state)) return 'rebuild';
  const running = state === 'running';
  if (running && stalledMs < STALL_TOLERANCE_MS) return 'wait';
  // A young context is still opening its sink (Bluetooth transport acquire).
  if (ageMs < FRESH_CONTEXT_GRACE_MS) return 'resume';
  const limit = running ? FROZEN_REBUILD_MS : NON_RUNNING_GRACE_MS;
  return stalledMs >= limit ? 'rebuild' : 'resume';
}

/** Rebuild timestamps that still count against the budget. */
export function recentRebuilds(history: readonly number[], now: number, windowMs = REBUILD_WINDOW_MS): number[] {
  return history.filter((t) => now - t < windowMs);
}

/**
 * Earliest time the next rebuild may run, given past rebuild timestamps.
 * Returns null when the budget is exhausted (circuit breaker open).
 */
export function nextRebuildAt(history: readonly number[], now: number): number | null {
  const recent = recentRebuilds(history, now);
  if (recent.length >= MAX_REBUILDS_PER_WINDOW) return null;
  if (recent.length === 0) return now;
  const last = Math.max(...recent);
  const wait = REBUILD_BACKOFF_MS[Math.min(recent.length - 1, REBUILD_BACKOFF_MS.length - 1)];
  return Math.max(now, last + wait);
}

/** Loop position in [0, duration) for a voice started at `startedAt`. */
export function loopPositionAt(now: number, startedAt: number, duration: number): number {
  if (!(duration > 0)) return 0;
  return (((now - startedAt) % duration) + duration) % duration;
}

/** Clamp an offset into [0, duration); missing/zero duration starts at zero. */
export function wrapOffset(offset: number | undefined, duration: number): number {
  if (!(duration > 0) || offset === undefined || !Number.isFinite(offset)) return 0;
  return ((offset % duration) + duration) % duration;
}
