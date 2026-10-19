/** Names of the demo's commands in retry-demo.flow.xml. */
export const RETRY_DEMO_COMMAND = {
  FLAKY_QUOTE: 'FlakyQuote',
  SLOW_ENRICH: 'SlowEnrich',
  SUMMARY: 'Summary',
  DOWNSTREAM: 'Downstream',
} as const;

export interface Quote {
  symbol: string;
  price: number;
  at: string;
}

export interface Enriched {
  priceWithTax: number;
}

export interface SummaryInput {
  symbol: string;
  enriched: Enriched;
}

export interface DownstreamInput {
  /** true = the downstream service is "down" (the step never succeeds). */
  fail: boolean;
  summary: string;
}
