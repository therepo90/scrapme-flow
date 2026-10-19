import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { Container, inject, injectable } from 'inversify';
import { TestScrapme } from '../testing/test-scrapme.ts';
import { CommandTimeoutError, FlowCancelledError, FlowFailedError, FlowInputError, PermanentError } from './flow-errors.ts';
import { Flow, FunctionCommand } from './flow.ts';
import { ATTEMPT_OUTCOME, ERROR_CODE, RUN_STATUS, STEP_STATUS, VALUE_TYPE, type Command, type CommandContext, type FlowConfig, type StepConfig } from './flow.models.ts';

/** A service of "the app". */
@injectable()
class Greeting {
  public readonly text: string = 'Hello';
}

/** A command with an injected dependency. */
@injectable()
class GreetCommand implements Command<{ name: string }, string> {
  public constructor(@inject(Greeting) private readonly greeting: Greeting) {}

  public async execute(input: { name: string }): Promise<string> {
    return this.greeting.text + ', ' + input.name;
  }
}

/** Fails `failures` times, then returns the attempt number. */
function flaky(failures: number, error: () => Error = () => new Error('temporary')): Command<unknown, number> {
  return new FunctionCommand('flaky', (_input: unknown, ctx: CommandContext) => {
    if (ctx.attempt <= failures) throw error();
    return ctx.attempt;
  });
}

const seen: unknown[] = [];
const inc = new FunctionCommand('inc', (s: { a: number }) => s.a + 1);
const sum = new FunctionCommand('sum', (s: { a: number; b: number }) => (seen.push(structuredClone(s)), s.a + s.b));
const double = new FunctionCommand('double', (s: { n: number }) => s.n * 2);
const never = new FunctionCommand('never', () => 'never');
const permanent = flaky(100, () => new PermanentError('bad input'));

describe('FlowRunner', () => {
  let app: Container;
  /** A scrapme for this flow, with fakes, inside the test's "app" container. */
  const scrapmeFor = (flow: Flow | FlowConfig) => TestScrapme.create(flow, { container: app });
  const oneStep = (step: StepConfig) => scrapmeFor({ name: 'one', steps: [{ key: 'x', ...step }] });

  beforeEach(() => {
    seen.length = 0;
    app = new Container();
    app.bind(Greeting).toConstantValue({ text: 'Hi' });
  });

  describe('state', () => {
    it('gives a step without input everything produced before it and stores its output under the step key', async () => {
      const t = scrapmeFor({ name: 'acc', params: { a: { type: VALUE_TYPE.NUMBER } }, steps: [{ key: 'b', command: inc }, { key: 'c', command: sum }] });

      const result = await t.scrapme.run({ a: 1 });

      assert.equal(result.status, RUN_STATUS.SUCCEEDED);
      assert.deepEqual(seen, [{ a: 1, b: 2 }]);
      assert.deepEqual(result.state, { a: 1, b: 2, c: 3 });
    });

    it('builds the input with plain JS from the state', async () => {
      const t = scrapmeFor({
        name: 'input',
        params: { first: {}, last: {} },
        steps: [{ command: GreetCommand, input: { name: (s) => s.first + ' ' + s.last } }],
      });

      assert.equal((await t.scrapme.runOrThrow({ first: 'Ada', last: 'Lovelace' })).GreetCommand, 'Hi, Ada Lovelace');
    });

    it('creates command classes with services from the app container (no bindings for the command)', async () => {
      const t = scrapmeFor({ name: 'di', params: { name: {} }, steps: [{ key: 'greeting', command: GreetCommand }] });

      assert.equal((await t.scrapme.runOrThrow({ name: 'Bob' })).greeting, 'Hi, Bob');
    });

    it('fills in param defaults', async () => {
      const t = scrapmeFor({ name: 'defaults', params: { n: { type: VALUE_TYPE.NUMBER, default: 21 } }, steps: [{ key: 'x', command: double }] });

      assert.equal((await t.scrapme.runOrThrow()).x, 42);
    });
  });

  describe('before the run', () => {
    it('refuses an input without a required param, storing nothing', async () => {
      const t = scrapmeFor({ name: 'p', params: { url: { required: true } }, steps: [{ command: never }] });

      await assert.rejects(t.scrapme.run({}), FlowInputError);
      assert.equal(t.runs.runs.size, 0);
    });
  });

  describe('retries', () => {
    it('retries a failing step and succeeds', async () => {
      const result = await oneStep({ command: flaky(2) }).scrapme.run();

      assert.equal(result.state.x, 3);
      assert.deepEqual(result.steps[0]?.attempts.map((a) => a.outcome), [ATTEMPT_OUTCOME.FAILED, ATTEMPT_OUTCOME.FAILED, ATTEMPT_OUTCOME.SUCCEEDED]);
    });

    it('stores every failed attempt but reports nothing when the step recovers', async () => {
      const t = oneStep({ command: flaky(2) });

      await t.scrapme.run();

      assert.deepEqual(t.runs.errors.map((e) => [e.step, e.attempt, e.final]), [['x', 1, false], ['x', 2, false]]);
      assert.equal(t.reporter.reports.length, 0);
    });

    it('gives up after retries + 1 attempts, reports once and skips the rest', async () => {
      const t = scrapmeFor({ name: 'fail', steps: [{ key: 'x', command: flaky(100), retries: 1 }, { key: 'y', command: never }] });

      const result = await t.scrapme.run();

      assert.equal(result.status, RUN_STATUS.FAILED);
      assert.equal(result.steps[0]?.attempts.length, 2);
      assert.equal(result.steps[1]?.status, STEP_STATUS.SKIPPED);
      assert.equal(t.reporter.reports.length, 1);
      assert.equal(t.reporter.reports[0]?.context.step, 'x');
      assert.equal(result.reportEventId, 'event-1');
      assert.equal(t.reporter.flushes, 1);
      assert.deepEqual(t.runs.errors.map((e) => e.final), [false, true]);
    });

    it('does not retry a PermanentError or an error flagged retryable: false', async () => {
      const p = await oneStep({ command: permanent }).scrapme.run();
      const f = await oneStep({ command: flaky(100, () => Object.assign(new Error('401'), { retryable: false })) }).scrapme.run();

      assert.equal(p.steps[0]?.attempts.length, 1);
      assert.equal(p.error?.name, 'PermanentError');
      assert.equal(f.steps[0]?.attempts.length, 1);
    });

    it('takes retries from the command when the step does not set them', async () => {
      const state = await oneStep({ command: new FunctionCommand('max', (_: unknown, ctx: CommandContext) => ctx.maxAttempts, { retries: 4 }) }).scrapme.runOrThrow();

      assert.equal(state.x, 5);
    });
  });

  describe('timeouts and cancellation', () => {
    it('fails a hanging attempt with CommandTimeoutError', async () => {
      const result = await oneStep({ command: new FunctionCommand('hang', () => new Promise<never>(() => undefined)), timeoutMs: 20, retries: 1 }).scrapme.run();

      assert.deepEqual(result.steps[0]?.attempts.map((a) => a.outcome), [ATTEMPT_OUTCOME.TIMEOUT, ATTEMPT_OUTCOME.TIMEOUT]);
      assert.ok(result.cause instanceof CommandTimeoutError);
    });

    it('stops at once when the run signal aborts and does not retry', async () => {
      const slow = new FunctionCommand('slow', (_: unknown, ctx: CommandContext) => new Promise((_, reject) => ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason))));
      const ac = new AbortController();
      setTimeout(() => ac.abort(new Error('user')), 10);

      const result = await oneStep({ command: slow, timeoutMs: 5000, retries: 3 }).scrapme.run({}, { signal: ac.signal });

      assert.ok(result.cause instanceof FlowCancelledError);
      assert.equal(result.steps[0]?.attempts.length, 1);
    });
  });

  describe('runs', () => {
    it('stores the run when it starts and when it ends, with tags, input and outputs', async () => {
      const t = scrapmeFor({ name: 'stored', tags: { team: 'data' }, params: { n: { type: VALUE_TYPE.NUMBER } }, steps: [{ key: 'double', command: double }] });

      const result = await t.scrapme.run({ n: 21 }, { runId: 'run-1' });

      assert.deepEqual(t.runs.events, ['started:run-1', 'finished:run-1:' + RUN_STATUS.SUCCEEDED]);
      const doc = t.runs.only();
      assert.equal(doc._id, 'run:run-1');
      assert.deepEqual(doc.tags, { team: 'data' });
      assert.deepEqual(doc.input, { n: 21 });
      assert.equal(doc.steps[0]?.output, 42);
      assert.equal(doc.steps[0]?.command, 'double');
      assert.equal(result.runId, 'run-1');
    });

    it('cuts long strings in stored outputs (HTML)', async () => {
      const t = oneStep({ command: new FunctionCommand('long', () => 'x'.repeat(10_000)) });

      await t.scrapme.run();

      const stored = String(t.runs.only().steps[0]?.output);
      assert.ok(stored.length < 3_000);
      assert.ok(stored.endsWith('(+8000 chars)'));
    });

    it('fails the step without retrying when its input refers to a missing value or its function throws', async () => {
      const missing = scrapmeFor({ name: 'missing', params: { n: { type: VALUE_TYPE.NUMBER } }, steps: [{ key: 'a', command: double }, { key: 'b', command: GreetCommand, input: { name: { from: 'a.name' } } }] });
      const throwing = scrapmeFor({ name: 'throwing', steps: [{ key: 'a', command: GreetCommand, input: { name: (s) => s.nope.name } }] });

      const m = await missing.scrapme.run({ n: 1 });
      const t = await throwing.scrapme.run();

      assert.equal(m.steps[1]?.attempts.length, 1);
      assert.equal(m.error?.code, ERROR_CODE.MISSING_VALUE);
      assert.equal(t.steps[0]?.attempts.length, 1);
      assert.equal(t.error?.name, 'TypeError');
      assert.equal(missing.reporter.reports.length, 1);
    });

    it('runOrThrow throws FlowFailedError with the step error as cause', async () => {
      await assert.rejects(oneStep({ command: permanent }).scrapme.runOrThrow(), (err: unknown) => {
        assert.ok(err instanceof FlowFailedError);
        assert.equal(err.step, 'x');
        assert.ok(err.cause instanceof PermanentError);
        return true;
      });
    });
  });
});
