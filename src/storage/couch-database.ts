import type { Got } from 'got';
import type { Logger } from '../logging/logger.js';
import { CouchError } from './couch-error.js';
import { CREATE_RESULT, type CouchDatabaseApi, type CouchDoc, type CreateResult } from './storage.models.js';

/**
 * One CouchDB database over a shared got instance. Created by CouchConnection. The database is created on first
 * use (idempotent), so a fresh CouchDB needs no setup step.
 */
export class CouchDatabase implements CouchDatabaseApi {
  private static readonly CONFLICT_ATTEMPTS = 5;
  private static readonly OK = 200;
  /** 201 written, 202 accepted (written, not yet on every node). */
  private static readonly WRITTEN = new Set([201, 202]);
  private static readonly NOT_FOUND = 404;
  private static readonly CONFLICT = 409;
  /** PUT /<db> when the database exists. */
  private static readonly DB_EXISTS = 412;
  private static readonly FAUXTON = '_utils/#database';
  private static readonly ALL_DOCS = '_all_docs';
  /** CouchDB's documented "end of a prefix range" character. */
  private static readonly HIGHEST_CHAR = '\ufff0';
  private ready: Promise<void> | null = null;

  public constructor(
    public readonly name: string,
    private readonly http: Got,
    private readonly publicUrl: string,
    private readonly logger: Logger,
  ) {}

  public async get<T extends CouchDoc>(id: string): Promise<T | null> {
    await this.ensure();
    const res = await this.http.get<T>(this.docPath(id));
    if (res.statusCode === CouchDatabase.NOT_FOUND) return null;
    if (res.statusCode !== CouchDatabase.OK) throw new CouchError(`GET ${this.name}/${id}`, res.statusCode, res.body);
    return res.body;
  }

  /** Write a new document; 'exists' when the id is taken (never overwrites). */
  public async create(doc: CouchDoc): Promise<CreateResult> {
    await this.ensure();
    const { _rev: _ignored, ...body } = doc;
    const res = await this.http.put(this.docPath(doc._id), { json: body });
    if (CouchDatabase.WRITTEN.has(res.statusCode)) return CREATE_RESULT.CREATED;
    if (res.statusCode === CouchDatabase.CONFLICT) return CREATE_RESULT.EXISTS;
    throw new CouchError(`create ${this.name}/${doc._id}`, res.statusCode, res.body);
  }

  /** Create or replace a document (optimistic locking, retried on conflicts). */
  public async upsert(doc: CouchDoc): Promise<{ rev: string; created: boolean }> {
    await this.ensure();
    for (let attempt = 1; attempt <= CouchDatabase.CONFLICT_ATTEMPTS; attempt++) {
      const current = await this.get<CouchDoc>(doc._id);
      const body = { ...doc, ...(current?._rev ? { _rev: current._rev } : {}) };
      if (!current) delete body._rev;
      const res = await this.http.put<{ rev: string }>(this.docPath(doc._id), { json: body });
      if (CouchDatabase.WRITTEN.has(res.statusCode)) return { rev: res.body.rev, created: !current };
      if (res.statusCode !== CouchDatabase.CONFLICT) throw new CouchError(`upsert ${this.name}/${doc._id}`, res.statusCode, res.body);
    }
    throw new CouchError(`upsert ${this.name}/${doc._id} (too many conflicts)`, CouchDatabase.CONFLICT, null);
  }

  /** Read-modify-write with optimistic locking: on a conflict the document is read again and `change` re-applied. */
  public async update<T extends CouchDoc>(id: string, change: (doc: T) => void): Promise<T | null> {
    await this.ensure();
    for (let attempt = 1; attempt <= CouchDatabase.CONFLICT_ATTEMPTS; attempt++) {
      const doc = await this.get<T>(id);
      if (!doc) return null;
      change(doc);
      const res = await this.http.put<{ rev: string }>(this.docPath(id), { json: doc });
      if (CouchDatabase.WRITTEN.has(res.statusCode)) return { ...doc, _rev: res.body.rev };
      if (res.statusCode !== CouchDatabase.CONFLICT) throw new CouchError(`update ${this.name}/${id}`, res.statusCode, res.body);
    }
    throw new CouchError(`update ${this.name}/${id} (too many conflicts)`, CouchDatabase.CONFLICT, null);
  }

  /** `_all_docs` over an id range: every id that starts with `prefix`. */
  public async byPrefix<T extends CouchDoc>(prefix: string, limit: number, descending = false): Promise<T[]> {
    await this.ensure();
    const low = JSON.stringify(prefix);
    const high = JSON.stringify(prefix + CouchDatabase.HIGHEST_CHAR);
    const searchParams = { include_docs: 'true', limit: String(limit), descending: String(descending), startkey: descending ? high : low, endkey: descending ? low : high };
    const res = await this.http.get<{ rows: { doc?: T }[] }>(`${encodeURIComponent(this.name)}/${CouchDatabase.ALL_DOCS}`, { searchParams });
    if (res.statusCode !== CouchDatabase.OK) throw new CouchError(`list ${this.name}/${prefix}*`, res.statusCode, res.body);
    return res.body.rows.flatMap((r) => (r.doc ? [r.doc] : []));
  }

  public docUrl(id: string): string {
    return `${this.publicUrl}/${CouchDatabase.FAUXTON}/${encodeURIComponent(this.name)}/${encodeURIComponent(id)}`;
  }

  public dbUrl(): string {
    return `${this.publicUrl}/${CouchDatabase.FAUXTON}/${encodeURIComponent(this.name)}/${CouchDatabase.ALL_DOCS}`;
  }

  /** PUT /<db> once per process: 201 created, 412 exists. */
  private ensure(): Promise<void> {
    this.ready ??= (async () => {
      const res = await this.http.put(encodeURIComponent(this.name));
      if (!CouchDatabase.WRITTEN.has(res.statusCode) && res.statusCode !== CouchDatabase.DB_EXISTS) throw new CouchError(`create db ${this.name}`, res.statusCode, res.body);
      if (res.statusCode !== CouchDatabase.DB_EXISTS) this.logger.info('couchdb database created', { db: this.name });
    })().catch((err: unknown) => {
      this.ready = null; // try again next time (CouchDB may come up later)
      throw err;
    });
    return this.ready;
  }

  private docPath(id: string): string {
    return `${encodeURIComponent(this.name)}/${encodeURIComponent(id)}`;
  }
}
