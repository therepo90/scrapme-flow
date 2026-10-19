import { DOC_TYPE, RUN_STATUS, RunDocIds, STEP_STATUS, type FlowRunDoc, type RunStatus } from 'scrapme-flow/models';
import { MONITOR_LOG_LEVEL, type MonitorConfig, type RunSource } from '../monitor.models.js';

/** Test data and an in-memory RunSource. */
export class MonitorFixtures {
  public static run(runId: string, flow: string, status: RunStatus = RUN_STATUS.SUCCEEDED, error?: string): FlowRunDoc {
    return {
      _id: RunDocIds.run(runId),
      type: DOC_TYPE.FLOW_RUN,
      runId,
      flow,
      status,
      tags: {},
      input: {},
      steps: [{ key: 'a', command: 'A', status: status === RUN_STATUS.FAILED ? STEP_STATUS.FAILED : STEP_STATUS.SUCCEEDED, attempts: [] }],
      currentStep: null,
      flowAttempts: [{ attempt: 1, jobId: runId, startedAt: '2026-10-20T10:00:00.000Z' }],
      maxFlowAttempts: 4,
      createdAt: '2026-10-20T10:00:00.000Z',
      updatedAt: '2026-10-20T10:00:00.000Z',
      ...(error ? { error: { name: 'Error', message: error, retryable: true, step: 'a' } } : {}),
    };
  }

  public static config(overrides: Partial<MonitorConfig> = {}): MonitorConfig {
    return {
      port: 0,
      host: '127.0.0.1',
      couch: { url: 'http://127.0.0.1:9', user: 'admin', password: 'admin', runsDb: 'scrapme_runs', publicUrl: 'http://localhost:5985', timeoutMs: 1_000 },
      login: null,
      logLevel: MONITOR_LOG_LEVEL.SILENT,
      ...overrides,
    };
  }
}

export class InMemoryRuns implements RunSource {
  public healthy = true;

  public constructor(public readonly runs: FlowRunDoc[]) {}

  public async list(limit: number): Promise<FlowRunDoc[]> {
    return [...this.runs].sort((a, b) => b.runId.localeCompare(a.runId)).slice(0, limit);
  }

  public async get(runId: string): Promise<FlowRunDoc | null> {
    return this.runs.find((r) => r.runId === runId) ?? null;
  }

  public async up(): Promise<boolean> {
    return this.healthy;
  }
}
