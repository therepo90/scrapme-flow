import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermanentError } from '../../src/index.ts';
import { testContext } from '../../src/testing/test-context.ts';
import { Clock, DownstreamCommand, FlakyQuoteCommand, SlowEnrichCommand, SummaryCommand } from './retry-demo.commands.ts';

const clock = { now: () => '2026-10-19T10:00:00.000Z' } as Clock;

describe('FlakyQuoteCommand', () => {
  it('fails on the first two attempts and answers on the third', async () => {
    const command = new FlakyQuoteCommand(clock);

    await assert.rejects(command.execute({ symbol: 'DOM' }, testContext({ attempt: 2 })), /busy/);
    assert.deepEqual(await command.execute({ symbol: 'DOM' }, testContext({ attempt: 3 })), { symbol: 'DOM', price: FlakyQuoteCommand.PRICE, at: '2026-10-19T10:00:00.000Z' });
  });
});

describe('SlowEnrichCommand', () => {
  it('adds VAT on a later attempt', async () => {
    const out = await new SlowEnrichCommand().execute({ quote: { symbol: 'DOM', price: 100, at: '' } }, testContext({ attempt: 2 }));

    assert.deepEqual(out, { priceWithTax: 123 });
  });

  it('stops hanging when its signal aborts', async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(new Error('timeout')), 5);

    await assert.rejects(new SlowEnrichCommand().execute({ quote: { symbol: 'DOM', price: 1, at: '' } }, testContext({ attempt: 1, signal: ac.signal })), /timeout/);
  });
});

describe('SummaryCommand', () => {
  it('formats symbol and price', async () => {
    assert.equal(await new SummaryCommand().execute({ symbol: 'DOM', enriched: { priceWithTax: 151.84 } }), 'DOM: 151.84 PLN');
  });
});

describe('DownstreamCommand', () => {
  it('delivers when fail is false and keeps failing (retryable) when true', async () => {
    const command = new DownstreamCommand();

    assert.equal(await command.execute({ fail: false, summary: 'x' }, testContext()), 'delivered: x');
    await assert.rejects(command.execute({ fail: true, summary: 'x' }, testContext()), (err: unknown) => err instanceof Error && !(err instanceof PermanentError));
  });
});
