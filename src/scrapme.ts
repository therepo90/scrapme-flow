import 'reflect-metadata';
import type { Container } from 'inversify';
import { ConfigBuilder } from './config/config-builder.js';
import type { ScrapmeConfig } from './config/config.models.js';
import { ContainerBuilder } from './di/container.js';
import { TYPES } from './di/types.js';
import { FlowDefinitionError } from './flow/flow-errors.js';
import type { FlowJobProcessor } from './flow/flow-job-processor.js';
import type { FlowScheduler } from './flow/flow-scheduler.js';
import type { Flow } from './flow/flow.js';
import { FINAL_RUN_STATUSES, type ScheduleOptions, type WaitOptions } from './flow/flow.models.js';
import type { MonitorServer } from './monitor/monitor-server.js';
import type { FlowQueue } from './queue/queue.models.js';
import type { ErrorReporter } from './reporting/reporting.models.js';
import type { FlowRunDoc, RunStore } from './storage/storage.models.js';
import type { ScrapmeOptions, StartOptions } from './scrapme.models.js';
import { Timing } from './util/timing.js';

/** waitFor gave up (the run goes on). */
export class RunWaitTimeoutError extends Error {
  public constructor(
    public readonly runId: string,
    public readonly lastStatus: string | null,
  ) {
    super(`run ${runId} not finished in time (last status: ${lastStatus ?? 'unknown'})`);
    this.name = 'RunWaitTimeoutError';
  }
}

/**
 * Runs flows on pg-boss queues: every run is a job, retried by pg-boss; its progress is in CouchDB and on the monitor.
 *
 *   const scrapme = Scrapme.create({
 *     container: appContainer,
 *     postgres: { connectionString: 'postgres://…' }, couch: { url, user, password },
 *     scrapAnything: { url, apiSecret }, monitor: { port: 3100 },
 *   });
 *   await scrapme.start();                                           // connects pg-boss (and starts the monitor)
 *   const runId = await scrapme.flow(titlesFlow, { url: 'https://…' }); // queues a run, starts this flow's worker
 *   const run = await scrapme.waitFor(runId);                        // optional: wait for the end
 *   await scrapme.stop();
 */
export class Scrapme {
  private static readonly DEFAULT_WAIT_MS = 600_000;
  private static readonly DEFAULT_POLL_MS = 1_000;
  private started = false;
  private worker = true;
  /** Flows this process runs, by name (their workers are started on first use). */
  private readonly workers = new Map<string, { flow: Flow; ready: Promise<void> }>();

  private constructor(
    /** scrapme's own container (child of your app's container). */
    public readonly container: Container,
    public readonly config: ScrapmeConfig,
  ) {}

  /** Checks the options (ConfigError); connects nothing yet. */
  public static create(options: ScrapmeOptions): Scrapme {
    const { container, ...services } = options;
    const config = ConfigBuilder.build(services);
    return new Scrapme(ContainerBuilder.build(config, container), config);
  }

  /** Connect pg-boss (it creates its tables on the first start) and start the monitor. */
  public async start(options: StartOptions = {}): Promise<void> {
    if (this.started) return;
    this.worker = options.worker ?? true;
    await this.container.get<FlowQueue>(TYPES.FlowQueue).start();
    if (this.config.monitor) await this.container.get<MonitorServer>(TYPES.MonitorServer).start();
    this.started = true;
  }

  /**
   * Queue a run of this flow with this input; returns its run id at once. The flow runs in a worker of any process
   * that runs this flow — this one too (unless started with `worker: false`). Throws before anything is queued for
   * an input that doesn't fit the flow's params (FlowInputError).
   */
  public async flow(flow: Flow, input: Readonly<Record<string, unknown>> = {}, options?: ScheduleOptions): Promise<string> {
    this.requireStarted();
    if (this.worker) await this.work(flow);
    return this.container.get<FlowScheduler>(TYPES.FlowScheduler).schedule(flow, input, options);
  }

  /** Run this flow's queued runs in this process (flow() does it for you; use it in a worker-only process). */
  public async work(flow: Flow): Promise<void> {
    this.requireStarted();
    const known = this.workers.get(flow.name);
    if (known) {
      if (known.flow !== flow) throw new FlowDefinitionError('another flow with this name runs here already (names must be unique)', flow.name);
      return known.ready;
    }
    const processor = this.container.get<FlowJobProcessor>(TYPES.FlowJobProcessor);
    const queueName = this.container.get<FlowScheduler>(TYPES.FlowScheduler).queueName(flow);
    const ready = this.container.get<FlowQueue>(TYPES.FlowQueue).work(queueName, this.config.queue.concurrency, (job) => processor.process(flow, job));
    this.workers.set(flow.name, { flow, ready });
    try {
      await ready;
    } catch (error) {
      this.workers.delete(flow.name);
      throw error;
    }
  }

  /** The run document: status, every step with its attempts, output and error, every flow attempt. */
  public async getRun(runId: string): Promise<FlowRunDoc | null> {
    return this.store().get(runId);
  }

  /** Newest first. */
  public async listRuns(limit = 50): Promise<FlowRunDoc[]> {
    return this.store().list(limit);
  }

  /** Wait until the run succeeded or failed for good (polls CouchDB). Throws RunWaitTimeoutError. */
  public async waitFor(runId: string, options: WaitOptions = {}): Promise<FlowRunDoc> {
    const deadline = Date.now() + (options.timeoutMs ?? Scrapme.DEFAULT_WAIT_MS);
    let last: FlowRunDoc | null = null;
    for (;;) {
      last = await this.getRun(runId);
      if (last && FINAL_RUN_STATUSES.includes(last.status)) return last;
      const left = deadline - Date.now();
      if (left <= 0) throw new RunWaitTimeoutError(runId, last?.status ?? null);
      await Timing.sleep(Math.min(options.pollIntervalMs ?? Scrapme.DEFAULT_POLL_MS, left));
    }
  }

  /** The monitor's address (when `monitor` was given and start() ran). */
  public get monitorUrl(): string | null {
    return this.config.monitor && this.started ? this.container.get<MonitorServer>(TYPES.MonitorServer).url : null;
  }

  /** Stop the workers (running flows get the shutdown timeout), the queue connection and the monitor. */
  public async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    this.workers.clear();
    if (this.config.monitor) await this.container.get<MonitorServer>(TYPES.MonitorServer).stop();
    await this.container.get<FlowQueue>(TYPES.FlowQueue).stop();
    await this.container.get<ErrorReporter>(TYPES.ErrorReporter).close();
  }

  private requireStarted(): void {
    if (!this.started) throw new Error('scrapme is not started - call await scrapme.start() first');
  }

  private store(): RunStore {
    return this.container.get<RunStore>(TYPES.RunStore);
  }
}
