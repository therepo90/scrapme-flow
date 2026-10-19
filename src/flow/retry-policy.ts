import type { ResolvedStepPolicy } from './flow.models.js';

/** Exponential backoff with "equal jitter": half fixed, half random — retries of many runs do not line up. */
export class RetryPolicy {
  public constructor(
    private readonly policy: Pick<ResolvedStepPolicy, 'retryDelayMs' | 'maxRetryDelayMs'>,
    private readonly random: () => number = Math.random,
  ) {}

  /** Delay before attempt `failedAttempt + 1` (failedAttempt is 1-based). */
  public delayAfter(failedAttempt: number): number {
    const base = Math.min(this.policy.maxRetryDelayMs, this.policy.retryDelayMs * 2 ** (failedAttempt - 1));
    return Math.round(base / 2 + (base / 2) * this.random());
  }
}
