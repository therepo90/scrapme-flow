import { inject, injectable } from 'inversify';
import { v7 as uuidv7, validate as isUuid } from 'uuid';
import type { QueueConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import type { FlowQueue } from '../queue/queue.models.js';
import { RunDocIds } from '../storage/run-doc-ids.js';
import { DOC_TYPE, type FlowRunDoc, type RunStore } from '../storage/storage.models.js';
import type { FlowParams } from './flow-params.js';
import { FlowErrors } from './flow-errors.js';
import { RUN_STATUS, STEP_STATUS, type ScheduleOptions } from './flow.models.js';
import type { Flow } from './flow.js';

/**
 * scrapme.flow(): checks the input, writes the run document (status queued, every step pending) and puts one job
 * on the flow's queue. Returns at once — a worker runs the flow later. Run ids are UUIDv7: they sort by creation
 * time, and so do the run documents.
 */
@injectable()
export class FlowScheduler {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.FlowParams) private readonly params: FlowParams,
    @inject(TYPES.RunStore) private readonly store: RunStore,
    @inject(TYPES.FlowQueue) private readonly queue: FlowQueue,
    @inject(TYPES.QueueConfig) private readonly defaults: QueueConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'scheduler' });
  }

  /** The pg-boss queue of a flow. */
  public queueName(flow: Flow): string {
    return this.defaults.prefix + flow.name;
  }

  /** Throws FlowInputError (input vs params), TypeError (bad or taken runId). */
  public async schedule(flow: Flow, input: Readonly<Record<string, unknown>>, options: ScheduleOptions = {}): Promise<string> {
    const state = this.params.apply(flow, input);
    if (options.runId !== undefined && !isUuid(options.runId)) throw new TypeError(`runId must be a UUID (pg-boss job ids are), got "${options.runId}"`);
    const runId = options.runId ?? uuidv7();
    const q = { retries: flow.queue.retries ?? this.defaults.retries, retryDelaySeconds: flow.queue.retryDelaySeconds ?? this.defaults.retryDelaySeconds, retryBackoff: flow.queue.retryBackoff ?? this.defaults.retryBackoff, timeoutSeconds: flow.queue.timeoutSeconds ?? this.defaults.timeoutSeconds };
    const now = new Date().toISOString();
    const doc: FlowRunDoc = {
      _id: RunDocIds.run(runId),
      type: DOC_TYPE.FLOW_RUN,
      runId,
      flow: flow.name,
      status: RUN_STATUS.QUEUED,
      tags: { ...flow.tags },
      input: state,
      steps: flow.steps.map((s) => ({ key: s.key, command: s.commandName, status: STEP_STATUS.PENDING, attempts: [] })),
      currentStep: null,
      flowAttempts: [],
      maxFlowAttempts: q.retries + 1,
      createdAt: now,
      updatedAt: now,
    };
    if (await this.store.get(runId)) throw new TypeError(`run ${runId} exists already`);
    await this.store.create(doc);
    try {
      await this.queue.schedule(
        this.queueName(flow),
        { runId },
        {
          id: runId,
          retryLimit: q.retries,
          retryDelaySeconds: q.retryDelaySeconds,
          retryBackoff: q.retryBackoff,
          expireInSeconds: q.timeoutSeconds,
          ...(options.startAfter ? { startAfter: options.startAfter } : {}),
          ...(options.priority !== undefined ? { priority: options.priority } : {}),
        },
      );
    } catch (error) {
      await this.store.update(runId, (d) => {
        d.status = RUN_STATUS.FAILED;
        d.error = { ...FlowErrors.serialize(error), step: '' };
      });
      throw error;
    }
    this.logger.info('flow scheduled', { flow: flow.name, runId, attempts: q.retries + 1, timeoutSeconds: q.timeoutSeconds });
    return runId;
  }
}
