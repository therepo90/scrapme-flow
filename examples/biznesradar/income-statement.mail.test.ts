import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INCOME_STATEMENT, REPORT_PERIODICITY, type IncomeStatement } from './biznesradar.models.ts';
import { IncomeStatementMail } from './income-statement.mail.ts';

const period = (p: string, revenues: number | null) => ({ period: p, year: 2026, quarter: 1, label: '', values: { IncomeRevenues: revenues }, yoy: {}, qoq: {} });
const report: IncomeStatement = {
  source: INCOME_STATEMENT.SOURCE,
  url: 'https://biznesradar.test/DOM,Q',
  symbol: 'DOM-DEVELOPMENT',
  ticker: 'DOM',
  company: 'DOM DEVELOPMENT',
  periodicity: REPORT_PERIODICITY.QUARTERLY,
  unit: INCOME_STATEMENT.UNIT,
  fields: [{ key: 'IncomeRevenues', label: 'Przychody ze sprzedaży' }],
  periods: [period('2025/Q1', 1), period('2025/Q2', 2), period('2025/Q3', 3), period('2025/Q4', 1_255_091), period('2026/Q1', null)],
  scrapedAt: '2026-10-19T10:00:00.000Z',
  scrapeJobId: 'job-1',
};
const saved = { db: 'scrapme', id: 'x', rev: '1-a', created: true, url: 'http://couch.test/doc' };

describe('IncomeStatementMail', () => {
  describe('compose', () => {
    it('names the company, the number of periods and the latest one in the subject', () => {
      assert.equal(new IncomeStatementMail().compose(report, saved).subject, '[scrapme] DOM DEVELOPMENT: 5 periods, latest 2026/Q1');
    });

    it('lists the last 4 periods of the key rows (Polish number format, — for empty) and the CouchDB link', () => {
      const { text } = new IncomeStatementMail().compose(report, saved);

      assert.ok(text.includes('quarterly income statement of DOM DEVELOPMENT'));
      assert.ok(!text.includes('2025/Q1'.padStart(12)), 'only the last 4 periods');
      const row = text.split('\n').find((l) => l.startsWith('Przychody ze sprzedaży'));
      assert.ok(row?.includes((1_255_091).toLocaleString('pl-PL')));
      assert.ok(row?.trimEnd().endsWith('—'));
      assert.ok(text.includes('Stored in CouchDB: http://couch.test/doc (new document)'));
    });

    it('falls back to the symbol when the company is unknown', () => {
      assert.ok(new IncomeStatementMail().compose({ ...report, company: null }, saved).subject.includes('DOM-DEVELOPMENT'));
    });
  });
});
