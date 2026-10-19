import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { sleep, withTimeout } from '../util/abort.js';
import { CommandTimeoutError, FlowCancelledError, isRetryable, serializeError } from './flow-errors.js';
import {
  ATTEMPT_OUTCOME,
  type AttemptFailedListener,
  type AttemptReport,
  type Command,
  type CommandContext,
  type ResolvedStepPolicy,
  type StepDefinition,
  type StepExecution,
} from './flow.models.js';
import { RetryPolicy } from './retry-policy.js';

/** Runs one step: attempts with a timeout each, retries with backoff while the error is retryable. Never throws. */
@injectable()
export class CommandExecutor {
  public constructor(@inject(TYPES.Config) private readonly config: ScrapmeConfig) {}

  /** step attributes (XML) > command.options > FLOW_* defaults. */
  public policy(step: StepDefinition, command: Command): ResolvedStepPolicy {
    const d = this.config.flow;
    const c = command.options ?? {};
    const s = step.options;
    return {
      maxAttempts: 1 + (s.retries ?? c.retries ?? d.retries),
      timeoutMs: s.timeoutMs ?? c.timeoutMs ?? d.timeoutMs,
      retryDelayMs: s.retryDelayMs ?? c.retryDelayMs ?? d.retryDelayMs,
      maxRetryDelayMs: s.maxRetryDelayMs ?? c.maxRetryDelayMs ?? d.maxRetryDelayMs,
    };
  }

  public async execute(
    step: StepDefinition,
    command: Command,
    input: unknown,
    base: Omit<CommandContext, 'attempt' | 'maxAttempts' | 'signal'>,
    runSignal: AbortSignal | undefined,
    onAttemptFailed: AttemptFailedListener,
  ): Promise<StepExecution> {
    const policy = this.policy(step, command);
    const retry = new RetryPolicy(policy);
    const attempts: AttemptReport[] = [];
    const started = Date.now();

    for (let attempt = 1; ; attempt++) {
      const startedAt = new Date();
      try {
        if (runSignal?.aborted) throw new FlowCancelledError(runSignal.reason);
        const value = await withTimeout(
          (signal) =>
            command.execute(input, {
              ...base,
              attempt,
              maxAttempts: policy.maxAttempts,
              signal,
              logger: base.logger.child({ attempt }),
            }),
          policy.timeoutMs,
          () => new CommandTimeoutError(step.key, policy.timeoutMs),
          runSignal,
        );
        attempts.push({ attempt, startedAt: startedAt.toISOString(), durationMs: Date.now() - startedAt.getTime(), outcome: ATTEMPT_OUTCOME.SUCCEEDED });
        return { ok: true, value, attempts, durationMs: Date.now() - started };
      } catch (caught) {
        const error = runSignal?.aborted && !(caught instanceof FlowCancelledError) ? new FlowCancelledError(runSignal.reason) : caught;
        const retryable = this.shouldRetry(command, error);
        const final = !retryable || attempt >= policy.maxAttempts;
        const report: AttemptReport = {
          attempt,
          startedAt: startedAt.toISOString(),
          durationMs: Date.now() - startedAt.getTime(),
          outcome: error instanceof CommandTimeoutError ? ATTEMPT_OUTCOME.TIMEOUT : ATTEMPT_OUTCOME.FAILED,
          error: serializeError(error),
          ...(final ? {} : { retryInMs: retry.delayAfter(attempt) }),
        };
        attempts.push(report);
        await onAttemptFailed(report, error, final);
        if (final) return { ok: false, error, attempts, durationMs: Date.now() - started };
        try {
          await sleep(report.retryInMs ?? 0, runSignal);
        } catch (reason) {
          return { ok: false, error: new FlowCancelledError(reason), attempts, durationMs: Date.now() - started };
        }
      }
    }
  }

  private shouldRetry(command: Command, error: unknown): boolean {
    if (error instanceof FlowCancelledError) return false;
    return command.isRetryable ? command.isRetryable(error) : isRetryable(error);
  }
}
