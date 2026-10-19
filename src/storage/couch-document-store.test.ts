import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryCouch } from '../testing/fakes.ts';
import { TestConfig } from '../testing/test-config.ts';
import { CouchDocumentStore } from './couch-document-store.ts';

describe('CouchDocumentStore', () => {
  const config = TestConfig.create({ COUCHDB_DB: 'results' });

  describe('save', () => {
    it('upserts into COUCHDB_DB under the given id, with savedAt, ignoring _id/_rev of the document', async () => {
      const couch = new InMemoryCouch();
      const store = new CouchDocumentStore(config, couch);

      const saved = await store.save('a', { _id: 'other', _rev: '9-x', n: 1 });

      const doc = couch.database('results').docs.get('a');
      assert.equal(doc?.n, 1);
      assert.equal(typeof doc?.savedAt, 'string');
      assert.deepEqual({ ...saved, url: undefined }, { db: 'results', id: 'a', rev: '1-mem', created: true, url: undefined });
    });

    it('saves into another database when asked; a second save is a new revision', async () => {
      const couch = new InMemoryCouch();
      const store = new CouchDocumentStore(config, couch);

      await store.save('a', { n: 1 }, { db: 'other' });
      const second = await store.save('a', { n: 2 }, { db: 'other' });

      assert.equal(second.created, false);
      assert.equal((await store.get<{ n: number }>('a', { db: 'other' }))?.n, 2);
    });
  });
});
