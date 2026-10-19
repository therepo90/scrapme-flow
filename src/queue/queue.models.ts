/** What a flow job carries (pg-boss job data). The run itself lives in CouchDB, not in the job. */
export interface FlowJobData {
  runId: string;
}

/** One execution of a flow job, as the worker sees it. */
export interface FlowJob {
  id: string;
  data: FlowJobData;
  /** 0 on the first attempt (pg-boss retryCount). */
  retryCount: number;
  /** pg-boss retryLimit: attempts = retryLimit + 1. */
  retryLimit: number;
  /** Aborted when the attempt has run for its timeout (pg-boss expires it then) or the worker stops. */
  signal: AbortSignal;
}

/** How one run is sent to its flow's queue. */
export interface FlowJobOptions {
  /** pg-boss job id = the run id, so one run is one job. */
  id: string;
  retryLimit: number;
  retryDelaySeconds: number;
  retryBackoff: boolean;
  expireInSeconds: number;
  startAfter?: Date;
  priority?: number;
}

export type FlowJobHandler = (job: FlowJob) => Promise<void>;

/**
 * The flow queues: pg-boss (PgBossFlowQueue), an in-memory fake in tests. One queue per flow; retries, delays and
 * expiry of the jobs are pg-boss's — scrapme only says how many and how long.
 */
export interface FlowQueue {
  start(): Promise<void>;
  /** Create the queue (no-op when it exists) and start `concurrency` workers on it in this process. */
  work(queue: string, concurrency: number, handler: FlowJobHandler): Promise<void>;
  schedule(queue: string, data: FlowJobData, options: FlowJobOptions): Promise<string>;
  stop(): Promise<void>;
}
