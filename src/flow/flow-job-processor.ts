import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import { LINE_LEVEL } from '../logging/logger.models.js';
import type { FlowJob } from '../queue/queue.models.js';
import type { ErrorReporter } from '../reporting/reporting.models.js';
import type { FlowRunDoc, RunStore } from '../storage/storage.models.js';
import { Preview } from '../util/preview.js';
import type { CommandExecutor } from './command-executor.js';
import type { CommandResolver } from './command-resolver.js';
import { FlowErrors } from './flow-errors.js';
import type { Flow } from './flow.js';
import { ATTEMPT_OUTCOME, FINAL_RUN_STATUSES, RUN_STATUS, STEP_STATUS, type AttemptReport, type Command, type StepDefinition, type StepReport } from './flow.models.js';
import type { StepInputBuilder } from './step-input-builder.js';

/**
 * Runs one attempt of a flow job: every step from the first one, each command with its own retries and timeout
 * (CommandExecutor). A command that fails for good fails the attempt:
 *   - retryable error, flow attempts left → run "retrying", throw → pg-boss runs the whole flow again later;
 *   - last flow attempt, or a permanent error (PermanentError, retryable: false) → run "failed", reported once.
 * Every change is written to the run document right away — that is what the monitor shows.
 */
@injectable()
export class FlowJobProcessor {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
    @inject(TYPES.Logger) logger: Logger,
    @inject(TYPES.RunStore) private readonly store: RunStore,
    @inject(TYPES.CommandResolver) private readonly resolver: CommandResolver,
    @inject(TYPES.CommandExecutor) private readonly executor: CommandExecutor,
    @inject(TYPES.StepInputBuilder) private readonly inputs: StepInputBuilder,
    @inject(TYPES.ErrorReporter) private readonly reporter: ErrorReporter,
  ) {
    this.logger = logger.child({ component: 'flow' });
  }

  public async process(flow: Flow, job: FlowJob): Promise<void> {
    const { runId } = job.data;
    const run = await this.store.get(runId);
    if (!run) {
      this.logger.error('flow job without a run document - dropped', { runId, jobId: job.id });
      return;
    }
    if (FINAL_RUN_STATUSES.includes(run.status)) {
      this.logger.warn('run is finished already - job ignored', { runId, status: run.status });
      return;
    }

    const flowAttempt = job.retryCount + 1;
    const maxFlowAttempts = job.retryLimit + 1;
    const log = this.logger.child({ flow: flow.name, runId, flowAttempt });
    const startedAt = new Date().toISOString();
    await this.store.update(runId, (d) => {
      d.status = RUN_STATUS.RUNNING;
      d.maxFlowAttempts = maxFlowAttempts;
      d.startedAt ??= startedAt;
      d.currentStep = null;
      d.flowAttempts.push({ attempt: flowAttempt, jobId: job.id, startedAt });
      d.steps = flow.steps.map((step) => ({ key: step.key, command: step.commandName, status: STEP_STATUS.PENDING, attempts: d.steps.find((s) => s.key === step.key)?.attempts ?? [] }));
    });
    log.info('flow started', { attempt: flowAttempt + '/' + maxFlowAttempts });
    this.reporter.log('flow ' + flow.name + ' attempt ' + flowAttempt + '/' + maxFlowAttempts, { runId });

    let state: Record<string, unknown> = { ...run.input };
    for (const step of flow.steps) {
      const outcome = await this.runStep(flow, step, runId, state, job, flowAttempt, log);
      if (!outcome.ok) {
        const permanent = !job.signal.aborted && !FlowErrors.isRetryable(outcome.error);
        if (permanent || flowAttempt >= maxFlowAttempts) {
          await this.finishFailed(run, job, step.key, outcome.error);
          if (permanent) return; // the job completes: running it again can't help
          throw outcome.error; // pg-boss marks the job failed (no attempts left)
        }
        await this.store.update(runId, (d) => {
          d.status = RUN_STATUS.RETRYING;
          FlowJobProcessor.endAttempt(d, ATTEMPT_OUTCOME.FAILED, outcome.error);
        });
        log.warn('flow attempt failed, pg-boss will run the flow again', { step: step.key, error: outcome.error });
        throw outcome.error;
      }
      state = { ...state, [step.key]: outcome.value };
    }

    const finished = new Date();
    await this.store.update(runId, (d) => {
      d.status = RUN_STATUS.SUCCEEDED;
      d.currentStep = null;
      d.finishedAt = finished.toISOString();
      d.durationMs = finished.getTime() - Date.parse(d.startedAt ?? d.createdAt);
      delete d.error;
      FlowJobProcessor.endAttempt(d, ATTEMPT_OUTCOME.SUCCEEDED);
    });
    log.info('flow succeeded');
  }

  private async runStep(
    flow: Flow,
    step: StepDefinition,
    runId: string,
    state: Readonly<Record<string, unknown>>,
    job: FlowJob,
    flowAttempt: number,
    log: Logger,
  ): Promise<{ ok: true; value: unknown } | { ok: false; error: unknown }> {
    const stepLog = log.child({ step: step.key, command: step.commandName });
    let command: Command;
    let input: unknown;
    try {
      command = this.resolver.resolve(step.command);
      input = this.inputs.build(step.input, state, step.key);
    } catch (error) {
      // a missing value, a throwing field function, an unresolvable command: the same state gives the same error
      stepLog.error('step failed before it ran', { error });
      const report: AttemptReport = { attempt: 1, flowAttempt, startedAt: new Date().toISOString(), durationMs: 0, outcome: ATTEMPT_OUTCOME.FAILED, error: FlowErrors.serialize(error) };
      await this.stepFailed(runId, step, report, error, true);
      return { ok: false, error };
    }

    const maxAttempts = this.executor.policy(step, command).maxAttempts;
    const execution = await this.executor.execute(
      step,
      command,
      input,
      { runId, flow: flow.name, step: step.key, flowAttempt, logger: stepLog, state: Object.freeze({ ...state }) },
      job.signal,
      {
        started: async (attempt) => {
          stepLog.info(attempt === 1 ? 'step started' : 'step attempt started', { attempt, maxAttempts });
          await this.store.update(runId, (d) => {
            const s = FlowJobProcessor.stepOf(d, step);
            s.status = STEP_STATUS.RUNNING;
            s.startedAt ??= new Date().toISOString();
            d.currentStep = step.key;
          });
        },
        failed: async (report, error, final) => {
          stepLog[final ? LINE_LEVEL.ERROR : LINE_LEVEL.WARN](final ? 'step failed' : 'step attempt failed, retrying in ' + report.retryInMs + ' ms', { attempt: report.attempt, maxAttempts, error });
          this.reporter.log('step ' + step.key + ' attempt ' + report.attempt + '/' + maxAttempts + ' failed', { error: report.error?.message }, final ? LINE_LEVEL.ERROR : LINE_LEVEL.WARN);
          await this.stepFailed(runId, step, report, error, final);
        },
      },
    );
    if (!execution.ok) return { ok: false, error: execution.error };

    const finished = new Date();
    await this.store.update(runId, (d) => {
      const s = FlowJobProcessor.stepOf(d, step);
      s.status = STEP_STATUS.SUCCEEDED;
      s.attempts.push(execution.attempts.at(-1)!);
      s.finishedAt = finished.toISOString();
      s.durationMs = finished.getTime() - Date.parse(s.startedAt ?? finished.toISOString());
      s.output = Preview.of(execution.value, this.config.flow.maxStoredChars);
    });
    stepLog.info('step succeeded', { attempts: execution.attempts.length, ms: execution.durationMs });
    return { ok: true, value: execution.value };
  }

  private async stepFailed(runId: string, step: StepDefinition, report: AttemptReport, error: unknown, final: boolean): Promise<void> {
    await this.store.update(runId, (d) => {
      const s = FlowJobProcessor.stepOf(d, step);
      s.attempts.push(report);
      if (final) {
        s.status = STEP_STATUS.FAILED;
        s.error = report.error ?? FlowErrors.serialize(error);
        s.finishedAt = new Date().toISOString();
      }
    });
  }

  /** The run failed for good: record it and report it once. */
  private async finishFailed(run: FlowRunDoc, job: FlowJob, stepKey: string, error: unknown): Promise<void> {
    const eventId = this.reporter.report(error, {
      flow: run.flow,
      step: stepKey,
      command: run.steps.find((s) => s.key === stepKey)?.command ?? '',
      runId: run.runId,
      attempt: job.retryCount + 1,
      maxAttempts: job.retryLimit + 1,
      tags: { ...run.tags },
      extra: { flowAttempt: job.retryCount + 1 },
    });
    const finished = new Date();
    await this.store.update(run.runId, (d) => {
      d.status = RUN_STATUS.FAILED;
      d.finishedAt = finished.toISOString();
      d.durationMs = finished.getTime() - Date.parse(d.startedAt ?? d.createdAt);
      d.error = { ...FlowErrors.serialize(error), step: stepKey };
      if (eventId) d.reportEventId = eventId;
      FlowJobProcessor.endAttempt(d, ATTEMPT_OUTCOME.FAILED, error);
    });
    await this.reporter.flush();
    this.logger.error('flow failed', { flow: run.flow, runId: run.runId, step: stepKey, eventId: eventId || undefined });
  }

  private static endAttempt(d: FlowRunDoc, outcome: typeof ATTEMPT_OUTCOME.SUCCEEDED | typeof ATTEMPT_OUTCOME.FAILED, error?: unknown): void {
    const attempt = d.flowAttempts.at(-1);
    if (!attempt || attempt.finishedAt) return;
    attempt.finishedAt = new Date().toISOString();
    attempt.outcome = outcome;
    if (error !== undefined) attempt.error = FlowErrors.serialize(error);
  }

  private static stepOf(d: FlowRunDoc, step: StepDefinition): StepReport {
    let report = d.steps.find((s) => s.key === step.key);
    if (!report) {
      report = { key: step.key, command: step.commandName, status: STEP_STATUS.PENDING, attempts: [] };
      d.steps.push(report);
    }
    return report;
  }
}
