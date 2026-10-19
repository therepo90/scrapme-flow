import { Flow, VALUE_TYPE } from '../../src/index.js';
import { DownstreamCommand, FlakyQuoteCommand, SlowEnrichCommand, SummaryCommand } from './retry-demo.commands.js';

/**
 * Retries, timeouts, DI and error reporting without any website. The retry/timeout settings of quote and
 * enriched come from the commands (their `options`); the flow overrides them for "delivered".
 */
export const retryDemoFlow = new Flow({
  name: 'retry-demo',
  tags: { example: 'retry-demo' },
  params: {
    symbol: { required: true },
    fail: { type: VALUE_TYPE.BOOLEAN, default: false, description: 'true = the last step never works' },
  },
  steps: [
    { key: 'quote', command: FlakyQuoteCommand, input: { symbol: { from: 'symbol' } } }, // fails twice, then works
    { key: 'enriched', command: SlowEnrichCommand, input: { quote: { from: 'quote' } } }, // times out once, then works
    { key: 'summary', command: SummaryCommand, input: { symbol: { from: 'symbol' }, enriched: { from: 'enriched' } } },
    {
      key: 'delivered',
      command: DownstreamCommand,
      retries: 2,
      retryDelayMs: 100,
      input: { fail: { from: 'fail' }, summary: { from: 'summary' } },
    },
  ],
});
