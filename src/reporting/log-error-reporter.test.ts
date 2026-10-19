import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Logger } from '../logging/logger.ts';
import { LINE_LEVEL, LOG_LEVEL } from '../logging/logger.models.ts';
import { RecordingLogSink } from '../testing/fakes.ts';
import { LogErrorReporter } from './log-error-reporter.ts';

describe('LogErrorReporter', () => {
  it('logs the final error with its context and returns no event id', async () => {
    const sink = new RecordingLogSink();
    const reporter = new LogErrorReporter(new Logger(LOG_LEVEL.INFO, {}, sink));

    const id = reporter.report(new Error('boom'), { flow: 'f', step: 's', command: 'C', runId: 'r', attempt: 1, maxAttempts: 1 });

    assert.equal(id, '');
    assert.equal(sink.stderr[0]?.level, LINE_LEVEL.ERROR);
    assert.equal(sink.stderr[0]?.step, 's');
    assert.equal(await reporter.flush(), true);
  });
});
