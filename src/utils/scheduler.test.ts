import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNextRunAt, isSchedulerRunDue } from './scheduler';

test('isSchedulerRunDue respects enabled, running, and daily elapsed interval', () => {
  const now = Date.parse('2026-12-20T12:00:00.000Z');
  assert.equal(
    isSchedulerRunDue({ enabled: false, running: false, intervalHours: 24, lastRunAt: null, nowMs: now }),
    false
  );
  assert.equal(
    isSchedulerRunDue({ enabled: true, running: true, intervalHours: 24, lastRunAt: null, nowMs: now }),
    false
  );
  assert.equal(
    isSchedulerRunDue({ enabled: true, running: false, intervalHours: 24, lastRunAt: null, nowMs: now }),
    true
  );
  assert.equal(
    isSchedulerRunDue({
      enabled: true,
      running: false,
      intervalHours: 24,
      lastRunAt: '2026-12-20T01:00:00.000Z',
      nowMs: now,
    }),
    false
  );
  assert.equal(
    isSchedulerRunDue({
      enabled: true,
      running: false,
      intervalHours: 24,
      lastRunAt: '2026-12-19T11:59:59.000Z',
      nowMs: now,
    }),
    true
  );
});

test('computeNextRunAt returns null when disabled and ISO timestamp when enabled', () => {
  assert.equal(computeNextRunAt(false, 24, null), null);
  assert.equal(
    computeNextRunAt(true, 24, '2026-12-19T12:00:00.000Z'),
    '2026-12-20T12:00:00.000Z'
  );
});
