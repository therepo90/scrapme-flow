import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import type { CouchDatabaseApi, CouchDatabases, FlowErrorDoc, FlowRunDoc, FlowRunStore } from './storage.models.js';

/**
 * Runs and errors in COUCHDB_RUNS_DB. Storage problems are logged, never thrown: a CouchDB outage must not
 * fail a flow that is otherwise fine (the error still goes to LightyErrors and the log).
 */
@injectable()
export class CouchFlowRunStore implements FlowRunStore {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
    @inject(TYPES.CouchConnection) private readonly couch: CouchDatabases,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'run-store' });
  }

  public async runStarted(doc: FlowRunDoc): Promise<void> {
    await this.safely('save run', doc._id, () => this.db().upsert(doc));
  }

  public async runFinished(doc: FlowRunDoc): Promise<void> {
    await this.safely('save run', doc._id, async () => {
      await this.db().upsert(doc);
      this.logger.info('run stored', { runId: doc.runId, status: doc.status, url: this.db().docUrl(doc._id) });
    });
  }

  public async attemptFailed(doc: FlowErrorDoc): Promise<void> {
    await this.safely('save error', doc._id, () => this.db().create(doc));
  }

  private db(): CouchDatabaseApi {
    return this.couch.database(this.config.couch.runsDb);
  }

  private async safely(what: string, id: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(`could not ${what} in CouchDB (the flow goes on)`, { id, db: this.config.couch.runsDb, error });
    }
  }
}

/** FLOW_SAVE_RUNS=false. */
@injectable()
export class NoopFlowRunStore implements FlowRunStore {
  public async runStarted(): Promise<void> {}
  public async runFinished(): Promise<void> {}
  public async attemptFailed(): Promise<void> {}
}
