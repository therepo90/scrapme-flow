import { inject, injectable } from 'inversify';
import type { CouchConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { RUN_STATUS, type RunStatus } from '../flow/flow.models.js';
import type { FlowRunDoc, RunStore } from '../storage/storage.models.js';
import type { Overview, RunSummary } from './monitor.models.js';

/** The data behind the dashboard: the run documents in CouchDB (the monitor only reads them). */
@injectable()
export class MonitorApi {
  public static readonly MAX_RUNS = 500;

  public constructor(
    @inject(TYPES.RunStore) private readonly store: RunStore,
    @inject(TYPES.CouchConfig) private readonly couch: CouchConfig,
  ) {}

  public async runs(limit: number, filter: { flow?: string; status?: string } = {}): Promise<RunSummary[]> {
    const docs = await this.store.list(Math.min(Math.max(1, limit), MonitorApi.MAX_RUNS));
    return docs.filter((d) => (!filter.flow || d.flow === filter.flow) && (!filter.status || d.status === filter.status)).map((d) => MonitorApi.summary(d));
  }

  public async run(runId: string): Promise<FlowRunDoc | null> {
    return this.store.get(runId);
  }

  /** Counts per status and the flow names, over the newest MAX_RUNS runs. */
  public async overview(): Promise<Overview> {
    const docs = await this.store.list(MonitorApi.MAX_RUNS);
    const counts = Object.fromEntries(Object.values(RUN_STATUS).map((s) => [s, 0])) as Record<RunStatus, number>;
    for (const d of docs) counts[d.status] = (counts[d.status] ?? 0) + 1;
    const flows = [...new Set(docs.map((d) => d.flow))].sort();
    return { flows, counts, couchUrl: this.couch.publicUrl, runsDb: this.couch.runsDb };
  }

  public static summary(d: FlowRunDoc): RunSummary {
    return {
      runId: d.runId,
      flow: d.flow,
      status: d.status,
      currentStep: d.currentStep,
      flowAttempt: d.flowAttempts.at(-1)?.attempt ?? 0,
      maxFlowAttempts: d.maxFlowAttempts,
      createdAt: d.createdAt,
      finishedAt: d.finishedAt ?? null,
      durationMs: d.durationMs ?? null,
      error: d.error ? d.error.message : null,
      steps: d.steps.map((s) => ({ key: s.key, status: s.status, attempts: s.attempts.length })),
    };
  }
}
