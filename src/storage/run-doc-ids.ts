/** Ids of the documents in couch.runsDb. Run ids are UUIDv7 and sort by creation time, so do the run docs. */
export class RunDocIds {
  public static readonly RUN_PREFIX = 'run:';

  /** `run:<runId>` */
  public static run(runId: string): string {
    return RunDocIds.RUN_PREFIX + runId;
  }
}
