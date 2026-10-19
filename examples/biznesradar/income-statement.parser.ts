// cheerio/slim parses with htmlparser2 (fast, forgiving); the HTML comes serialised from a real browser, so it is well-formed
import { load, type CheerioAPI } from 'cheerio/slim';
import { injectable, PermanentError, Text } from '../../src/index.js';
import {
  BIZNESRADAR_ERROR,
  INCOME_STATEMENT,
  REPORT_PERIODICITY,
  type IncomeStatement,
  type ReportField,
  type ReportPeriod,
} from './biznesradar.models.js';

/**
 * Reads biznesradar.pl's financial report table (`table.report-table`) with cheerio:
 *   header  <th class="thq h">2026/Q2 <span>(cze 26)</span></th>          → periods (also the hidden older ones)
 *   rows    <tr data-field="IncomeRevenues"><td class="f">label</td>
 *             <td class="h"><span class="value"><span class="pv"><span>599 947</span>…
 *             <div class="changeyy">r/r … <span class="q_ch_per">+8.67%</span>…</div>
 *             <div class="changeqq">k/k … </div></td>…
 *   company <table class="profileSummary hidden"> … <td itemprop="name">DOM DEVELOPMENT</td>
 * Values are in thousands of PLN. Premium-only rows have no number → null. Missing table = PermanentError
 * (retrying the same HTML gives the same result). Everything is read through the DOM — no regular expressions.
 */
@injectable()
export class IncomeStatementParser {
  private static readonly SELECTOR = {
    TABLE: 'table.report-table',
    ROW: 'tr',
    CELL: 'th, td',
    DATA_ROW: 'tr[data-field]',
    VALUE: '.value .pv',
    YOY: '.changeyy .q_ch_per',
    QOQ: '.changeqq .q_ch_per',
    COMPANY: 'td[itemprop="name"]',
  } as const;
  private static readonly ATTR = { FIELD: 'data-field', SYMBOL: 'data-symbol' } as const;
  private static readonly PERIOD_SEPARATOR = '/';
  private static readonly QUARTER_PREFIX = 'Q';
  private static readonly YEAR_DIGITS = 4;
  private static readonly QUARTERS = 4;
  /** Characters dropped from numbers: thousands separators are spaces, changes end with "%", gains start with "+". */
  private static readonly NUMBER_NOISE = new Set(['%', '+']);
  private static readonly DECIMAL_COMMA = ',';
  private static readonly EMPTY_VALUES = new Set(['', '-', '—']);

  public parse(html: string, meta: { url: string; symbol: string; jobId: string }): IncomeStatement {
    const S = IncomeStatementParser.SELECTOR;
    const $ = load(html);
    const table = $(S.TABLE).first();
    if (table.length === 0) throw this.error(`no ${S.TABLE} on ${meta.url} (blocked page or changed layout?)`);

    const columns = new Map<number, Omit<ReportPeriod, 'values' | 'yoy' | 'qoq'>>();
    table
      .find(S.ROW)
      .first()
      .children(S.CELL)
      .each((index, th) => {
        const cell = $(th);
        const period = IncomeStatementParser.period(Text.normalizeSpace(cell.clone().children().remove().end().text()));
        if (period) columns.set(index, { ...period, label: IncomeStatementParser.unwrap(Text.normalizeSpace(cell.children('span').first().text())) });
      });
    if (columns.size === 0) throw this.error(`no period columns in the report table on ${meta.url}`);

    const fields: ReportField[] = [];
    const periods: ReportPeriod[] = [...columns.values()].map((c) => ({ ...c, values: {}, yoy: {}, qoq: {} }));
    const byIndex = new Map([...columns.keys()].map((index, i) => [index, periods[i]!]));

    table.find(S.DATA_ROW).each((_, tr) => {
      const row = $(tr);
      const key = row.attr(IncomeStatementParser.ATTR.FIELD)?.trim();
      if (!key) return;
      fields.push({ key, label: Text.normalizeSpace(row.children('td').first().text()) });
      row.children(S.CELL).each((index, td) => {
        const period = byIndex.get(index);
        if (!period) return;
        const cell = $(td);
        period.values[key] = IncomeStatementParser.number(cell.find(S.VALUE).first().text());
        period.yoy[key] = IncomeStatementParser.number(cell.find(S.YOY).first().text());
        period.qoq[key] = IncomeStatementParser.number(cell.find(S.QOQ).first().text());
      });
    });
    if (fields.length === 0) throw this.error(`no data rows (${S.DATA_ROW}) in the report table on ${meta.url}`);

    return {
      source: INCOME_STATEMENT.SOURCE,
      url: meta.url,
      symbol: meta.symbol,
      ticker: table.attr(IncomeStatementParser.ATTR.SYMBOL)?.trim() || null,
      company: IncomeStatementParser.company($),
      periodicity: periods.some((p) => p.quarter !== null) ? REPORT_PERIODICITY.QUARTERLY : REPORT_PERIODICITY.YEARLY,
      unit: INCOME_STATEMENT.UNIT,
      fields,
      periods,
      scrapedAt: new Date().toISOString(),
      scrapeJobId: meta.jobId,
    };
  }

  /** "1 255 091" → 1255091, "-12,5" → -12.5, "+8.67%" → 8.67, "" / "-" / not a number → null. */
  public static number(text: string): number | null {
    const cleaned = [...text]
      .filter((ch) => ch.trim() !== '' && !IncomeStatementParser.NUMBER_NOISE.has(ch))
      .join('')
      .replace(IncomeStatementParser.DECIMAL_COMMA, '.');
    if (IncomeStatementParser.EMPTY_VALUES.has(cleaned)) return null;
    const value = Number(cleaned);
    return Number.isFinite(value) ? value : null;
  }

  /** "2026/Q2" → { period, year: 2026, quarter: 2 }, "2025" → quarter null; anything else → null. */
  public static period(text: string): Pick<ReportPeriod, 'period' | 'year' | 'quarter'> | null {
    const [yearText = '', quarterText, ...rest] = text.split(IncomeStatementParser.PERIOD_SEPARATOR);
    const year = Number(yearText);
    if (rest.length > 0 || yearText.length !== IncomeStatementParser.YEAR_DIGITS || !Number.isInteger(year)) return null;
    if (quarterText === undefined) return { period: text, year, quarter: null };
    if (!quarterText.startsWith(IncomeStatementParser.QUARTER_PREFIX)) return null;
    const quarter = Number(quarterText.slice(IncomeStatementParser.QUARTER_PREFIX.length));
    if (!Number.isInteger(quarter) || quarter < 1 || quarter > IncomeStatementParser.QUARTERS) return null;
    return { period: text, year, quarter };
  }

  /** "(cze 26)" → "cze 26". */
  private static unwrap(text: string): string {
    return text.startsWith('(') && text.endsWith(')') ? text.slice(1, -1).trim() : text;
  }

  private static company($: CheerioAPI): string | null {
    return Text.normalizeSpace($(IncomeStatementParser.SELECTOR.COMPANY).first().text()) || null;
  }

  private error(message: string): PermanentError {
    return new PermanentError(message, { code: BIZNESRADAR_ERROR.PARSE_ERROR });
  }
}
