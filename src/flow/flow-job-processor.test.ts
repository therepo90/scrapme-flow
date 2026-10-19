import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Container, inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import { TestScrapme } from '../testing/test-scrapme.ts';
import type { FlowJobProcessor } from './flow-job-processor.ts';
import { PermanentError } from './flow-errors.ts';
import { Flow, FunctionCommand } from './flow.ts';
import { ATTEMPT_OUTCOME, ERROR_CODE, RUN_STATUS, STEP_STATUS, VALUE_TYPE, type Command, type CommandContext } from './flow.models.ts';

/** Counts calls per step. */
class Calls {
  public readonly byStep: Record<string, number> = {};

  public count(step: string): number {
    this.byStep[step] = (this.byStep[step] ?? 0) + 1;
    return this.byStep[step]!;
  }
}

/** Fails while the flow is on its first attempt (all its command retries), works from the second flow attempt on. */
function failsOnFirstFlowAttempt(calls: Calls) {
  return new FunctionCommand('unstable', (input: { n: number }, ctx: CommandContext) => {
    calls.count('unstable');
    if (ctx.flowAttempt === 1) throw new Error('service down (attempt ' + ctx.attempt + ')');
    return input.n * 10;
  });
}

const flowWith = (calls: Calls, unstable: Command, flowRetries = 2) =>
  new Flow({
    name: 'three-steps',
    retries: flowRetries,
    params: { n: { type: VALUE_TYPE.NUMBER } },
    steps: [
      { key: 'prepare', command: new FunctionCommand('prepare', (s: { n: number }) => (calls.count('prepare'), { n: s.n + 1 })) },
      { key: 'unstable', command: unstable, retries: 1, retryDelayMs: 1, inputFrom: 'prepare' },
      { key: 'finish', command: new FunctionCommand('finish', (s: { unstable: number }) => (calls.count('finish'), 'result ' + s.unstable)) },
    ],
  });

describe('FlowJobProcessor', () => {
  describe('process', () => {
    it('runs the steps in order, each with the state so far, and stores every output', async () => {
      const calls = new Calls();
      const t = await TestScrapme.create();

      const run = await t.run(flowWith(calls, new FunctionCommand('times10', (s: { n: number }) => s.n * 10)), { n: 1 });

      assert.equal(run.status, RUN_STATUS.SUCCEEDED);
      assert.deepEqual(run.steps.map((s) => [s.key, s.status, s.output]), [
        ['prepare', STEP_STATUS.SUCCEEDED, { n: 2 }],
        ['unstable', STEP_STATUS.SUCCEEDED, 20],
        ['finish', STEP_STATUS.SUCCEEDED, 'result 20'],
      ]);
      assert.equal(run.currentStep, null);
      assert.ok(run.durationMs !== undefined);
    });

    it('runs the whole flow again when pg-boss retries a failed attempt', async () => {
      const calls = new Calls();
      const t = await TestScrapme.create();

      const run = await t.run(flowWith(calls, failsOnFirstFlowAttempt(calls)), { n: 1 });

      assert.equal(run.status, RUN_STATUS.SUCCEEDED);
      assert.deepEqual(calls.byStep, { prepare: 2, unstable: 3, finish: 1 }, 'attempt 1: prepare, unstable 2x (retries: 1); attempt 2: everything');
      assert.deepEqual(run.flowAttempts.map((a) => [a.attempt, a.outcome]), [
        [1, ATTEMPT_OUTCOME.FAILED],
        [2, ATTEMPT_OUTCOME.SUCCEEDED],
      ]);
      const unstable = run.steps.find((s) => s.key === 'unstable')!;
      assert.deepEqual(unstable.attempts.map((a) => [a.flowAttempt, a.attempt, a.outcome]), [
        [1, 1, ATTEMPT_OUTCOME.FAILED],
        [1, 2, ATTEMPT_OUTCOME.FAILED],
        [2, 1, ATTEMPT_OUTCOME.SUCCEEDED],
      ]);
      assert.equal(unstable.error, undefined, 'the new attempt starts the step clean');
      assert.equal(t.reporter.reports.length, 0, 'recovered: nothing reported');
    });

    it('fails the run when the flow attempts are used up, reporting once', async () => {
      const calls = new Calls();
      const alwaysDown = new FunctionCommand('down', () => (calls.count('unstable'), Promise.reject(new Error('still down'))));
      const t = await TestScrapme.create();

      const run = await t.run(flowWith(calls, alwaysDown, 1), { n: 1 });

      assert.equal(run.status, RUN_STATUS.FAILED);
      assert.equal(run.flowAttempts.length, 2);
      assert.equal(run.error?.step, 'unstable');
      assert.equal(run.error?.message, 'still down');
      assert.equal(t.queue.failed.length, 1);
      assert.equal(t.reporter.reports.length, 1);
      assert.equal(run.steps.find((s) => s.key === 'unstable')?.status, STEP_STATUS.FAILED);
      assert.equal(run.steps.find((s) => s.key === 'finish')?.status, STEP_STATUS.PENDING);
    });

    it('does not run the flow again after a permanent error', async () => {
      const calls = new Calls();
      const permanent = new FunctionCommand('bad', () => Promise.reject(new PermanentError('page has no table')));
      const t = await TestScrapme.create();

      const run = await t.run(flowWith(calls, permanent, 3), { n: 1 });

      assert.equal(run.status, RUN_STATUS.FAILED);
      assert.equal(run.flowAttempts.length, 1);
      assert.equal(run.steps[1]?.attempts.length, 1, 'no command retry either');
      assert.equal(t.queue.attempts.length, 1, 'the job itself completed - pg-boss does not retry it');
      assert.equal(t.reporter.reports.length, 1);
    });

    it('fails a step at once (no command retry) when its input refers to a missing value', async () => {
      const flow = new Flow({ name: 'missing', retries: 0, steps: [{ key: 'a', command: new FunctionCommand('a', () => ({})) }, { key: 'b', command: new FunctionCommand('b', () => 1), input: { x: { from: 'a.nope' } } }] });
      const t = await TestScrapme.create();

      const run = await t.run(flow);

      assert.equal(run.status, RUN_STATUS.FAILED);
      assert.equal(run.error?.code, ERROR_CODE.MISSING_VALUE);
      assert.equal(run.steps[1]?.attempts.length, 1);
    });

    it('creates commands with services from the app container', async () => {
      @injectable()
      class Greeting {
        public readonly text: string = 'Hello';
      }
      @injectable()
      class GreetCommand implements Command<{ name: string }, string> {
        public constructor(@inject(Greeting) private readonly greeting: Greeting) {}
        public async execute(input: { name: string }): Promise<string> {
          return this.greeting.text + ', ' + input.name;
        }
      }
      const app = new Container();
      app.bind(Greeting).toConstantValue({ text: 'Hi' });
      const flow = new Flow({ name: 'greet', params: { name: {} }, steps: [{ command: GreetCommand }] });
      const t = await TestScrapme.create({ container: app });

      const run = await t.run(flow, { name: 'Ada' });

      assert.equal(run.status, RUN_STATUS.SUCCEEDED);
      assert.equal(run.steps[0]?.output, 'Hi, Ada');
    });

    it('ignores a job of a run that is finished already (e.g. delivered twice)', async () => {
      const calls = new Calls();
      const flow = flowWith(calls, new FunctionCommand('ok', () => 1));
      const t = await TestScrapme.create();
      const run = await t.run(flow, { n: 1 });
      const processor = t.scrapme.container.get<FlowJobProcessor>(TYPES.FlowJobProcessor);

      await processor.process(flow, { id: run.runId, data: { runId: run.runId }, retryCount: 0, retryLimit: 2, signal: new AbortController().signal });

      assert.equal(calls.byStep.prepare, 1);
    });
  });
});
