import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CouchError } from './couch-error.ts';

describe('CouchError', () => {
  it('is retryable for 5xx, conflicts and no response', () => {
    for (const status of [500, 503, 409, 0]) assert.equal(new CouchError('op', status, null).retryable, true, String(status));
  });

  it('is permanent for other 4xx', () => {
    for (const status of [400, 401, 403, 404]) assert.equal(new CouchError('op', status, null).retryable, false, String(status));
  });

  it('says what failed with a short body', () => {
    const error = new CouchError('upsert db/x', 401, { error: 'unauthorized', reason: 'x'.repeat(1000) });

    assert.ok(error.message.startsWith('CouchDB upsert db/x -> HTTP 401: {"error":"unauthorized"'));
    assert.ok(error.message.length < 400);
  });
});
