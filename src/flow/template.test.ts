import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Template } from './template.ts';

describe('Template', () => {
  describe('parse', () => {
    it('splits text and placeholders', () => {
      const t = Template.parse('id:{report.symbol}:{report.periodicity}');

      assert.deepEqual(t.parts, [{ text: 'id:' }, { path: 'report.symbol' }, { text: ':' }, { path: 'report.periodicity' }]);
      assert.deepEqual(t.paths, ['report.symbol', 'report.periodicity']);
    });

    it('reads doubled braces as literal braces', () => {
      assert.deepEqual(Template.parse('{{x}} {a}').parts, [{ text: '{x} ' }, { path: 'a' }]);
    });

    it('refuses an unclosed brace, a stray closing brace and an empty placeholder', () => {
      assert.throws(() => Template.parse('a{b'), /never closed/);
      assert.throws(() => Template.parse('a}b'), /without "\{"/);
      assert.throws(() => Template.parse('a{ }b'), /empty placeholder/);
    });
  });

  describe('render', () => {
    it('fills placeholders, objects as JSON, null/undefined as empty', () => {
      const values: Record<string, unknown> = { a: 1, b: { x: true }, c: null };

      assert.equal(Template.parse('{a}|{b}|{c}|{d}').render((p) => values[p]), '1|{"x":true}||');
    });
  });
});
