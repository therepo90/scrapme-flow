import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Preview } from './preview.ts';

describe('Preview.of', () => {
  it('cuts long strings and says how much was cut', () => {
    assert.equal(Preview.of('abcdef', 3), 'abc… (+3 chars)');
    assert.equal(Preview.of('abc', 3), 'abc');
  });

  it('keeps plain values, turns dates into ISO strings and drops functions', () => {
    const at = new Date('2026-10-19T10:00:00Z');

    assert.deepEqual(Preview.of({ n: 1, ok: true, none: null, at, fn: () => 1 }, 100), { n: 1, ok: true, none: null, at: '2026-10-19T10:00:00.000Z' });
  });

  it('summarises errors, bytes and big arrays', () => {
    const big = Array.from({ length: 60 }, (_, i) => i);

    const out = Preview.of({ e: new TypeError('x'), bytes: new Uint8Array(4), big }, 100) as Record<string, unknown>;

    assert.deepEqual(out.e, { name: 'TypeError', message: 'x' });
    assert.equal(out.bytes, '<4 bytes>');
    assert.equal((out.big as unknown[]).length, 51);
    assert.equal((out.big as unknown[]).at(-1), '… (+10 items)');
  });

  it('stops at depth 6', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };

    assert.deepEqual(Preview.of(deep, 100), { a: { b: { c: { d: { e: { f: '{…}' } } } } } });
  });
});
