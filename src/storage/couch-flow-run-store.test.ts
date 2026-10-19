import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RUN_STATUS } from '../flow/flow.models.ts';
import { Logger } from '../logging/logger.ts';
import { LOG_LEVEL } from '../logging/logger.models.ts';
import { InMemoryCouch, RecordingLogSink } from '../testing/fakes.ts';
import { TestConfig } from '../testing/test-config.ts';
import { CouchFlowRunStore } from './couch-flow-run-store.ts';
import { DOC_TYPE, type FlowErrorDoc, type FlowRunDoc } from './storage.models.ts';

const run: FlowRunDoc = {
  _id: 'run:r1',
  type: DOC_TYPE.FLOW_RUN,
  runId: 'r1',
  flow: 'f',
  status: RUN_STATUS.RUNNING,
  tags: {},
  input: {},
  steps: [],
  startedAt: '2026-10-19T10:00:00.000Z',
};
const error: FlowErrorDoc = {
  _id: 'error:r1:s:1',
  type: DOC_TYPE.FLOW_ERROR,
  runId: 'r1',
  flow: 'f',
  step: 's',
  command: 'C',
  attempt: 1,
  maxAttempts: 2,
  final: false,
  error: { name: 'Error', message: 'x', retryable: true },
  input: null,
  at: '2026-10-19T10:00:01.000Z',
};

describe('CouchFlowRunStore', () => {
  const setup = () => {
    const couch = new InMemoryCouch();
    const sink = new RecordingLogSink();
    const store = new CouchFlowRunStore(TestConfig.create({ COUCHDB_RUNS_DB: 'runs' }), couch, new Logger(LOG_LEVEL.INFO, {}, sink));
    return { couch, sink, store, db: couch.database('runs') };
  };

  it('stores the run when it starts and replaces it when it ends', async () => {
    const { store, db } = setup();

    await store.runStarted(run);
    await store.runFinished({ ...run, status: RUN_STATUS.SUCCEEDED });

    assert.equal(db.docs.get('run:r1')?.status, RUN_STATUS.SUCCEEDED);
    assert.equal(db.docs.get('run:r1')?._rev, '2-mem');
  });

  it('stores every failed attempt once (creating the same id again is a no-op)', async () => {
    const { store, db } = setup();

    await store.attemptFailed(error);
    await store.attemptFailed(error);

    assert.equal(db.docs.size, 1);
  });

  it('never throws when CouchDB is down: it logs a warning and the flow goes on', async () => {
    const { store, db, sink } = setup();
    db.failNext = 3;

    await store.runStarted(run);
    await store.attemptFailed(error);

    assert.equal(sink.stderr.length, 2);
    assert.ok(String(sink.stderr[0]?.msg).includes('could not save run'));
  });
});
