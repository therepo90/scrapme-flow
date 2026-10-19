import got, { type Got } from 'got';
import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import { CouchDatabase } from './couch-database.js';
import type { CouchDatabases } from './storage.models.js';

/** Shared HTTP connection to CouchDB; hands out CouchDatabase objects (one per name, cached). */
@injectable()
export class CouchConnection implements CouchDatabases {
  private static readonly PING_TIMEOUT_MS = 3_000;
  private static readonly UP_PATH = '_up';
  private static readonly OK = 200;
  private static readonly RETRY_METHODS = ['GET', 'PUT', 'HEAD'] as const;
  private http: Got | null = null;
  private readonly databases = new Map<string, CouchDatabase>();
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'couch' });
  }

  public database(name: string): CouchDatabase {
    let db = this.databases.get(name);
    if (!db) {
      db = new CouchDatabase(name, this.client(), this.config.couch.publicUrl, this.logger);
      this.databases.set(name, db);
    }
    return db;
  }

  public async ping(): Promise<boolean> {
    try {
      const res = await this.client().get(CouchConnection.UP_PATH, { retry: { limit: 0 }, timeout: { request: CouchConnection.PING_TIMEOUT_MS } });
      return res.statusCode === CouchConnection.OK;
    } catch {
      return false;
    }
  }

  private client(): Got {
    this.http ??= got.extend({
      prefixUrl: this.config.couch.url,
      username: this.config.couch.user,
      password: this.config.couch.password,
      responseType: 'json',
      throwHttpErrors: false,
      timeout: { request: this.config.couch.timeoutMs },
      // PUT is safe to retry here: creates answer 409 the second time, upserts re-read the _rev.
      retry: { limit: this.config.couch.retryLimit, methods: [...CouchConnection.RETRY_METHODS] },
    });
    return this.http;
  }
}
