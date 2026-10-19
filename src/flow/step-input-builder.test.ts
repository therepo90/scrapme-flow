import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermanentError } from './flow-errors.ts';
import { ERROR_CODE } from './flow.models.ts';
import { StepInputBuilder } from './step-input-builder.ts';

const state = { symbol: 'DOM', page: { html: '<p>', jobId: 'j1' }, report: { symbol: 'DOM', periodicity: 'Q' } };

describe('StepInputBuilder', () => {
  const builder = new StepInputBuilder();

  describe('build', () => {
    it('passes the whole state without an <input>', () => {
      assert.equal(builder.build(undefined, state, 's'), state);
    });

    it('passes one value with <input from>', () => {
      assert.deepEqual(builder.build({ from: 'page', fields: [] }, state, 's'), { html: '<p>', jobId: 'j1' });
    });

    it('builds an object from fields: from, value and a function of the state', () => {
      const input = builder.build(
        {
          fields: [
            { name: 'html', from: 'page.html', optional: false },
            { name: 'retries', value: 3 },
            { name: 'id', compute: (s) => 'x:' + s.report.symbol + ':' + s.report.periodicity },
          ],
        },
        state,
        's',
      );

      assert.deepEqual(input, { html: '<p>', retries: 3, id: 'x:DOM:Q' });
    });

    it('sets dotted field names into nested objects, on top of a copy of from', () => {
      const input = builder.build(
        { from: 'report', fields: [{ name: 'meta.type', value: 'income-statement' }] },
        state,
        's',
      );

      assert.deepEqual(input, { symbol: 'DOM', periodicity: 'Q', meta: { type: 'income-statement' } });
      assert.deepEqual(state.report, { symbol: 'DOM', periodicity: 'Q' }, 'the state is not changed');
    });

    it('leaves out an optional field the state does not have', () => {
      const input = builder.build({ fields: [{ name: 'headers', from: 'headers', optional: true }] }, state, 's');

      assert.deepEqual(input, {});
    });

    it('fails with MISSING_VALUE for a path the state does not have', () => {
      assert.throws(
        () => builder.build({ fields: [{ name: 'x', from: 'page.nope', optional: false }] }, state, 'parse'),
        (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.MISSING_VALUE && err.message.includes('page.nope'),
      );
    });

    it('fails with BAD_INPUT when fields are added to a value that is not an object', () => {
      assert.throws(
        () => builder.build({ from: 'symbol', fields: [{ name: 'x', value: 1 }] }, state, 's'),
        (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.BAD_INPUT,
      );
    });

    it('gives every run its own copy of literal values', () => {
      const spec = { fields: [{ name: 'list', value: [1] }] };

      const first = builder.build(spec, state, 's') as { list: number[] };
      first.list.push(2);

      assert.deepEqual(builder.build(spec, state, 's'), { list: [1] });
    });
  });
});
