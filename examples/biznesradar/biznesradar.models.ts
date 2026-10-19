import type { ScrapedPage, SavedDocument } from '../../src/index.js';

/** Q = quarterly report (URL suffix ",Q"), Y = yearly (no suffix). */
export const REPORT_PERIODICITY = { QUARTERLY: 'Q', YEARLY: 'Y' } as const;
export type ReportPeriodicity = (typeof REPORT_PERIODICITY)[keyof typeof REPORT_PERIODICITY];

/** Names of this example's commands in biznesradar.flow.xml. */
export const BIZNESRADAR_COMMAND = {
  PARSE_INCOME_STATEMENT: 'ParseIncomeStatement',
  COMPOSE_INCOME_STATEMENT_MAIL: 'ComposeIncomeStatementMail',
} as const;

/** Error codes of this example. */
export const BIZNESRADAR_ERROR = {
  /** The page doesn't have the report table / its periods / its rows (blocked page or changed layout). */
  PARSE_ERROR: 'PARSE_ERROR',
} as const;

export const INCOME_STATEMENT = {
  SOURCE: 'biznesradar.pl',
  /** biznesradar prints values in thousands of PLN. */
  UNIT: 'thousand PLN',
} as const;

/** Input of the flow (biznesradar.flow.xml `<param>`s). */
export interface BiznesradarInput {
  /** biznesradar.pl company slug, e.g. DOM-DEVELOPMENT. */
  symbol: string;
  /** The report page (BiznesradarUrls.incomeStatement). */
  url: string;
}

/** One column of the report: a quarter (2026/Q2) or a year (2025). */
export interface ReportPeriod {
  period: string;
  year: number;
  /** 1–4; null for yearly reports. */
  quarter: number | null;
  /** The short date biznesradar prints under the period, e.g. "cze 26". */
  label: string;
  /** Values by field (data-field), in thousands of PLN; null = empty or premium-only. */
  values: Record<string, number | null>;
  /** Change year on year in %, by field. */
  yoy: Record<string, number | null>;
  /** Change quarter on quarter in % (quarterly reports), by field. */
  qoq: Record<string, number | null>;
}

export interface ReportField {
  /** biznesradar's data-field, e.g. IncomeRevenues. */
  key: string;
  /** Polish row label, e.g. "Przychody ze sprzedaży". */
  label: string;
}

/** Output of ParseIncomeStatementCommand = the document stored in CouchDB. */
export interface IncomeStatement {
  source: typeof INCOME_STATEMENT.SOURCE;
  url: string;
  symbol: string;
  /** Ticker from the table (data-symbol), e.g. DOM. */
  ticker: string | null;
  /** Company name from the page's profile (td[itemprop=name]). */
  company: string | null;
  periodicity: ReportPeriodicity;
  unit: typeof INCOME_STATEMENT.UNIT;
  fields: ReportField[];
  /** Oldest first, as in the table. */
  periods: ReportPeriod[];
  scrapedAt: string;
  scrapeJobId: string;
}

/** Input of ParseIncomeStatementCommand (built by the flow XML). */
export interface ParseIncomeStatementInput {
  symbol: string;
  page: ScrapedPage;
}

/** Input of ComposeIncomeStatementMailCommand (built by the flow XML). */
export interface ComposeIncomeStatementMailInput {
  report: IncomeStatement;
  saved: SavedDocument;
}
