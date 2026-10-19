/** Ids of the documents in COUCHDB_RUNS_DB: one per run, one per failed attempt (all kept, also retried ones). */
export class RunDocIds {
  private static readonly SEPARATOR = ':';
  private static readonly RUN = 'run';
  private static readonly ERROR = 'error';

  /** `run:<runId>` */
  public static run(runId: string): string {
    return [RunDocIds.RUN, runId].join(RunDocIds.SEPARATOR);
  }

  /** `error:<runId>:<step>:<attempt>` */
  public static error(runId: string, step: string, attempt: number): string {
    return [RunDocIds.ERROR, runId, step, String(attempt)].join(RunDocIds.SEPARATOR);
  }
}
