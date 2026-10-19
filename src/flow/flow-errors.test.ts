import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CommandTimeoutError, FlowCancelledError, FlowFailedError, PermanentError, FlowErrors } from './flow-errors.ts';
import { ERROR_CODE } from './flow.models.ts';

/** A code of a user's own command (scrapme doesn't know it). */
const CUSTOM_CODE = 'PARSE_ERROR';

describe('flow errors', () => {
  describe('FlowErrors.isRetryable', () => {
    it('retries plain errors and timeouts', () => {
      assert.equal(FlowErrors.isRetryable(new Error('x')), true);
      assert.equal(FlowErrors.isRetryable(new CommandTimeoutError('s', 1)), true);
      assert.equal(FlowErrors.isRetryable('a string'), true);
    });

    it('does not retry permanent errors, cancellations, aborts and errors flagged retryable: false', () => {
      assert.equal(FlowErrors.isRetryable(new PermanentError('x')), false);
      assert.equal(FlowErrors.isRetryable(new FlowCancelledError()), false);
      assert.equal(FlowErrors.isRetryable(Object.assign(new Error('x'), { name: 'AbortError' })), false);
      assert.equal(FlowErrors.isRetryable(Object.assign(new Error('x'), { retryable: false })), false);
    });
  });

  describe('FlowErrors.serialize', () => {
    it('keeps name, message, code, retryable and the cause chain', () => {
      const error = new FlowFailedError('f', 's', 'r1', new PermanentError('no table', { code: CUSTOM_CODE }));

      const s = FlowErrors.serialize(error);

      assert.equal(s.name, 'FlowFailedError');
      assert.equal(s.code, ERROR_CODE.FLOW_FAILED);
      assert.equal(s.cause?.code, CUSTOM_CODE);
      assert.equal(s.cause?.retryable, false);
      assert.ok(s.stack);
    });

    it('stops following causes after 3 levels', () => {
      let error: Error = new Error('root');
      for (let i = 0; i < 6; i++) error = new Error(`level ${i}`, { cause: error });

      let depth = 0;
      for (let s = FlowErrors.serialize(error).cause; s; s = s.cause) depth++;

      assert.equal(depth, 3);
    });

    it('describes non-errors', () => {
      assert.deepEqual(FlowErrors.serialize({ a: 1 }), { name: 'NonError', message: '{"a":1}', retryable: true });
    });
  });

  describe('PermanentError', () => {
    it('defaults to code PERMANENT', () => {
      assert.equal(new PermanentError('x').code, ERROR_CODE.PERMANENT);
    });
  });

  describe('FlowCancelledError', () => {
    it('includes the abort reason', () => {
      assert.equal(new FlowCancelledError(new Error('user')).message, 'flow cancelled: user');
      assert.equal(new FlowCancelledError().message, 'flow cancelled');
    });
  });
});
