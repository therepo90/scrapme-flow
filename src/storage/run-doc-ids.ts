import { DOC_TYPE, type FlowRunDoc } from './storage.models.js';

/** Ids of the run documents in couch.runsDb. Run ids are UUIDv7 and sort by creation time, so do the run docs. */
export class RunDocIds {
  public static readonly RUN_PREFIX = 'run:';

  /** `run:<runId>` */
  public static run(runId: string): string {
    return RunDocIds.RUN_PREFIX + runId;
  }

  /** A run document this version can read (older scrapme versions wrote run:<id> documents of another shape). */
  public static isRunDoc(doc: unknown): doc is FlowRunDoc {
    const d = doc as Partial<FlowRunDoc> | null;
    return !!d && d.type === DOC_TYPE.FLOW_RUN && typeof d.runId === 'string' && Array.isArray(d.steps) && Array.isArray(d.flowAttempts) && d.steps.every((s) => Array.isArray(s?.attempts));
  }
}
