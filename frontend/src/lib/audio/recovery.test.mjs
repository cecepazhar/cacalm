import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECOVERY_BACKOFF_MS,
  backoffFor,
  clockAdvanced,
  clockFrozen,
  contextIsDead,
  isInterruptedState,
  loopPositionAt,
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

test('clockFrozen only fires after the threshold', () => {
  assert.equal(clockFrozen(0, 10_000), false);
  assert.equal(clockFrozen(1_000, 2_999), false);
  assert.equal(clockFrozen(1_000, 3_000), true);
  assert.equal(clockFrozen(1_000, 3_000, 5_000), false);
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

test('backoffFor walks 150/500/1500 and clamps', () => {
  assert.deepEqual([...RECOVERY_BACKOFF_MS], [150, 500, 1500]);
  assert.equal(backoffFor(0), 150);
  assert.equal(backoffFor(1), 500);
  assert.equal(backoffFor(2), 1500);
  assert.equal(backoffFor(9), 1500);
  assert.equal(backoffFor(-3), 150);
});
