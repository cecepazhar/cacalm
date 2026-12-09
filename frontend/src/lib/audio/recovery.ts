// Pure timing/policy helpers for output-device recovery in the audio engine.
// Kept free of DOM and Web Audio access so they can be unit-tested without mocks.

/** How long we let currentTime advance before declaring a resumed context dead. */
export const RESUME_PROBE_MS = 1000;
/** Watchdog cadence while sounds are wanted. */
export const WATCHDOG_INTERVAL_MS = 1000;
/** A suspended/interrupted context gets this long to resume before a rebuild. */
export const NON_RUNNING_GRACE_MS = 5000;
/** A running context whose clock has not moved this long is treated as dead. */
export const FROZEN_AFTER_MS = 2000;
/** Backoff after each failed rebuild attempt (ms). */
export const RECOVERY_BACKOFF_MS = [150, 500, 1500] as const;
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

/** True once a frozen clock has stayed frozen for the watchdog threshold. */
export function clockFrozen(frozenSince: number, now: number, thresholdMs = FROZEN_AFTER_MS): boolean {
  return frozenSince > 0 && now - frozenSince >= thresholdMs;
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

/** Backoff for a retry attempt, clamped to the last configured delay. */
export function backoffFor(attempt: number): number {
  const i = Math.max(0, Math.min(RECOVERY_BACKOFF_MS.length - 1, Math.floor(attempt)));
  return RECOVERY_BACKOFF_MS[i];
}
