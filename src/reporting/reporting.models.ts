import type { LineLevel } from '../logging/logger.models.js';

/** What an error report is about (sent as tags + context to LightyErrors). */
export interface ErrorReportContext {
  flow: string;
  step: string;
  command: string;
  runId: string;
  attempt: number;
  maxAttempts: number;
  /** Shortened step input. */
  input?: unknown;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
}

/**
 * Error tracking for flows. FlowRunner reports every step that finally failed (once per run) and feeds
 * the log of the run (step started/failed/retrying) so the report shows what led to the error.
 */
export interface ErrorReporter {
  /** Returns the event id ('' when not reported). Never throws. */
  report(error: unknown, context: ErrorReportContext): string;
  /** A line of the run's log, sent with the next report (breadcrumbs). */
  log(message: string, data?: Record<string, unknown>, level?: LineLevel): void;
  /** Send what is waiting; true when everything was delivered. */
  flush(timeoutMs?: number): Promise<boolean>;
  close(timeoutMs?: number): Promise<void>;
}
