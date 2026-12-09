import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FRESH_CONTEXT_GRACE_MS,
  FROZEN_REBUILD_MS,
  MAX_REBUILDS_PER_WINDOW,
  NON_RUNNING_GRACE_MS,
  REBUILD_WINDOW_MS,
  STALL_TOLERANCE_MS,
  clockAdvanced,
  contextIsDead,
  isInterruptedState,
  loopPositionAt,
  nextRebuildAt,
  recentRebuilds,
  stallAction,
  wrapOffset,
} from './recovery.ts';

test('only a closed context needs rebuilding', () => {
  assert.equal(contextIsDead('closed'), true);
  assert.equal(contextIsDead('running'), false);
  assert.equal(contextIsDead('suspended'), false);
});

test('suspended and Safari interrupted contexts are resumable', () => {
  assert.equal(isInterruptedState('suspended'), true);
  assert.equal(isInterruptedState('interrupted'), true);
  assert.equal(isInterruptedState('running'), false);
  assert.equal(isInterruptedState('closed'), false);
});

test('clockAdvanced tolerates float noise but detects a frozen clock', () => {
  assert.equal(clockAdvanced(10, 10.25), true);
  assert.equal(clockAdvanced(10, 10.0004), false);
  assert.equal(clockAdvanced(10, 10), false);
  assert.equal(clockAdvanced(10, 9.9), false);
});

test('loopPositionAt wraps in both directions', () => {
  assert.equal(loopPositionAt(11, 8, 3), 0);
  assert.equal(loopPositionAt(10.5, 8, 3), 2.5);
  assert.equal(loopPositionAt(7, 8, 3), 2);
  assert.equal(loopPositionAt(8, 8, 3), 0);
  assert.equal(loopPositionAt(9, 8, 0), 0);
});

test('wrapOffset normalizes and guards invalid durations', () => {
  assert.equal(wrapOffset(1.5, 3), 1.5);
  assert.equal(wrapOffset(4.5, 3), 1.5);
  assert.equal(wrapOffset(-1, 3), 2);
  assert.equal(wrapOffset(undefined, 3), 0);
  assert.equal(wrapOffset(2, 0), 0);
  assert.equal(wrapOffset(2, Number.NaN), 0);
  assert.equal(wrapOffset(Number.NaN, 3), 0);
});

const OLD = FRESH_CONTEXT_GRACE_MS + 1;

test('short stalls on a running context are ignored (Bluetooth jitter)', () => {
  assert.equal(stallAction({ state: 'running', stalledMs: 0, ageMs: OLD }), 'wait');
  assert.equal(stallAction({ state: 'running', stalledMs: STALL_TOLERANCE_MS - 1, ageMs: OLD }), 'wait');
  assert.equal(stallAction({ state: 'running', stalledMs: STALL_TOLERANCE_MS, ageMs: OLD }), 'resume');
});

test('a running context is rebuilt only after a long freeze', () => {
  assert.equal(stallAction({ state: 'running', stalledMs: FROZEN_REBUILD_MS - 1, ageMs: 60_000 }), 'resume');
  assert.equal(stallAction({ state: 'running', stalledMs: FROZEN_REBUILD_MS, ageMs: 60_000 }), 'rebuild');
});

test('a suspended context is resumed first, rebuilt after its grace period', () => {
  assert.equal(stallAction({ state: 'suspended', stalledMs: 0, ageMs: OLD }), 'resume');
  assert.equal(stallAction({ state: 'suspended', stalledMs: NON_RUNNING_GRACE_MS - 1, ageMs: OLD }), 'resume');
  assert.equal(stallAction({ state: 'suspended', stalledMs: NON_RUNNING_GRACE_MS, ageMs: OLD }), 'rebuild');
  assert.equal(stallAction({ state: 'interrupted', stalledMs: NON_RUNNING_GRACE_MS, ageMs: OLD }), 'rebuild');
});

test('a fresh context is never rebuilt for stalling (sink still opening)', () => {
  const young = FRESH_CONTEXT_GRACE_MS - 1;
  assert.equal(stallAction({ state: 'running', stalledMs: FROZEN_REBUILD_MS * 2, ageMs: young }), 'resume');
  assert.equal(stallAction({ state: 'suspended', stalledMs: NON_RUNNING_GRACE_MS * 2, ageMs: young }), 'resume');
});

test('a closed context is always rebuilt', () => {
  assert.equal(stallAction({ state: 'closed', stalledMs: 0, ageMs: 0 }), 'rebuild');
});

test('recentRebuilds drops entries outside the window', () => {
  const now = 100_000;
  assert.deepEqual(recentRebuilds([now - REBUILD_WINDOW_MS, now - 1000, now], now), [now - 1000, now]);
});

test('nextRebuildAt allows the first rebuild immediately, then backs off', () => {
  const now = 100_000;
  assert.equal(nextRebuildAt([], now), now);
  assert.equal(nextRebuildAt([now - 500], now), now - 500 + 2000);
  assert.equal(nextRebuildAt([now - 10_000], now), now);
  assert.equal(nextRebuildAt([now - 6000, now - 1000], now), now - 1000 + 5000);
});

test('nextRebuildAt opens the breaker once the budget is spent', () => {
  const now = 100_000;
  const spent = Array.from({ length: MAX_REBUILDS_PER_WINDOW }, (_, i) => now - 1000 * (i + 1));
  assert.equal(nextRebuildAt(spent, now), null);
  // Old rebuilds expire and the budget comes back.
  assert.equal(nextRebuildAt(spent, now + REBUILD_WINDOW_MS), now + REBUILD_WINDOW_MS);
});
