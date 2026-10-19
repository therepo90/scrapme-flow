import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { Timing } from '../util/timing.js';
import { CommandTimeoutError, FlowCancelledError, FlowErrors } from './flow-errors.js';
import {
  ATTEMPT_OUTCOME,
  type AttemptFailedListener,
  type AttemptReport,
  type AttemptStartedListener,
  type Command,
  type CommandContext,
  type ResolvedStepPolicy,
  type StepDefinition,
  type StepExecution,
} from './flow.models.js';
import { RetryPolicy } from './retry-policy.js';

/**
 * Runs one step inside a flow attempt: attempts with a timeout each, retried with backoff while the error is
 * retryable. Never throws. (The whole flow is retried by pg-boss; this is the per-command retry inside it.)
 */
@injectable()
export class CommandExecutor {
  public constructor(@inject(TYPES.Config) private readonly config: ScrapmeConfig) {}

  /** step settings > command.options > defaults (Scrapme.create({ defaults })). */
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
    listeners: { started?: AttemptStartedListener; failed: AttemptFailedListener },
  ): Promise<StepExecution> {
    const policy = this.policy(step, command);
    const retry = new RetryPolicy(policy);
    const attempts: AttemptReport[] = [];
    const started = Date.now();

    for (let attempt = 1; ; attempt++) {
      const startedAt = new Date();
      await listeners.started?.(attempt);
      try {
        if (runSignal?.aborted) throw new FlowCancelledError(runSignal.reason);
        const value = await Timing.withTimeout(
          (signal) => command.execute(input, { ...base, attempt, maxAttempts: policy.maxAttempts, signal, logger: base.logger.child({ attempt }) }),
          policy.timeoutMs,
          () => new CommandTimeoutError(step.key, policy.timeoutMs),
          runSignal,
        );
        attempts.push(this.report(attempt, base.flowAttempt, startedAt, ATTEMPT_OUTCOME.SUCCEEDED));
        return { ok: true, value, attempts, durationMs: Date.now() - started };
      } catch (caught) {
        const error = runSignal?.aborted && !(caught instanceof FlowCancelledError) ? new FlowCancelledError(runSignal.reason) : caught;
        const final = !this.shouldRetry(command, error) || attempt >= policy.maxAttempts;
        const report: AttemptReport = {
          ...this.report(attempt, base.flowAttempt, startedAt, error instanceof CommandTimeoutError ? ATTEMPT_OUTCOME.TIMEOUT : ATTEMPT_OUTCOME.FAILED),
          error: FlowErrors.serialize(error),
          ...(final ? {} : { retryInMs: retry.delayAfter(attempt) }),
        };
        attempts.push(report);
        await listeners.failed(report, error, final);
        if (final) return { ok: false, error, attempts, durationMs: Date.now() - started };
        try {
          await Timing.sleep(report.retryInMs ?? 0, runSignal);
        } catch (reason) {
          return { ok: false, error: new FlowCancelledError(reason), attempts, durationMs: Date.now() - started };
        }
      }
    }
  }

  private report(attempt: number, flowAttempt: number, startedAt: Date, outcome: AttemptReport['outcome']): AttemptReport {
    return { attempt, flowAttempt, startedAt: startedAt.toISOString(), durationMs: Date.now() - startedAt.getTime(), outcome };
  }

  private shouldRetry(command: Command, error: unknown): boolean {
    if (error instanceof FlowCancelledError) return false;
    return command.isRetryable ? command.isRetryable(error) : FlowErrors.isRetryable(error);
  }
}
