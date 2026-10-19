import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Logger } from '../logging/logger.ts';
import { LINE_LEVEL, LOG_LEVEL } from '../logging/logger.models.ts';
import { PermanentError } from '../flow/flow-errors.ts';
import { FakeLighty } from '../testing/fake-lighty.ts';
import { TestConfig } from '../testing/test-config.ts';
import { LightyErrorReporter } from './lighty-error-reporter.ts';

const CONTEXT = { flow: 'report-me', step: 'boom', command: 'Boom', runId: 'run-1', attempt: 2, maxAttempts: 2, input: { url: 'u' }, tags: { team: 'data' } };

/** The real lighty-errors-client against a fake LightyErrors ingest endpoint. */
describe('LightyErrorReporter', () => {
  const lighty = new FakeLighty();
  let dsn: string;

  before(async () => {
    dsn = await lighty.start();
  });

  after(async () => {
    await lighty.stop();
  });

  beforeEach(() => {
    lighty.batches.length = 0;
  });

  const reporter = () => new LightyErrorReporter(TestConfig.create({ LIGHTY_DSN: dsn }), new Logger(LOG_LEVEL.SILENT));

  describe('report + flush', () => {
    it('sends one event tagged with flow, step and command, with the run log as breadcrumbs', async () => {
      const r = reporter();
      r.log('step ok succeeded', { runId: 'run-1' });
      r.log('step boom attempt 1/2 failed, retrying', {}, LINE_LEVEL.WARN);

      const eventId = r.report(new PermanentError('page has no table', { code: 'CUSTOM' }), CONTEXT);
      const delivered = await r.flush();
      await r.close();

      assert.ok(eventId);
      assert.equal(delivered, true);
      assert.equal(lighty.batches[0]?.path, '/api/projects/scrapme-test/events/batch');
      assert.equal(lighty.batches[0]?.key, 'project-key');
      const [event] = lighty.events;
      assert.equal(event?.exception?.type, 'PermanentError');
      assert.deepEqual({ flow: event?.tags?.flow, step: event?.tags?.step, command: event?.tags?.command, team: event?.tags?.team }, { flow: 'report-me', step: 'boom', command: 'Boom', team: 'data' });
      assert.equal(event?.extra?.runId, 'run-1');
      assert.ok(event?.logs?.some((l) => l.message === 'step ok succeeded'));
      assert.ok(event?.logs?.some((l) => l.level === 'warning'), 'warn is sent as lighty "warning"');
    });
  });

  describe('flush', () => {
    it('has nothing to do before the first report', async () => {
      assert.equal(await reporter().flush(), true);
      assert.equal(lighty.batches.length, 0);
    });
  });
});
