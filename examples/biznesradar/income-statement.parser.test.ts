import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';
import { PermanentError } from '../../src/index.ts';
import { BIZNESRADAR_ERROR, REPORT_PERIODICITY } from './biznesradar.models.ts';
import { IncomeStatementParser } from './income-statement.parser.ts';

const FIXTURE = new URL('./fixtures/dom-development-q.html', import.meta.url);
const META = { url: 'https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/DOM-DEVELOPMENT,Q', symbol: 'DOM-DEVELOPMENT', jobId: 'job-1' };
const isParseError = (err: unknown) => err instanceof PermanentError && err.code === BIZNESRADAR_ERROR.PARSE_ERROR;

describe('IncomeStatementParser', () => {
  let html: string;
  const parser = new IncomeStatementParser();

  before(async () => {
    html = await readFile(FIXTURE, 'utf8');
  });

  describe('parse (captured DOM DEVELOPMENT quarterly page)', () => {
    it('reads the quarter columns in table order', () => {
      const report = parser.parse(html, META);

      assert.deepEqual(report.periods.map((p) => p.period), ['2025/Q2', '2025/Q3', '2025/Q4', '2026/Q1', '2026/Q2']);
      assert.deepEqual({ ...report.periods.at(-1), values: {}, yoy: {}, qoq: {} }, { period: '2026/Q2', year: 2026, quarter: 2, label: 'cze 26', values: {}, yoy: {}, qoq: {} });
      assert.equal(report.periodicity, REPORT_PERIODICITY.QUARTERLY);
    });

    it('reads every data row with its label', () => {
      const report = parser.parse(html, META);

      assert.equal(report.fields.length, 19);
      assert.deepEqual(report.fields.find((f) => f.key === 'IncomeRevenues'), { key: 'IncomeRevenues', label: 'Przychody ze sprzedaży' });
      assert.ok(report.fields.some((f) => f.key === 'IncomeNetProfit'));
    });

    it('reads the values (thousands of PLN) of every quarter', () => {
      const report = parser.parse(html, META);

      assert.deepEqual(report.periods.map((p) => p.values.IncomeRevenues), [552_079, 706_565, 1_255_091, 960_934, 599_947]);
    });

    it('reads the year-on-year and quarter-on-quarter changes in %', () => {
      const latest = parser.parse(html, META).periods.at(-1)!;

      assert.equal(latest.yoy.IncomeRevenues, 8.67);
      assert.equal(latest.qoq.IncomeRevenues, -37.57);
    });

    it('returns null for premium-only cells', () => {
      assert.equal(parser.parse(html, META).periods.at(-1)!.values.PrimaryReport, null);
    });

    it('takes the company from the profile (td[itemprop=name]) and the ticker from the table', () => {
      const report = parser.parse(html, META);

      assert.equal(report.company, 'DOM DEVELOPMENT');
      assert.equal(report.ticker, 'DOM');
      assert.equal(report.scrapeJobId, 'job-1');
    });
  });

  describe('parse (unexpected markup)', () => {
    it('throws PARSE_ERROR when there is no report table (e.g. a bot-check page)', () => {
      assert.throws(() => parser.parse('<html><title>Just a moment...</title><body>checking your browser</body></html>', META), isParseError);
    });

    it('throws PARSE_ERROR when the table has no period columns or no data rows', () => {
      assert.throws(() => parser.parse('<table class="report-table"><tr><th>x</th></tr><tr data-field="A"><td>A</td></tr></table>', META), isParseError);
      assert.throws(() => parser.parse('<table class="report-table"><tr><th>2025</th></tr></table>', META), isParseError);
    });

    it('reads a yearly table and leaves the company empty when the profile is missing', () => {
      const yearly = '<table class="report-table"><tr><th></th><th>2024 <span>(gru 24)</span></th><th>2025</th></tr><tr data-field="IncomeRevenues"><td>Przychody</td><td><span class="value"><span class="pv">1 000</span></span></td><td></td></tr></table>';

      const report = parser.parse(yearly, META);

      assert.equal(report.periodicity, REPORT_PERIODICITY.YEARLY);
      assert.deepEqual(report.periods.map((p) => [p.period, p.quarter, p.label, p.values.IncomeRevenues]), [['2024', null, 'gru 24', 1000], ['2025', null, '', null]]);
      assert.equal(report.company, null);
    });
  });

  describe('number', () => {
    it('parses biznesradar number formats', () => {
      assert.equal(IncomeStatementParser.number('1 255 091'), 1_255_091);
      assert.equal(IncomeStatementParser.number('1 255'), 1_255);
      assert.equal(IncomeStatementParser.number('-12 345'), -12_345);
      assert.equal(IncomeStatementParser.number('+46.51%'), 46.51);
      assert.equal(IncomeStatementParser.number('3,5'), 3.5);
    });

    it('returns null for empty cells and text that is not a number', () => {
      for (const text of ['', '-', '—', '2026-08-20', 'brak']) assert.equal(IncomeStatementParser.number(text), null, text);
    });
  });

  describe('period', () => {
    it('reads quarters and years', () => {
      assert.deepEqual(IncomeStatementParser.period('2026/Q2'), { period: '2026/Q2', year: 2026, quarter: 2 });
      assert.deepEqual(IncomeStatementParser.period('2025'), { period: '2025', year: 2025, quarter: null });
    });

    it('refuses anything else', () => {
      for (const text of ['', 'x', '26/Q1', '2026/Q5', '2026/Q0', '2026/H1', '2026/Q1/x', '20a6']) assert.equal(IncomeStatementParser.period(text), null, text);
    });
  });
});
