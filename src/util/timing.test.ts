import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Timing } from './timing.ts';

describe('Timing.sleep', () => {
  it('resolves after the delay', async () => {
    const started = Date.now();

    await Timing.sleep(5);

    assert.ok(Date.now() - started >= 4);
  });

  it('rejects with the abort reason, also when already aborted', async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(new Error('stop')), 2);

    await assert.rejects(Timing.sleep(5_000, ac.signal), /stop/);
    await assert.rejects(Timing.sleep(5_000, AbortSignal.abort(new Error('early'))), /early/);
  });
});

describe('Timing.withTimeout', () => {
  it('returns the result of work that finishes in time', async () => {
    assert.equal(await Timing.withTimeout(async () => 42, 100, () => new Error('late')), 42);
  });

  it('rejects at the timeout even when the work ignores its signal, and aborts that signal', async () => {
    let signal: AbortSignal | undefined;

    await assert.rejects(
      Timing.withTimeout(
        (s) => {
          signal = s;
          return new Promise(() => undefined);
        },
        10,
        () => new Error('late'),
      ),
      /late/,
    );
    assert.equal(signal?.aborted, true);
  });

  it('rejects with the parent reason when the parent aborts', async () => {
    const parent = new AbortController();
    setTimeout(() => parent.abort(new Error('cancelled')), 2);

    await assert.rejects(Timing.withTimeout(() => new Promise(() => undefined), 5_000, () => new Error('late'), parent.signal), /cancelled/);
  });
});
