import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { inject, injectable } from 'inversify';
import { createTestScrapme, type TestScrapme } from '../testing/test-scrapme.ts';
import { CommandTimeoutError, FlowCancelledError, FlowDefinitionError, FlowFailedError, FlowInputError, PermanentError } from './flow-errors.ts';
import { Commands } from './flow.ts';
import { ATTEMPT_OUTCOME, ERROR_CODE, RUN_STATUS, STEP_STATUS, type Command, type CommandContext, type CommandMap } from './flow.models.ts';

const GREETING = Symbol.for('test.Greeting');

/** A command with an injected dependency. */
@injectable()
class GreetCommand implements Command<{ name: string }, string> {
  public constructor(@inject(GREETING) private readonly greeting: string) {}

  public async execute(input: { name: string }): Promise<string> {
    return `${this.greeting}, ${input.name}`;
  }
}

/** Fails `failures` times, then returns the attempt number. */
function flaky(failures: number, error: () => Error = () => new Error('temporary')): Command<unknown, number> {
  return Commands.from('flaky', (_input: unknown, ctx: CommandContext) => {
    if (ctx.attempt <= failures) throw error();
    return ctx.attempt;
  });
}

const seen: unknown[] = [];
const COMMANDS: CommandMap = {
  Greet: GreetCommand,
  Inc: Commands.from('inc', (s: { a: number }) => s.a + 1),
  Sum: Commands.from('sum', (s: { a: number; b: number }) => (seen.push(structuredClone(s)), s.a + s.b)),
  Flaky2: flaky(2),
  FlakyForever: flaky(100),
  Permanent: flaky(100, () => new PermanentError('bad input')),
  NotRetryable: flaky(100, () => Object.assign(new Error('401'), { retryable: false })),
  MaxAttempts: Commands.from('max', (_: unknown, ctx: CommandContext) => ctx.maxAttempts, { retries: 4 }),
  Hang: Commands.from('hang', () => new Promise<never>(() => undefined)),
  Slow: Commands.from('slow', (_: unknown, ctx: CommandContext) => new Promise((_, reject) => ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason)))),
  Double: Commands.from('double', (s: { n: number }) => s.n * 2),
  Long: Commands.from('long', () => 'x'.repeat(10_000)),
  Never: Commands.from('never', () => 'never'),
};

describe('FlowRunner', () => {
  let t: TestScrapme;
  const flow = (xml: string) => t.scrapme.flowFromXml(xml);

  beforeEach(() => {
    seen.length = 0;
    t = createTestScrapme({ commands: COMMANDS, configure: (c) => c.bind(GREETING).toConstantValue('Hello') });
  });

  describe('state', () => {
    it('gives a step without <input> everything produced before it and stores its output under the step key', async () => {
      const f = flow('<flow name="acc"><param name="a" type="number"/><step key="b" command="Inc"/><step key="c" command="Sum"/></flow>');

      const result = await t.scrapme.run(f, { a: 1 });

      assert.equal(result.status, RUN_STATUS.SUCCEEDED);
      assert.deepEqual(seen, [{ a: 1, b: 2 }]);
      assert.deepEqual(result.state, { a: 1, b: 2, c: 3 });
    });

    it('builds the input from the <input> fields', async () => {
      const f = flow(`<flow name="input"><param name="first"/><param name="last"/>
        <step key="greeting" command="Greet"><input><field name="name" template="{first} {last}"/></input></step></flow>`);

      const state = await t.scrapme.runOrThrow(f, { first: 'Ada', last: 'Lovelace' });

      assert.equal(state.greeting, 'Hello, Ada Lovelace');
    });

    it('resolves command classes from the container with their dependencies', async () => {
      const f = flow('<flow name="di"><param name="name"/><step key="greeting" command="Greet"/></flow>');

      assert.equal((await t.scrapme.runOrThrow(f, { name: 'Bob' })).greeting, 'Hello, Bob');
    });

    it('fills in param defaults', async () => {
      const f = flow('<flow name="defaults"><param name="n" type="number" default="21"/><step key="x" command="Double"/></flow>');

      assert.equal((await t.scrapme.runOrThrow(f, {})).x, 42);
    });
  });

  describe('before the run', () => {
    it('refuses an input without a required param, storing nothing', async () => {
      const f = flow('<flow name="p"><param name="url" required="true"/><step key="x" command="Never"/></flow>');

      await assert.rejects(t.scrapme.run(f, {}), FlowInputError);
      assert.equal(t.runs.runs.size, 0);
    });

    it('refuses a flow with an unknown command (registered commands can change after loading)', async () => {
      const f = flow('<flow name="p"><step key="x" command="Never"/></flow>');
      const other = createTestScrapme();

      await assert.rejects(other.scrapme.run(f, {}), (err: unknown) => err instanceof FlowDefinitionError && err.code === ERROR_CODE.UNKNOWN_COMMAND);
    });
  });

  describe('retries', () => {
    it('retries a failing step and succeeds', async () => {
      const result = await t.scrapme.run(flow('<flow name="retry"><step key="x" command="Flaky2"/></flow>'), {});

      assert.equal(result.status, RUN_STATUS.SUCCEEDED);
      assert.equal(result.state.x, 3);
      assert.deepEqual(result.steps[0]?.attempts.map((a) => a.outcome), [ATTEMPT_OUTCOME.FAILED, ATTEMPT_OUTCOME.FAILED, ATTEMPT_OUTCOME.SUCCEEDED]);
    });

    it('stores every failed attempt but reports nothing when the step recovers', async () => {
      await t.scrapme.run(flow('<flow name="retry"><step key="x" command="Flaky2"/></flow>'), {});

      assert.deepEqual(
        t.runs.errors.map((e) => [e._id.split(':').slice(2).join(':'), e.final]),
        [
          ['x:1', false],
          ['x:2', false],
        ],
      );
      assert.equal(t.reporter.reports.length, 0);
    });

    it('gives up after retries + 1 attempts, reports once and skips the rest', async () => {
      const result = await t.scrapme.run(flow('<flow name="fail"><step key="x" command="FlakyForever" retries="1"/><step key="y" command="Never"/></flow>'), {});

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
      const permanent = await t.scrapme.run(flow('<flow name="p"><step key="x" command="Permanent"/></flow>'), {});
      const flagged = await t.scrapme.run(flow('<flow name="f"><step key="x" command="NotRetryable"/></flow>'), {});

      assert.equal(permanent.steps[0]?.attempts.length, 1);
      assert.equal(permanent.error?.name, 'PermanentError');
      assert.equal(flagged.steps[0]?.attempts.length, 1);
    });

    it('takes retries from the command when the step does not set them', async () => {
      const state = await t.scrapme.runOrThrow(flow('<flow name="opts"><step key="x" command="MaxAttempts"/></flow>'), {});

      assert.equal(state.x, 5);
    });
  });

  describe('timeouts and cancellation', () => {
    it('fails a hanging attempt with CommandTimeoutError', async () => {
      const result = await t.scrapme.run(flow('<flow name="t"><step key="x" command="Hang" timeoutMs="20" retries="1"/></flow>'), {});

      assert.deepEqual(result.steps[0]?.attempts.map((a) => a.outcome), [ATTEMPT_OUTCOME.TIMEOUT, ATTEMPT_OUTCOME.TIMEOUT]);
      assert.ok(result.cause instanceof CommandTimeoutError);
    });

    it('stops at once when the run signal aborts and does not retry', async () => {
      const ac = new AbortController();
      setTimeout(() => ac.abort(new Error('user')), 10);

      const result = await t.scrapme.run(flow('<flow name="c"><step key="x" command="Slow" timeoutMs="5000" retries="3"/></flow>'), {}, { signal: ac.signal });

      assert.equal(result.status, RUN_STATUS.FAILED);
      assert.ok(result.cause instanceof FlowCancelledError);
      assert.equal(result.steps[0]?.attempts.length, 1);
    });
  });

  describe('runs', () => {
    it('stores the run when it starts and when it ends, with tags, input and outputs', async () => {
      const f = flow('<flow name="stored"><tag name="team" value="data"/><param name="n" type="number"/><step key="double" command="Double"/></flow>');

      const result = await t.scrapme.run(f, { n: 21 }, { runId: 'run-1' });

      assert.deepEqual(t.runs.events, ['started:run-1', `finished:run-1:${RUN_STATUS.SUCCEEDED}`]);
      const doc = t.runs.only();
      assert.equal(doc._id, 'run:run-1');
      assert.deepEqual(doc.tags, { team: 'data' });
      assert.deepEqual(doc.input, { n: 21 });
      assert.equal(doc.steps[0]?.output, 42);
      assert.equal(result.runId, 'run-1');
    });

    it('cuts long strings in stored outputs (HTML)', async () => {
      await t.scrapme.run(flow('<flow name="long"><step key="html" command="Long"/></flow>'), {});

      const stored = String(t.runs.only().steps[0]?.output);
      assert.ok(stored.length < 3_000);
      assert.ok(stored.endsWith('(+8000 chars)'));
    });

    it('fails the step without retrying when its input refers to a missing value', async () => {
      const f = flow('<flow name="missing"><step key="a" command="Double"/><step key="b" command="Greet"><input><field name="name" from="a.name"/></input></step></flow>');
      const result = await t.scrapme.run(f, { n: 1 });

      assert.equal(result.status, RUN_STATUS.FAILED);
      assert.equal(result.steps[1]?.attempts.length, 1);
      assert.equal(result.error?.code, ERROR_CODE.MISSING_VALUE);
      assert.equal(t.reporter.reports.length, 1);
    });

    it('runOrThrow throws FlowFailedError with the step error as cause', async () => {
      await assert.rejects(t.scrapme.runOrThrow(flow('<flow name="throws"><step key="x" command="Permanent"/></flow>'), {}), (err: unknown) => {
        assert.ok(err instanceof FlowFailedError);
        assert.equal(err.step, 'x');
        assert.ok(err.cause instanceof PermanentError);
        return true;
      });
    });
  });
});
