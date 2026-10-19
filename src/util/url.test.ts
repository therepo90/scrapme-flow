import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Urls } from './url.ts';

describe('Urls.withoutTrailingSlash', () => {
  it('drops every trailing slash and nothing else', () => {
    assert.equal(Urls.withoutTrailingSlash('http://couch:5984//'), 'http://couch:5984');
    assert.equal(Urls.withoutTrailingSlash('http://couch:5984/db'), 'http://couch:5984/db');
  });
});
