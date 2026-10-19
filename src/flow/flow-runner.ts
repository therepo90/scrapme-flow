import { randomUUID } from 'node:crypto';
import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import { LINE_LEVEL } from '../logging/logger.models.js';
import type { ErrorReporter } from '../reporting/reporting.models.js';
import { RunDocIds } from '../storage/run-doc-ids.js';
import { DOC_TYPE, type FlowErrorDoc, type FlowRunDoc, type FlowRunStore } from '../storage/storage.models.js';
import { preview } from '../util/preview.js';
import type { CommandExecutor } from './command-executor.js';
import type { CommandRegistry } from './command-registry.js';
import type { CommandResolver } from './command-resolver.js';
import { FlowCancelledError, FlowFailedError, serializeError } from './flow-errors.js';
import type { FlowParams } from './flow-params.js';
import {
  ATTEMPT_OUTCOME,
  RUN_STATUS,
  STEP_STATUS,
  type AttemptReport,
  type Command,
  type FlowDefinition,
  type FlowRunResult,
  type RunOptions,
  type StepDefinition,
  type StepReport,
} from './flow.models.js';
import type { StepInputBuilder } from './step-input-builder.js';

/**
 * Executes a flow: steps in order, each through CommandExecutor (timeout + retries), its input built by
 * StepInputBuilder from the state. Every failed attempt is stored (FlowRunStore) and logged into the error
 * report's breadcrumbs; a step that finally fails is reported once (ErrorReporter → LightyErrors) and ends the run.
 * The run itself is stored when it starts and ends.
 *
 * Before anything runs: unknown commands → FlowDefinitionError, input not matching the `<param>`s →
 * FlowInputError (both thrown, nothing stored). After that `run` never throws for a failing step — check
 * `result.status`, or use `runOrThrow`.
 */
@injectable()
export class FlowRunner {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
    @inject(TYPES.Logger) logger: Logger,
    @inject(TYPES.CommandRegistry) private readonly registry: CommandRegistry,
    @inject(TYPES.CommandResolver) private readonly resolver: CommandResolver,
    @inject(TYPES.CommandExecutor) private readonly executor: CommandExecutor,
    @inject(TYPES.StepInputBuilder) private readonly inputs: StepInputBuilder,
    @inject(TYPES.FlowParams) private readonly params: FlowParams,
    @inject(TYPES.FlowRunStore) private readonly store: FlowRunStore,
    @inject(TYPES.ErrorReporter) private readonly reporter: ErrorReporter,
  ) {
    this.logger = logger.child({ component: 'flow' });
  }

  public async run<S extends object = Record<string, unknown>>(
    flow: FlowDefinition,
    input: Readonly<Record<string, unknown>>,
    options: RunOptions = {},
  ): Promise<FlowRunResult<S>> {
    this.registry.check(flow);
    let state = this.params.apply(flow, input);
    const runId = options.runId ?? randomUUID();
    const log = this.logger.child({ flow: flow.name, runId });
    const started = new Date();
    const doc: FlowRunDoc = {
      _id: RunDocIds.run(runId),
      type: DOC_TYPE.FLOW_RUN,
      runId,
      flow: flow.name,
      status: RUN_STATUS.RUNNING,
      tags: { ...flow.tags },
      input: this.short(state),
      steps: flow.steps.map((s) => ({ key: s.key, command: s.command, status: STEP_STATUS.SKIPPED, attempts: [], durationMs: 0 })),
      startedAt: started.toISOString(),
    };
    await this.store.runStarted(doc);
    const keys = flow.steps.map((s) => s.key);
    log.info('flow started', { steps: keys });
    this.reporter.log(`flow ${flow.name} started`, { runId, steps: keys });

    let failure: { step: StepDefinition; error: unknown; attempts: AttemptReport[]; input: unknown } | null = null;

    for (const [index, step] of flow.steps.entries()) {
      const stepLog = log.child({ step: step.key, command: step.command });
      let command: Command;
      let stepInput: unknown;
      try {
        if (options.signal?.aborted) throw new FlowCancelledError(options.signal.reason);
        command = this.resolver.resolve(step.command);
        stepInput = this.inputs.build(step.input, state, step.key);
      } catch (error) {
        // a missing value or an unresolvable command: the same state gives the same error, nothing to retry
        const report = this.setupFailure(error);
        doc.steps[index] = { ...doc.steps[index]!, status: STEP_STATUS.FAILED, attempts: [report], error: report.error! };
        stepLog.error('step failed before it started', { error });
        await this.attemptFailed(doc, step, 1, 1, error, report, true, undefined);
        failure = { step, error, attempts: [report], input: undefined };
        break;
      }

      stepLog.info('step started');
      this.reporter.log(`step ${step.key} (${step.command}) started`, { runId });
      const maxAttempts = this.executor.policy(step, command).maxAttempts;
      const execution = await this.executor.execute(
        step,
        command,
        stepInput,
        { runId, flow: flow.name, step: step.key, logger: stepLog, state: Object.freeze({ ...state }) },
        options.signal,
        async (report, error, final) => {
          const message = final ? 'step failed' : `attempt failed, retrying in ${report.retryInMs} ms`;
          stepLog[final ? LINE_LEVEL.ERROR : LINE_LEVEL.WARN](message, { attempt: report.attempt, maxAttempts, error });
          await this.attemptFailed(doc, step, report.attempt, maxAttempts, error, report, final, stepInput);
        },
      );

      const stepReport: StepReport = {
        key: step.key,
        command: step.command,
        status: execution.ok ? STEP_STATUS.SUCCEEDED : STEP_STATUS.FAILED,
        attempts: execution.attempts,
        durationMs: execution.durationMs,
      };
      if (execution.ok) {
        state = { ...state, [step.key]: execution.value };
        stepReport.output = this.short(execution.value);
        doc.steps[index] = stepReport;
        stepLog.info('step succeeded', { attempts: execution.attempts.length, ms: execution.durationMs });
        this.reporter.log(`step ${step.key} succeeded`, { runId, attempts: execution.attempts.length, ms: execution.durationMs });
        continue;
      }
      stepReport.error = serializeError(execution.error);
      doc.steps[index] = stepReport;
      failure = { step, error: execution.error, attempts: execution.attempts, input: stepInput };
      break;
    }

    const finished = new Date();
    const result: FlowRunResult<S> = {
      runId,
      flow: flow.name,
      status: failure ? RUN_STATUS.FAILED : RUN_STATUS.SUCCEEDED,
      state: state as S,
      steps: doc.steps,
      startedAt: doc.startedAt,
      finishedAt: finished.toISOString(),
      durationMs: finished.getTime() - started.getTime(),
    };

    if (failure) {
      await this.reportFailure(flow, runId, failure, result, doc, log);
    } else {
      log.info('flow succeeded', { ms: result.durationMs });
    }

    doc.status = result.status;
    doc.finishedAt = result.finishedAt;
    doc.durationMs = result.durationMs;
    await this.store.runFinished(doc);
    return result;
  }

  /** Like run, but throws FlowFailedError (cause = the step's error) and returns the final state. */
  public async runOrThrow<S extends object = Record<string, unknown>>(
    flow: FlowDefinition,
    input: Readonly<Record<string, unknown>>,
    options: RunOptions = {},
  ): Promise<S> {
    const result = await this.run<S>(flow, input, options);
    if (result.status === RUN_STATUS.FAILED) {
      const failed = result.steps.find((s) => s.status === STEP_STATUS.FAILED);
      throw new FlowFailedError(flow.name, failed?.key ?? '?', result.runId, result.cause);
    }
    return result.state;
  }

  private async reportFailure(
    flow: FlowDefinition,
    runId: string,
    failure: { step: StepDefinition; error: unknown; attempts: AttemptReport[]; input: unknown },
    result: FlowRunResult<object>,
    doc: FlowRunDoc,
    log: Logger,
  ): Promise<void> {
    const error = serializeError(failure.error);
    result.error = error;
    result.cause = failure.error;
    const last = failure.attempts.at(-1);
    const eventId = this.reporter.report(failure.error, {
      flow: flow.name,
      step: failure.step.key,
      command: failure.step.command,
      runId,
      attempt: last?.attempt ?? 1,
      maxAttempts: failure.attempts.length,
      input: this.short(failure.input),
      tags: { ...flow.tags },
      extra: { attempts: failure.attempts.map((a) => ({ attempt: a.attempt, outcome: a.outcome, ms: a.durationMs, error: a.error?.message })) },
    });
    if (eventId) result.reportEventId = eventId;
    doc.error = { ...error, step: failure.step.key };
    if (eventId) doc.reportEventId = eventId;
    log.error('flow failed', { step: failure.step.key, ms: result.durationMs, eventId: eventId || undefined });
    await this.reporter.flush();
  }

  private async attemptFailed(
    run: FlowRunDoc,
    step: StepDefinition,
    attempt: number,
    maxAttempts: number,
    error: unknown,
    report: AttemptReport,
    final: boolean,
    input: unknown,
  ): Promise<void> {
    const level = final ? LINE_LEVEL.ERROR : LINE_LEVEL.WARN;
    this.reporter.log(`step ${step.key} attempt ${attempt}/${maxAttempts} failed${final ? '' : ', retrying'}`, { error: report.error?.message }, level);
    const doc: FlowErrorDoc = {
      _id: RunDocIds.error(run.runId, step.key, attempt),
      type: DOC_TYPE.FLOW_ERROR,
      runId: run.runId,
      flow: run.flow,
      step: step.key,
      command: step.command,
      attempt,
      maxAttempts,
      final,
      error: report.error ?? serializeError(error),
      input: this.short(input),
      at: new Date().toISOString(),
    };
    await this.store.attemptFailed(doc);
  }

  private setupFailure(error: unknown): AttemptReport {
    return { attempt: 1, startedAt: new Date().toISOString(), durationMs: 0, outcome: ATTEMPT_OUTCOME.FAILED, error: serializeError(error) };
  }

  private short(value: unknown): unknown {
    return preview(value, this.config.flow.maxStoredChars);
  }
}
