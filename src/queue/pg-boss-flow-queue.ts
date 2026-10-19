import { inject, injectable } from 'inversify';
import PgBoss from 'pg-boss';
import type { PostgresConfig, QueueConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import type { FlowJobData, FlowJobHandler, FlowJobOptions, FlowQueue } from './queue.models.js';

/**
 * Flow jobs on pg-boss. pg-boss retries a failed attempt after retryDelay (with backoff) and expires an attempt
 * after expireInSeconds; scrapme aborts the job's signal at the same moment, so the running command stops.
 */
@injectable()
export class PgBossFlowQueue implements FlowQueue {
  private static readonly MS = 1_000;
  private boss: PgBoss | null = null;
  private readonly workers: string[] = [];
  private readonly running = new Set<AbortController>();
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.PostgresConfig) private readonly postgres: PostgresConfig,
    @inject(TYPES.QueueConfig) private readonly queue: QueueConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'pg-boss' });
  }

  public async start(): Promise<void> {
    if (this.boss) return;
    const boss = new PgBoss({ connectionString: this.postgres.connectionString, schema: this.postgres.schema, deleteAfterDays: this.queue.retentionDays });
    boss.on('error', (error) => this.logger.error('pg-boss error', { error }));
    await boss.start();
    this.boss = boss;
    this.logger.debug('connected', { schema: this.postgres.schema });
  }

  public async work(queue: string, concurrency: number, handler: FlowJobHandler): Promise<void> {
    const boss = this.requireBoss();
    if (!(await boss.getQueue(queue))) await boss.createQueue(queue);
    for (let i = 0; i < concurrency; i++) {
      const id = await boss.work<FlowJobData>(queue, { batchSize: 1, pollingIntervalSeconds: this.queue.pollingIntervalSeconds, includeMetadata: true }, async ([job]) => {
        if (!job) return;
        // pg-boss expires the attempt after expireInSeconds; stop the commands at the same moment
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(new Error('flow attempt expired after ' + job.expireInSeconds + ' s')), job.expireInSeconds * PgBossFlowQueue.MS);
        this.running.add(controller);
        try {
          await handler({ id: job.id, data: job.data, retryCount: job.retryCount, retryLimit: job.retryLimit, signal: controller.signal });
        } finally {
          clearTimeout(timer);
          this.running.delete(controller);
        }
      });
      this.workers.push(id);
    }
  }

  public async schedule(queue: string, data: FlowJobData, o: FlowJobOptions): Promise<string> {
    const id = await this.requireBoss().send(queue, data, {
      id: o.id,
      retryLimit: o.retryLimit,
      retryDelay: o.retryDelaySeconds,
      retryBackoff: o.retryBackoff,
      expireInSeconds: o.expireInSeconds,
      ...(o.startAfter ? { startAfter: o.startAfter } : {}),
      ...(o.priority !== undefined ? { priority: o.priority } : {}),
    });
    if (!id) throw new Error('run ' + o.id + ' is already queued');
    return id;
  }

  public async stop(): Promise<void> {
    const boss = this.boss;
    if (!boss) return;
    this.boss = null;
    await Promise.all(this.workers.map((id) => boss.offWork({ id }).catch(() => undefined)));
    this.workers.length = 0;
    for (const controller of this.running) controller.abort(new Error('scrapme is stopping'));
    await boss.stop({ graceful: true, timeout: this.queue.shutdownTimeoutMs });
  }

  private requireBoss(): PgBoss {
    if (!this.boss) throw new Error('scrapme is not started - call await scrapme.start() first');
    return this.boss;
  }
}
