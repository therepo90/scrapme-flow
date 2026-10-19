import type { RunStatus, StepStatus } from '../flow/flow.models.js';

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
  couchUrl: string;
  runsDb: string;
}
