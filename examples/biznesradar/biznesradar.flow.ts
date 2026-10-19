import { Flow, SaveDocumentCommand, ScrapePageCommand, SendMailCommand } from '../../src/index.js';
import { ComposeIncomeStatementMailCommand } from './compose-income-statement-mail.command.js';
import { ParseIncomeStatementCommand } from './parse-income-statement.command.js';

/**
 * Quarterly (or yearly) income statement of a company from biznesradar.pl → CouchDB → e-mail.
 *   Scrapme.create({ container, flow: incomeStatementFlow }).run({ symbol: 'DOM-DEVELOPMENT', url: BiznesradarUrls.incomeStatement(…) })
 */
export const incomeStatementFlow = new Flow({
  name: 'biznesradar-income-statement',
  description: 'Scrape the income statement page, read the table with cheerio, store it, mail a summary.',
  tags: { source: 'biznesradar' },
  params: {
    symbol: { required: true, description: 'biznesradar.pl company slug, e.g. DOM-DEVELOPMENT' },
    url: { required: true, description: 'the report page (BiznesradarUrls.incomeStatement)' },
  },
  steps: [
    {
      // scrap-anything renders the page (an async job, polled until done)
      key: 'page',
      command: ScrapePageCommand,
      input: { url: { from: 'url' }, 'headers.Accept-Language': { value: 'pl-PL,pl;q=0.9' } },
    },
    {
      // cheerio: the report table → quarters × rows (deterministic: no retries)
      key: 'report',
      command: ParseIncomeStatementCommand,
      retries: 0,
      timeoutMs: 30_000,
      input: { symbol: { from: 'symbol' }, page: { from: 'page' } },
    },
    {
      // upsert into CouchDB (COUCHDB_DB) under a stable id
      key: 'saved',
      command: SaveDocumentCommand,
      retries: 4,
      timeoutMs: 30_000,
      input: {
        id: (s) => 'biznesradar:income-statement:' + s.report.symbol + ':' + s.report.periodicity,
        document: { from: 'report' },
        'document.type': { value: 'income-statement' },
      },
    },
    {
      key: 'message',
      command: ComposeIncomeStatementMailCommand,
      retries: 0,
      input: { report: { from: 'report' }, saved: { from: 'saved' } },
    },
    {
      // the "done" e-mail (MAIL_TO; Mailpit in dev)
      key: 'mail',
      command: SendMailCommand,
      retries: 3,
      timeoutMs: 30_000,
      inputFrom: 'message',
    },
  ],
});
