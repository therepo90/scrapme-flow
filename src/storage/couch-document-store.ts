import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { CouchDatabases, CouchDoc, DocumentStore, SavedDocument } from './storage.models.js';

/** DocumentStore on CouchDB: COUCHDB_DB by default, any database by name. */
@injectable()
export class CouchDocumentStore implements DocumentStore {
  public constructor(
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
    @inject(TYPES.CouchConnection) private readonly couch: CouchDatabases,
  ) {}

  public async save(id: string, document: Record<string, unknown>, options: { db?: string } = {}): Promise<SavedDocument> {
    const db = this.couch.database(options.db ?? this.config.couch.db);
    const { _id: _ignoredId, _rev: _ignoredRev, ...body } = document;
    const { rev, created } = await db.upsert({ ...body, _id: id, savedAt: new Date().toISOString() });
    return { db: db.name, id, rev, created, url: db.docUrl(id) };
  }

  public async get<T extends object>(id: string, options: { db?: string } = {}): Promise<(T & CouchDoc) | null> {
    return this.couch.database(options.db ?? this.config.couch.db).get<T & CouchDoc>(id);
  }
}
