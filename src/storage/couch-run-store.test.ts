import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RUN_STATUS } from '../flow/flow.models.ts';
import { InMemoryCouch } from '../testing/fakes.ts';
import { TestConfig } from '../testing/test-config.ts';
import { CouchRunStore } from './couch-run-store.ts';
import { RunDocIds } from './run-doc-ids.ts';
import { DOC_TYPE, type FlowRunDoc } from './storage.models.ts';

const run = (runId: string): FlowRunDoc => ({
  _id: RunDocIds.run(runId),
  type: DOC_TYPE.FLOW_RUN,
  runId,
  flow: 'f',
  status: RUN_STATUS.QUEUED,
  tags: {},
  input: {},
  steps: [],
  currentStep: null,
  flowAttempts: [],
  maxFlowAttempts: 1,
  createdAt: '2026-10-19T10:00:00.000Z',
  updatedAt: '2026-10-19T10:00:00.000Z',
});

describe('CouchRunStore', () => {
  const setup = () => {
    const couch = new InMemoryCouch();
    return { couch, store: new CouchRunStore(TestConfig.couch({ runsDb: 'runs' }), couch), db: couch.database('runs') };
  };

  it('creates, reads and updates a run (updatedAt set on every update)', async () => {
    const { store } = setup();
    await store.create(run('r1'));

    const updated = await store.update('r1', (d) => void (d.status = RUN_STATUS.RUNNING));

    assert.equal(updated.status, RUN_STATUS.RUNNING);
    assert.notEqual(updated.updatedAt, '2026-10-19T10:00:00.000Z');
    assert.equal((await store.get('r1'))?.status, RUN_STATUS.RUNNING);
  });

  it('refuses to update a run that does not exist', async () => {
    await assert.rejects(setup().store.update('nope', () => undefined), /not found/);
  });

  it('skips run documents written by an older scrapme (another shape) instead of failing on them', async () => {
    const { store, db } = setup();
    await store.create(run('01b-new'));
    await db.upsert({ _id: RunDocIds.run('01a-old'), runId: '01a-old', status: 'succeeded', steps: [{ key: 'a', attempts: [] }] });

    assert.deepEqual((await store.list(10)).map((r) => r.runId), ['01b-new']);
    assert.equal(await store.get('01a-old'), null);
    assert.equal((await store.get('01b-new'))?.runId, '01b-new');
  });

  it('lists runs newest first (run ids sort by time)', async () => {
    const { store } = setup();
    for (const id of ['01a-old', '01b-mid', '01c-new']) await store.create(run(id));

    assert.deepEqual((await store.list(2)).map((r) => r.runId), ['01c-new', '01b-mid']);
  });

  it('throws when CouchDB fails (a flow must not go on without its record)', async () => {
    const { store, db } = setup();
    db.failNext = 1;

    await assert.rejects(store.create(run('r1')), /CouchDB down/);
  });
});
