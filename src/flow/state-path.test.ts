import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StatePath } from './state-path.ts';

describe('StatePath', () => {
  describe('split', () => {
    it('splits a dotted path into names', () => {
      assert.deepEqual(StatePath.split('page.result.title'), ['page', 'result', 'title']);
    });

    it('refuses empty parts and surrounding spaces', () => {
      for (const bad of ['', '.a', 'a.', 'a..b', ' a', 'a. b']) assert.equal(StatePath.split(bad), null, bad);
    });
  });

  describe('get', () => {
    const state = { page: { html: '<p>', meta: { code: 0, empty: null } }, list: [1, 2] };

    it('returns the value at the path, also falsy ones', () => {
      assert.deepEqual(StatePath.get(state, 'page.html'), { found: true, value: '<p>' });
      assert.deepEqual(StatePath.get(state, 'page.meta.code'), { found: true, value: 0 });
      assert.deepEqual(StatePath.get(state, 'page.meta.empty'), { found: true, value: null });
    });

    it('reports a missing part as not found', () => {
      assert.deepEqual(StatePath.get(state, 'page.nope'), { found: false });
      assert.deepEqual(StatePath.get(state, 'page.html.length'), { found: false });
      assert.deepEqual(StatePath.get(state, 'page.meta.empty.x'), { found: false });
    });

    it('does not read inherited properties', () => {
      assert.deepEqual(StatePath.get(state, 'page.toString'), { found: false });
    });
  });

  describe('set', () => {
    it('sets a nested value without changing the original', () => {
      const original = { document: { a: 1 } };

      const updated = StatePath.set(original, 'document.type', 'x');

      assert.deepEqual(updated, { document: { a: 1, type: 'x' } });
      assert.deepEqual(original, { document: { a: 1 } });
    });

    it('creates the objects on the way', () => {
      assert.deepEqual(StatePath.set({}, 'headers.Accept-Language', 'pl'), { headers: { 'Accept-Language': 'pl' } });
    });

    it('replaces a non-object in the way', () => {
      assert.deepEqual(StatePath.set({ a: 'text' }, 'a.b', 1), { a: { b: 1 } });
    });
  });
});
