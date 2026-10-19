import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RecordingLogSink } from '../testing/fakes.ts';
import { Logger } from './logger.ts';
import { LINE_LEVEL, LOG_LEVEL } from './logger.models.ts';

describe('Logger', () => {
  it('writes JSON lines with level, message and fields; warn/error to the error stream', () => {
    const sink = new RecordingLogSink();
    const log = new Logger(LOG_LEVEL.DEBUG, { app: 'test' }, sink);

    log.info('hello', { n: 1 });
    log.error('boom');

    assert.deepEqual({ ...sink.stdout[0], t: undefined }, { t: undefined, level: LINE_LEVEL.INFO, msg: 'hello', app: 'test', n: 1 });
    assert.equal(sink.stderr[0]?.level, LINE_LEVEL.ERROR);
  });

  it('skips lines below the threshold, silent writes nothing', () => {
    const sink = new RecordingLogSink();

    new Logger(LOG_LEVEL.WARN, {}, sink).info('hidden');
    new Logger(LOG_LEVEL.SILENT, {}, sink).error('hidden too');

    assert.equal(sink.all.length, 0);
  });

  it('adds the fields of child loggers and serialises errors', () => {
    const sink = new RecordingLogSink();
    const child = new Logger(LOG_LEVEL.INFO, { app: 'a' }, sink).child({ runId: 'r1' });

    child.warn('failed', { error: Object.assign(new Error('x'), { code: 'E1' }), skipped: undefined });

    const line = sink.stderr[0]!;
    assert.equal(line.runId, 'r1');
    assert.deepEqual({ ...(line.error as object), stack: undefined }, { name: 'Error', message: 'x', code: 'E1', stack: undefined });
    assert.equal('skipped' in line, false);
  });
});
