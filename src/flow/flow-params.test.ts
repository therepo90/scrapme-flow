import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FlowInputError } from './flow-errors.ts';
import { ERROR_CODE, VALUE_TYPE, type FlowDefinition } from './flow.models.ts';
import { FlowParams } from './flow-params.ts';

const flow: FlowDefinition = {
  name: 'f',
  source: 'test',
  tags: {},
  steps: [],
  params: [
    { name: 'url', required: true, type: VALUE_TYPE.STRING },
    { name: 'retries', required: false, type: VALUE_TYPE.NUMBER, default: 2 },
    { name: 'dry', required: false, type: VALUE_TYPE.BOOLEAN },
    { name: 'headers', required: false, type: VALUE_TYPE.JSON, default: { a: '1' } },
  ],
};

describe('FlowParams', () => {
  const params = new FlowParams();

  describe('apply', () => {
    it('fills in defaults and keeps extra keys', () => {
      const state = params.apply(flow, { url: 'https://x.test', extra: 1 });

      assert.deepEqual(state, { url: 'https://x.test', retries: 2, headers: { a: '1' }, extra: 1 });
    });

    it('keeps given values over defaults', () => {
      assert.equal(params.apply(flow, { url: 'u', retries: 5 }).retries, 5);
    });

    it('lists every problem: missing required params and wrong types', () => {
      assert.throws(
        () => params.apply(flow, { retries: '5', dry: 'yes' }),
        (err: unknown) =>
          err instanceof FlowInputError &&
          err.code === ERROR_CODE.FLOW_INPUT &&
          err.problems.length === 3 &&
          err.problems[0] === 'missing required param "url"',
      );
    });

    it('gives each run its own copy of a default object', () => {
      const first = params.apply(flow, { url: 'u' }) as { headers: Record<string, string> };
      first.headers.b = '2';

      assert.deepEqual(params.apply(flow, { url: 'u' }).headers, { a: '1' });
    });
  });
});
