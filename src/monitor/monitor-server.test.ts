import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Flow, FunctionCommand } from '../flow/flow.ts';
import { RUN_STATUS, STEP_STATUS } from '../flow/flow.models.ts';
import type { FlowRunDoc } from '../storage/storage.models.ts';
import { TestScrapme } from '../testing/test-scrapme.ts';
import type { Overview, RunSummary } from './monitor.models.ts';

const ok = new Flow({ name: 'ok', description: 'works', retries: 2, steps: [{ key: 'a', command: new FunctionCommand('a', () => 1), retries: 4 }] });
const bad = new Flow({ name: 'bad', retries: 0, steps: [{ key: 'b', command: new FunctionCommand('b', () => Promise.reject(new Error('boom'))), retries: 0 }] });

/** MonitorServer + MonitorApi over HTTP, with runs made by a TestScrapme. */
describe('MonitorServer', () => {
  let t: TestScrapme;
  let base: string;
  let okRun: string;

  before(async () => {
    t = await TestScrapme.create({ services: { monitor: { port: 0 } } });
    base = t.scrapme.monitorUrl!;
    okRun = (await t.run(ok)).runId;
    await t.run(bad);
  });

  after(async () => {
    await t.scrapme.stop();
  });

  const get = async <T>(path: string): Promise<{ status: number; body: T }> => {
    const res = await fetch(base + path);
    return { status: res.status, body: (await res.json()) as T };
  };

  it('lists runs newest first with their steps', async () => {
    const { body } = await get<RunSummary[]>('/api/runs');

    assert.deepEqual(body.map((r) => [r.flow, r.status]), [['bad', RUN_STATUS.FAILED], ['ok', RUN_STATUS.SUCCEEDED]]);
    assert.deepEqual(body[1]?.steps, [{ key: 'a', status: STEP_STATUS.SUCCEEDED, attempts: 1 }]);
    assert.equal(body[0]?.error, 'boom');
  });

  it('filters runs by flow and status', async () => {
    assert.deepEqual((await get<RunSummary[]>('/api/runs?flow=ok')).body.map((r) => r.flow), ['ok']);
    assert.deepEqual((await get<RunSummary[]>('/api/runs?status=' + RUN_STATUS.FAILED)).body.map((r) => r.flow), ['bad']);
  });

  it('returns one run with every attempt, or 404', async () => {
    const { body } = await get<FlowRunDoc>('/api/runs/' + okRun);

    assert.equal(body.runId, okRun);
    assert.equal(body.flowAttempts.length, 1);
    assert.equal((await get('/api/runs/nope')).status, 404);
  });

  it('counts runs by status and names the flows that have runs', async () => {
    const { body } = await get<Overview>('/api/overview');

    assert.equal(body.counts[RUN_STATUS.SUCCEEDED], 1);
    assert.equal(body.counts[RUN_STATUS.FAILED], 1);
    assert.deepEqual(body.flows, ['bad', 'ok']);
  });

  it('is read-only and answers unknown endpoints with 404', async () => {
    assert.equal((await fetch(base + '/api/runs', { method: 'POST' })).status, 405);
    assert.equal((await get('/api/nope')).status, 404);
  });

  it('serves the dashboard page (or says how to build it)', async () => {
    const res = await fetch(base + '/');

    assert.equal(res.status, 200);
    assert.ok((res.headers.get('content-type') ?? '').startsWith('text/html'));
  });
});
