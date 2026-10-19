import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withoutTrailingSlash } from './url.ts';

describe('withoutTrailingSlash', () => {
  it('drops every trailing slash and nothing else', () => {
    assert.equal(withoutTrailingSlash('http://couch:5984//'), 'http://couch:5984');
    assert.equal(withoutTrailingSlash('http://couch:5984/db'), 'http://couch:5984/db');
  });
});
