import { inject, injectable } from 'inversify';
import type { CouchConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { RunDocIds } from './run-doc-ids.js';
import { DOC_TYPE, type CouchDatabaseApi, type CouchDatabases, type FlowRunDoc, type RunStore } from './storage.models.js';

/** RunStore in couch.runsDb: one `run:<id>` document per run. Errors are thrown. */
@injectable()
export class CouchRunStore implements RunStore {
  public constructor(
    @inject(TYPES.CouchConfig) private readonly config: CouchConfig,
    @inject(TYPES.CouchConnection) private readonly couch: CouchDatabases,
  ) {}

  public async create(doc: FlowRunDoc): Promise<void> {
    await this.db().upsert(doc);
  }

  /** null also for a document in another format (written by an older scrapme). */
  public async get(runId: string): Promise<FlowRunDoc | null> {
    const doc = await this.db().get<FlowRunDoc>(RunDocIds.run(runId));
    return doc && CouchRunStore.isRunDoc(doc) ? doc : null;
  }

  public async update(runId: string, change: (doc: FlowRunDoc) => void): Promise<FlowRunDoc> {
    const updated = await this.db().update<FlowRunDoc>(RunDocIds.run(runId), (doc) => {
      change(doc);
      doc.updatedAt = new Date().toISOString();
    });
    if (!updated) throw new Error(`run ${runId} not found in ${this.config.runsDb}`);
    return updated;
  }

  /** Newest first; documents in another format (written by an older scrapme) are skipped. */
  public async list(limit: number): Promise<FlowRunDoc[]> {
    return (await this.db().byPrefix<FlowRunDoc>(RunDocIds.RUN_PREFIX, limit, true)).filter((d) => CouchRunStore.isRunDoc(d));
  }

  /** A run document this version can read (older scrapme versions wrote run:<id> documents of another shape). */
  public static isRunDoc(doc: Partial<FlowRunDoc>): doc is FlowRunDoc {
    return doc.type === DOC_TYPE.FLOW_RUN && typeof doc.runId === 'string' && Array.isArray(doc.steps) && Array.isArray(doc.flowAttempts) && doc.steps.every((s) => Array.isArray(s?.attempts));
  }

  private db(): CouchDatabaseApi {
    return this.couch.database(this.config.runsDb);
  }
}
