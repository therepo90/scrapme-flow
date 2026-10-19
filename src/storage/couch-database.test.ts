import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Logger } from '../logging/logger.ts';
import { LOG_LEVEL } from '../logging/logger.models.ts';
import { FakeCouchDb } from '../testing/fake-couchdb.ts';
import { TestConfig } from '../testing/test-config.ts';
import { CouchConnection } from './couch-connection.ts';
import { CouchError } from './couch-error.ts';
import { CREATE_RESULT } from './storage.models.ts';

/** CouchConnection + CouchDatabase (real got) against a fake CouchDB server. */
describe('CouchDatabase', () => {
  const server = new FakeCouchDb('admin', 'secret');
  let url: string;
  let couch: CouchConnection;

  before(async () => {
    url = await server.start();
  });

  after(async () => {
    await server.stop();
  });

  beforeEach(() => {
    server.databases.clear();
    server.failNext = 0;
    couch = new CouchConnection(TestConfig.create({ COUCHDB_URL: url, COUCHDB_PASSWORD: 'secret', COUCHDB_PUBLIC_URL: 'http://ui.test', COUCHDB_RETRY_LIMIT: '0' }), new Logger(LOG_LEVEL.SILENT));
  });

  describe('upsert', () => {
    it('creates the database on first use, then the document; a second upsert is a new revision', async () => {
      const db = couch.database('results');

      const first = await db.upsert({ _id: 'a', n: 1 });
      const second = await db.upsert({ _id: 'a', n: 2 });

      assert.deepEqual(first, { rev: '1-fake', created: true });
      assert.deepEqual(second, { rev: '2-fake', created: false });
      assert.equal((await db.get<{ _id: string; n: number }>('a'))?.n, 2);
      assert.equal(server.requests.filter((r) => r === 'PUT results').length, 1, 'database created once');
    });
  });

  describe('create', () => {
    it('writes a new document and never overwrites an existing one', async () => {
      const db = couch.database('runs');

      assert.equal(await db.create({ _id: 'e1', n: 1 }), CREATE_RESULT.CREATED);
      assert.equal(await db.create({ _id: 'e1', n: 2 }), CREATE_RESULT.EXISTS);
      assert.equal((await db.get<{ _id: string; n: number }>('e1'))?.n, 1);
    });
  });

  describe('get', () => {
    it('returns null for a missing document', async () => {
      assert.equal(await couch.database('results').get('nope'), null);
    });

    it('throws a non-retryable CouchError for wrong credentials', async () => {
      const wrong = new CouchConnection(TestConfig.create({ COUCHDB_URL: url, COUCHDB_PASSWORD: 'wrong' }), new Logger(LOG_LEVEL.SILENT));

      await assert.rejects(wrong.database('results').get('a'), (err: unknown) => err instanceof CouchError && err.status === 401 && !err.retryable);
    });

    it('throws a retryable CouchError when CouchDB is unavailable (retries of got switched off)', async () => {
      const noRetry = new CouchConnection(TestConfig.create({ COUCHDB_URL: url, COUCHDB_PASSWORD: 'secret', COUCHDB_RETRY_LIMIT: '0' }), new Logger(LOG_LEVEL.SILENT));
      server.failNext = 1;

      await assert.rejects(noRetry.database('results').get('a'), (err: unknown) => err instanceof CouchError && err.status === 503 && err.retryable);
    });
  });

  describe('links', () => {
    it('points at Fauxton on COUCHDB_PUBLIC_URL', () => {
      assert.equal(couch.database('results').docUrl('a:b'), 'http://ui.test/_utils/#database/results/a%3Ab');
    });
  });
});

describe('CouchConnection', () => {
  describe('ping', () => {
    it('is true when CouchDB answers /_up and false when nothing listens', async () => {
      const server = new FakeCouchDb();
      const url = await server.start();

      const up = await new CouchConnection(TestConfig.create({ COUCHDB_URL: url }), new Logger(LOG_LEVEL.SILENT)).ping();
      await server.stop();
      const down = await new CouchConnection(TestConfig.create({ COUCHDB_URL: url }), new Logger(LOG_LEVEL.SILENT)).ping();

      assert.equal(up, true);
      assert.equal(down, false);
    });
  });

  describe('database', () => {
    it('hands out one object per database name', () => {
      const couch = new CouchConnection(TestConfig.create(), new Logger(LOG_LEVEL.SILENT));

      assert.equal(couch.database('a'), couch.database('a'));
      assert.notEqual(couch.database('a'), couch.database('b'));
    });
  });
});
