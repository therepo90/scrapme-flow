import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ATTEMPT_OUTCOME, RUN_STATUS } from '../../src/index.ts';
import { createTestScrapme } from '../../src/testing/test-scrapme.ts';
import { RetryDemoModule } from './retry-demo.module.ts';
import { SlowEnrichCommand } from './retry-demo.commands.ts';

/** retry-demo.flow.xml with its real commands; the slow command's first attempt is made short for the test. */
describe('retry-demo.flow.xml', () => {
  const setup = async () => {
    const t = createTestScrapme({
      commands: RetryDemoModule.COMMANDS,
      configure: (c) => {
        RetryDemoModule.register(c);
        // the demo's 300 ms timeout and 100-200 ms delays are for humans watching; keep the test fast
        c.rebindSync(SlowEnrichCommand).toConstantValue(Object.assign(new SlowEnrichCommand(), { options: { timeoutMs: 20, retries: 2, retryDelayMs: 1 } }));
      },
    });
    return { t, flow: await t.scrapme.flow(RetryDemoModule.FLOW_FILE) };
  };

  it('recovers from the flaky and the slow step', async () => {
    const { t, flow } = await setup();

    const result = await t.scrapme.run<{ summary: string }>(flow, { symbol: 'DOM' });

    assert.equal(result.status, RUN_STATUS.SUCCEEDED);
    assert.equal(result.state.summary, 'DOM: 151.84 PLN');
    assert.deepEqual(result.steps[1]?.attempts.map((a) => a.outcome), [ATTEMPT_OUTCOME.TIMEOUT, ATTEMPT_OUTCOME.SUCCEEDED]);
    assert.equal(result.steps[0]?.attempts.length, 3);
  });

  it('with fail=true fails at the last step and reports it once', async () => {
    const { t, flow } = await setup();

    const result = await t.scrapme.run(flow, { symbol: 'DOM', fail: true });

    assert.equal(result.status, RUN_STATUS.FAILED);
    assert.equal(result.steps.at(-1)?.attempts.length, 3);
    assert.equal(t.reporter.reports.length, 1);
  });
});
