import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RetryPolicy } from './retry-policy.ts';

describe('RetryPolicy', () => {
  describe('delayAfter', () => {
    it('doubles the delay per attempt (jitter = 0 → half of it)', () => {
      const policy = new RetryPolicy({ retryDelayMs: 100, maxRetryDelayMs: 10_000 }, () => 0);

      assert.deepEqual([1, 2, 3, 4].map((n) => policy.delayAfter(n)), [50, 100, 200, 400]);
    });

    it('caps the delay at maxRetryDelayMs (jitter = 1 → all of it)', () => {
      const policy = new RetryPolicy({ retryDelayMs: 100, maxRetryDelayMs: 300 }, () => 1);

      assert.deepEqual([1, 2, 3, 10].map((n) => policy.delayAfter(n)), [100, 200, 300, 300]);
    });
  });
});
