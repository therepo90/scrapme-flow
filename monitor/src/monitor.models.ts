import type { FlowRunDoc, RunStatus, StepStatus } from 'scrapme-flow/models';

/** One row of the runs list (GET /api/runs). */
export interface RunSummary {
  runId: string;
  flow: string;
  status: RunStatus;
  currentStep: string | null;
  flowAttempt: number;
  maxFlowAttempts: number;
  createdAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
  steps: { key: string; status: StepStatus; attempts: number }[];
}

/** GET /api/overview */
export interface Overview {
  /** Names of the flows that have runs. */
  flows: string[];
  counts: Record<RunStatus, number>;
  /** CouchDB as seen from the browser (Fauxton link); null = not shown. */
  couchUrl: string | null;
  runsDb: string;
}

/** The monitor's settings (MonitorConfigLoader, from the environment). */
export interface MonitorConfig {
  port: number;
  host: string;
  couch: { url: string; user: string; password: string; runsDb: string; publicUrl: string | null; timeoutMs: number };
  /** Basic auth for everything but /health; null = open (only allowed outside production). */
  login: { user: string; password: string } | null;
  logLevel: MonitorLogLevel;
}

export const MONITOR_LOG_LEVEL = { INFO: 'info', ERROR: 'error', SILENT: 'silent' } as const;
export type MonitorLogLevel = (typeof MONITOR_LOG_LEVEL)[keyof typeof MONITOR_LOG_LEVEL];

/** Where the runs come from (CouchRuns; in-memory in tests). */
export interface RunSource {
  /** Newest first, only run documents of the current format. */
  list(limit: number): Promise<FlowRunDoc[]>;
  get(runId: string): Promise<FlowRunDoc | null>;
  /** CouchDB answers. */
  up(): Promise<boolean>;
}
