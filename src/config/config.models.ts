import type { LogLevel } from '../logging/logger.models.js';

/** Validated, frozen configuration (src/config/config.schema.ts). Only ConfigLoader reads the environment. */
export interface ScrapmeConfig {
  logLevel: LogLevel;
  scrapAnything: {
    url: string;
    /** API_SECRET of scrap-anything (Bearer for POST /jobs). Empty = scheduling fails with a clear error. */
    secret: string;
    requestTimeoutMs: number;
    pollIntervalMs: number;
    /** How long ScrapePageCommand waits for one server job (the server retries for up to ~7 min). */
    waitTimeoutMs: number;
  };
  scrape: {
    /** Timeout of one ScrapePageCommand attempt; must exceed scrapAnything.waitTimeoutMs. */
    stepTimeoutMs: number;
    /** Flow-level retries of ScrapePageCommand (each schedules a new server job). */
    stepRetries: number;
  };
  couch: {
    url: string;
    /** CouchDB as seen from the browser (Fauxton links). */
    publicUrl: string;
    user: string;
    password: string;
    /** Results (SaveDocumentCommand). */
    db: string;
    /** Flow runs and their errors (FlowRunStore). */
    runsDb: string;
    timeoutMs: number;
    retryLimit: number;
  };
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    timeoutMs: number;
  };
  mail: {
    from: string;
    /** Default recipients of SendMailCommand. */
    to: string[];
    /** Mailpit web UI (shown in logs and scripts). */
    uiUrl: string;
  };
  lighty: {
    /** LightyErrors DSN; empty = errors are only logged (and stored in CouchDB). */
    dsn: string;
    environment: string;
    release: string;
    flushTimeoutMs: number;
  };
  flow: {
    /** Default retries per step (attempts = retries + 1). */
    retries: number;
    /** Default timeout of one attempt. */
    timeoutMs: number;
    /** First retry delay, doubled per attempt, capped at maxRetryDelayMs, with jitter. */
    retryDelayMs: number;
    maxRetryDelayMs: number;
    /** Store every run (and every failed attempt) in couch.runsDb. */
    saveRuns: boolean;
    /** Longer strings in stored inputs/outputs are cut (HTML!). */
    maxStoredChars: number;
  };
}
