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
