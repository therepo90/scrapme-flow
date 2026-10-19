import type { FlowJobData, FlowJobHandler, FlowJobOptions, FlowQueue } from '../queue/queue.models.js';

/**
 * A stand-in for pg-boss in tests (no Postgres): keeps jobs in memory and, on drain(), hands them to the queue's
 * worker the way pg-boss would — a thrown error → the same job again with retryCount + 1 (no delay), until
 * retryLimit; then it is failed. Only for tests: the real retry/expiry behaviour is pg-boss's.
 */
export class InMemoryFlowQueue implements FlowQueue {
  public readonly scheduled: { queue: string; data: FlowJobData; options: FlowJobOptions }[] = [];
  public readonly failed: FlowJobData[] = [];
  public readonly attempts: { runId: string; retryCount: number; error?: unknown }[] = [];
  public readonly handlers = new Map<string, FlowJobHandler>();
  private readonly waiting: { queue: string; data: FlowJobData; options: FlowJobOptions; retryCount: number }[] = [];
  public started = false;

  public async start(): Promise<void> {
    this.started = true;
  }

  public async work(queue: string, _concurrency: number, handler: FlowJobHandler): Promise<void> {
    if (!this.started) throw new Error('scrapme is not started - call await scrapme.start() first');
    this.handlers.set(queue, handler);
  }

  public async schedule(queue: string, data: FlowJobData, options: FlowJobOptions): Promise<string> {
    if (!this.started) throw new Error('scrapme is not started - call await scrapme.start() first');
    if (this.scheduled.some((j) => j.options.id === options.id)) throw new Error('run ' + options.id + ' is already queued');
    this.scheduled.push({ queue, data, options });
    this.waiting.push({ queue, data, options, retryCount: 0 });
    return options.id;
  }

  /** Run every waiting job (and its retries) to the end, one after another. */
  public async drain(): Promise<void> {
    for (let job = this.waiting.shift(); job; job = this.waiting.shift()) {
      const handler = this.handlers.get(job.queue);
      if (!handler) throw new Error('no worker on queue ' + job.queue);
      try {
        await handler({ id: job.options.id, data: job.data, retryCount: job.retryCount, retryLimit: job.options.retryLimit, signal: new AbortController().signal });
        this.attempts.push({ runId: job.data.runId, retryCount: job.retryCount });
      } catch (error) {
        this.attempts.push({ runId: job.data.runId, retryCount: job.retryCount, error });
        if (job.retryCount < job.options.retryLimit) this.waiting.push({ ...job, retryCount: job.retryCount + 1 });
        else this.failed.push(job.data);
      }
    }
  }

  public async stop(): Promise<void> {
    this.started = false;
  }
}
