import type { LogLevel } from '../logging/logger.models.js';

/** Postgres for the pg-boss flow queue (required). */
export interface PostgresOptions {
  /** e.g. postgres://user:password@localhost:5434/scrapme */
  connectionString: string;
  /** pg-boss tables live in this schema. Default "scrapme". */
  schema?: string;
}

/**
 * The pg-boss queues and their workers: one queue per flow (prefix + flow name), created when the flow is first
 * scheduled. Each flow can override retries / delay / timeout (FlowConfig).
 */
export interface QueueOptions {
  /** Queue names are prefix + flow name. Default "scrapme_". */
  prefix?: string;
  /** Flow attempts after the first one (each attempt runs the flow from its first step). Default 3. */
  retries?: number;
  /** Default 30. */
  retryDelaySeconds?: number;
  /** Default true. */
  retryBackoff?: boolean;
  /** One flow attempt may run this long (pg-boss expireInSeconds). Default 3 600. */
  timeoutSeconds?: number;
  /** Runs of one flow at the same time in this process. Default 1. */
  concurrency?: number;
  /** How often idle workers look for jobs, in seconds (min 0.5). Default 2. */
  pollingIntervalSeconds?: number;
  /** Finished jobs are removed from Postgres after this (the runs stay in CouchDB). Default 7. */
  retentionDays?: number;
  /** stop() waits this long for running flows. Default 30 000. */
  shutdownTimeoutMs?: number;
}

/** The monitoring dashboard (Svelte UI + JSON API on /api). */
export interface MonitorOptions {
  /** e.g. 3100; 0 = any free port. */
  port: number;
  /** Default "127.0.0.1" (only this machine); "0.0.0.0" to open it to the network. */
  host?: string;
}

/** scrap-anything — needed by ScrapePageCommand. */
export interface ScrapAnythingOptions {
  /** e.g. http://localhost:3000 */
  url: string;
  /** API_SECRET of scrap-anything (Bearer for POST /jobs). */
  apiSecret: string;
  /** One HTTP request to the API. Default 30 000. */
  requestTimeoutMs?: number;
  /** How often a waiting step asks for the job status. Default 2 000. */
  pollIntervalMs?: number;
  /** How long one ScrapePage attempt waits for its job (the server retries for up to ~7 min). Default 600 000. */
  waitTimeoutMs?: number;
  /** Timeout of one ScrapePage attempt; must be > waitTimeoutMs. Default waitTimeoutMs + 60 000. */
  stepTimeoutMs?: number;
  /** New server jobs after a failed one (the server already retried). Default 1. */
  stepRetries?: number;
}

/** CouchDB — the run documents and the results of SaveDocumentCommand (required). */
export interface CouchOptions {
  /** e.g. http://localhost:5984 */
  url: string;
  user: string;
  password: string;
  /** Database of SaveDocumentCommand. Default "scrapme". */
  db?: string;
  /** Database of runs and failed attempts. Default "scrapme_runs". */
  runsDb?: string;
  /** CouchDB as seen from a browser (Fauxton links). Default url. */
  publicUrl?: string;
  /** Default 15 000. */
  timeoutMs?: number;
  /** Default 2. */
  retryLimit?: number;
}

/** SMTP — needed by SendMailCommand. */
export interface MailOptions {
  host: string;
  /** Default 587 with secure=false, 465 with secure=true. */
  port?: number;
  /** Default false. */
  secure?: boolean;
  user?: string;
  password?: string;
  /** Default 10 000. */
  timeoutMs?: number;
  /** e.g. "scrapme <scrapme@example.com>" */
  from: string;
  /** Default recipients of SendMailCommand. */
  to?: string[];
}

/** LightyErrors (sentry-clone): a step that finally fails is reported there. */
export interface LightyOptions {
  /** http(s)://<project-key>@<host>/<project> */
  dsn: string;
  /** Default "production". */
  environment?: string;
  /** Default "scrapme". */
  release?: string;
  /** Default 5 000. */
  flushTimeoutMs?: number;
}

/** Defaults of every step (a step or the command itself can override them). Command retries run inside a flow attempt. */
export interface StepDefaults {
  /** Attempts = retries + 1. Default 3. */
  retries?: number;
  /** One attempt. Default 60 000. */
  timeoutMs?: number;
  /** First retry delay, doubled per retry, with jitter. Default 1 000. */
  retryDelayMs?: number;
  /** Default 30 000. */
  maxRetryDelayMs?: number;
  /** Longer strings (HTML!) are cut in stored inputs/outputs. Default 2 000. */
  maxStoredChars?: number;
}

/**
 * Everything scrapme connects to, given by the app (scrapme reads no environment variables). `postgres` and `couch`
 * are required: flows run on a pg-boss queue and their progress is kept in CouchDB. The rest is needed only by the
 * commands that use it: no `scrapAnything` = ScrapePageCommand fails, no `mail` = SendMailCommand fails (both with
 * NOT_CONFIGURED); no `lighty` = final errors are only logged.
 */
export interface ServiceOptions {
  postgres: PostgresOptions;
  couch: CouchOptions;
  queue?: QueueOptions;
  monitor?: MonitorOptions;
  scrapAnything?: ScrapAnythingOptions;
  mail?: MailOptions;
  lighty?: LightyOptions;
  defaults?: StepDefaults;
  /** Default "info"; "silent" turns logging off. */
  logLevel?: LogLevel;
}

export type ScrapAnythingConfig = Required<ScrapAnythingOptions>;
export type CouchConfig = Required<CouchOptions>;
export type MailConfig = Required<Omit<MailOptions, 'user' | 'password'>> & { user: string | null; password: string | null };
export type LightyConfig = Required<LightyOptions>;
export type StepDefaultsConfig = Required<StepDefaults>;

export type PostgresConfig = Required<PostgresOptions>;
export type QueueConfig = Required<QueueOptions>;
export type MonitorConfig = Required<MonitorOptions>;

/** Validated, frozen configuration (ConfigBuilder). A missing optional service is null. */
export interface ScrapmeConfig {
  logLevel: LogLevel;
  flow: StepDefaultsConfig;
  postgres: PostgresConfig;
  queue: QueueConfig;
  monitor: MonitorConfig | null;
  scrapAnything: ScrapAnythingConfig | null;
  couch: CouchConfig;
  mail: MailConfig | null;
  lighty: LightyConfig | null;
}
