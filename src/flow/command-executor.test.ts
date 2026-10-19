import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { Logger } from '../logging/logger.ts';
import { LOG_LEVEL } from '../logging/logger.models.ts';
import { TestConfig } from '../testing/test-config.ts';
import { CommandExecutor } from './command-executor.ts';
import { CommandTimeoutError, FlowCancelledError, PermanentError } from './flow-errors.ts';
import { FunctionCommand } from './flow.ts';
import { ATTEMPT_OUTCOME, type CommandContext, type StepDefinition } from './flow.models.ts';

const executor = new CommandExecutor(TestConfig.create({ defaults: { retries: 2, timeoutMs: 1000 } }));
const base = { runId: 'r', flow: 'f', step: 's', flowAttempt: 1, logger: new Logger(LOG_LEVEL.SILENT), state: {} };
const step = (options: StepDefinition['options'] = {}): StepDefinition => ({ key: 's', command: new FunctionCommand('c', () => 1), commandName: 'C', options });
const flaky = (failures: number, error: () => unknown = () => new Error('temporary')) =>
  new FunctionCommand('flaky', (_: unknown, ctx: CommandContext) => {
    if (ctx.attempt <= failures) throw error();
    return ctx.attempt;
  });

describe('CommandExecutor', () => {
  describe('policy', () => {
    it('takes step settings over command options over the defaults option', () => {
      const command = new FunctionCommand('c', () => 1, { retries: 5, timeoutMs: 50 });

      assert.deepEqual(executor.policy(step({ retries: 1 }), command), { maxAttempts: 2, timeoutMs: 50, retryDelayMs: 1, maxRetryDelayMs: 5 });
      assert.equal(executor.policy(step(), new FunctionCommand('d', () => 1)).maxAttempts, 3);
    });
  });

  describe('execute', () => {
    it('retries until the command succeeds and records every attempt', async () => {
      const failed = mock.fn();

      const run = await executor.execute(step(), flaky(2), {}, base, undefined, { failed: failed });

      assert.equal(run.ok, true);
      assert.deepEqual(run.attempts.map((a) => a.outcome), [ATTEMPT_OUTCOME.FAILED, ATTEMPT_OUTCOME.FAILED, ATTEMPT_OUTCOME.SUCCEEDED]);
      assert.deepEqual(failed.mock.calls.map((c) => c.arguments[2]), [false, false], 'listener told: not final');
    });

    it('gives up after maxAttempts, the last failure is final', async () => {
      const failed = mock.fn();

      const run = await executor.execute(step({ retries: 1 }), flaky(10), {}, base, undefined, { failed: failed });

      assert.equal(run.ok, false);
      assert.equal(run.attempts.length, 2);
      assert.deepEqual(failed.mock.calls.map((c) => c.arguments[2]), [false, true]);
      assert.equal(run.attempts[0]?.retryInMs !== undefined, true);
      assert.equal(run.attempts[1]?.retryInMs, undefined);
    });

    it('does not retry a PermanentError', async () => {
      const run = await executor.execute(step(), flaky(10, () => new PermanentError('bad')), {}, base, undefined, { failed: () => undefined });

      assert.equal(run.attempts.length, 1);
    });

    it('asks the command whether to retry when it says how', async () => {
      const command = Object.assign(flaky(10), { isRetryable: () => false });

      const run = await executor.execute(step(), command, {}, base, undefined, { failed: () => undefined });

      assert.equal(run.attempts.length, 1);
    });

    it('times out a hanging attempt and aborts its signal', async () => {
      let reason: unknown;
      const hang = new FunctionCommand('hang', (_: unknown, ctx: CommandContext) => {
        ctx.signal.addEventListener('abort', () => (reason = ctx.signal.reason));
        return new Promise<never>(() => undefined);
      });

      const run = await executor.execute(step({ timeoutMs: 10, retries: 0 }), hang, {}, base, undefined, { failed: () => undefined });

      assert.equal(run.ok, false);
      assert.equal(run.attempts[0]?.outcome, ATTEMPT_OUTCOME.TIMEOUT);
      assert.ok(reason instanceof CommandTimeoutError);
    });

    it('stops without retrying when the run is cancelled', async () => {
      const ac = new AbortController();
      const slow = new FunctionCommand('slow', (_: unknown, ctx: CommandContext) => new Promise((_, reject) => ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason))));
      setTimeout(() => ac.abort(new Error('user')), 5);

      const run = await executor.execute(step({ retries: 3, timeoutMs: 5000 }), slow, {}, base, ac.signal, { failed: () => undefined });

      assert.equal(run.ok, false);
      assert.ok(!run.ok && run.error instanceof FlowCancelledError);
      assert.equal(run.attempts.length, 1);
    });

    it('tells the listener before every attempt starts', async () => {
      const started = mock.fn();

      await executor.execute(step(), flaky(1), {}, base, undefined, { started, failed: () => undefined });

      assert.deepEqual(started.mock.calls.map((c) => c.arguments[0]), [1, 2]);
    });

    it('passes attempt, maxAttempts and the step input to the command', async () => {
      const seen: unknown[] = [];
      const command = new FunctionCommand('c', (input: unknown, ctx: CommandContext) => seen.push([input, ctx.attempt, ctx.maxAttempts, ctx.step]));

      await executor.execute(step({ retries: 4 }), command, { a: 1 }, base, undefined, { failed: () => undefined });

      assert.deepEqual(seen, [[{ a: 1 }, 1, 5, 's']]);
    });
  });
});
