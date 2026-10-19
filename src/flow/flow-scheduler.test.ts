import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validate as isUuid, version as uuidVersion } from 'uuid';
import { TestScrapme } from '../testing/test-scrapme.ts';
import { FlowInputError } from './flow-errors.ts';
import { Flow, FunctionCommand } from './flow.ts';
import { RUN_STATUS, STEP_STATUS } from './flow.models.ts';

const flow = new Flow({
  name: 'sched',
  retries: 5,
  timeoutSeconds: 120,
  params: { url: { required: true } },
  steps: [{ key: 'a', command: new FunctionCommand('a', () => 1) }, { key: 'b', command: new FunctionCommand('b', () => 2) }],
});

describe('FlowScheduler (scrapme.flow)', () => {
  it('writes a queued run with every step pending and queues one job with the flow settings', async () => {
    const t = await TestScrapme.create({ services: { queue: { retryDelaySeconds: 7 } } });

    const runId = await t.scrapme.flow(flow, { url: 'https://x.test' });

    assert.ok(isUuid(runId) && uuidVersion(runId) === 7, 'UUIDv7: run ids sort by time');
    const run = await t.scrapme.getRun(runId);
    assert.equal(run?.status, RUN_STATUS.QUEUED);
    assert.deepEqual(run?.steps.map((s) => [s.key, s.status]), [['a', STEP_STATUS.PENDING], ['b', STEP_STATUS.PENDING]]);
    assert.equal(run?.maxFlowAttempts, 6);
    assert.equal(t.queue.scheduled[0]?.queue, 'scrapme_sched');
    assert.deepEqual(t.queue.scheduled[0]?.options, { id: runId, retryLimit: 5, retryDelaySeconds: 7, retryBackoff: true, expireInSeconds: 120 });
  });

  it('refuses an input that does not fit the params, queueing nothing', async () => {
    const t = await TestScrapme.create();

    await assert.rejects(t.scrapme.flow(flow, {}), FlowInputError);
    assert.equal(t.queue.scheduled.length, 0);
  });

  it('takes a given run id once', async () => {
    const t = await TestScrapme.create();
    const runId = '0192f5a0-0000-7000-8000-000000000001';

    assert.equal(await t.scrapme.flow(flow, { url: 'u' }, { runId }), runId);
    await assert.rejects(t.scrapme.flow(flow, { url: 'u' }, { runId }), /exists already/);
    await assert.rejects(t.scrapme.flow(flow, { url: 'u' }, { runId: 'not-a-uuid' }), /must be a UUID/);
  });
});
