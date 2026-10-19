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
    couch = new CouchConnection(TestConfig.couch({ url, password: 'secret', publicUrl: 'http://ui.test', retryLimit: 0 }), new Logger(LOG_LEVEL.SILENT));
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

  describe('update', () => {
    it('changes a stored document and returns it with the new revision; null when it does not exist', async () => {
      const db = couch.database('runs');
      await db.upsert({ _id: 'run:1', status: 'queued' });

      const updated = await db.update<{ _id: string; _rev?: string; status: string }>('run:1', (d) => void (d.status = 'running'));

      assert.equal(updated?.status, 'running');
      assert.equal(updated?._rev, '2-fake');
      assert.equal(await db.update('run:nope', () => undefined), null);
    });
  });

  describe('byPrefix', () => {
    it('lists documents whose id starts with the prefix, newest id first when descending', async () => {
      const db = couch.database('runs');
      for (const id of ['run:a', 'run:b', 'output:a:x', 'run:c']) await db.upsert({ _id: id });

      const ids = (await db.byPrefix('run:', 2, true)).map((d) => d._id);

      assert.deepEqual(ids, ['run:c', 'run:b']);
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
      const wrong = new CouchConnection(TestConfig.couch({ url, password: 'wrong' }), new Logger(LOG_LEVEL.SILENT));

      await assert.rejects(wrong.database('results').get('a'), (err: unknown) => err instanceof CouchError && err.status === 401 && !err.retryable);
    });

    it('throws a retryable CouchError when CouchDB is unavailable (retries of got switched off)', async () => {
      const noRetry = new CouchConnection(TestConfig.couch({ url, password: 'secret', retryLimit: 0 }), new Logger(LOG_LEVEL.SILENT));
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

      const up = await new CouchConnection(TestConfig.couch({ url }), new Logger(LOG_LEVEL.SILENT)).ping();
      await server.stop();
      const down = await new CouchConnection(TestConfig.couch({ url }), new Logger(LOG_LEVEL.SILENT)).ping();

      assert.equal(up, true);
      assert.equal(down, false);
    });
  });

  describe('database', () => {
    it('hands out one object per database name', () => {
      const couch = new CouchConnection(TestConfig.couch(), new Logger(LOG_LEVEL.SILENT));

      assert.equal(couch.database('a'), couch.database('a'));
      assert.notEqual(couch.database('a'), couch.database('b'));
    });
  });
});
