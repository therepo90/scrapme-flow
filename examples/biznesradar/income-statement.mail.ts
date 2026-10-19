import { injectable, type SavedDocument, type SendMailInput } from '../../src/index.js';
import { REPORT_PERIODICITY, type IncomeStatement } from './biznesradar.models.js';

/** Builds the "done" e-mail of the flow (input of SendMailCommand). */
@injectable()
export class IncomeStatementMail {
  private static readonly KEY_FIELDS = ['IncomeRevenues', 'IncomeEBIT', 'IncomeNetProfit'] as const;
  private static readonly LAST_PERIODS = 4;
  private static readonly LABEL_WIDTH = 28;
  private static readonly VALUE_WIDTH = 12;
  private static readonly LOCALE = 'pl-PL';
  private static readonly NONE = '—';

  public compose(report: IncomeStatement, saved: SavedDocument): SendMailInput {
    const M = IncomeStatementMail;
    const name = report.company ?? report.symbol;
    const recent = report.periods.slice(-M.LAST_PERIODS);
    const label = (key: string) => report.fields.find((f) => f.key === key)?.label ?? key;
    const fmt = (v: number | null | undefined) => (v === null || v === undefined ? M.NONE : v.toLocaleString(M.LOCALE));
    const lines = M.KEY_FIELDS.filter((k) => report.fields.some((f) => f.key === k)).map(
      (key) => `${label(key).padEnd(M.LABEL_WIDTH)} ${recent.map((p) => fmt(p.values[key]).padStart(M.VALUE_WIDTH)).join(' ')}`,
    );
    const kind = report.periodicity === REPORT_PERIODICITY.QUARTERLY ? 'quarterly' : 'yearly';
    const text = [
      `Scraped the ${kind} income statement of ${name} from ${report.url}.`,
      '',
      `${report.periods.length} periods (${report.periods[0]?.period} … ${report.periods.at(-1)?.period}), ${report.fields.length} rows, values in ${report.unit}.`,
      '',
      `${''.padEnd(M.LABEL_WIDTH)} ${recent.map((p) => p.period.padStart(M.VALUE_WIDTH)).join(' ')}`,
      ...lines,
      '',
      `Stored in CouchDB: ${saved.url} (${saved.created ? 'new document' : 'new revision'})`,
    ].join('\n');
    return {
      subject: `[scrapme] ${name}: ${report.periods.length} periods, latest ${report.periods.at(-1)?.period ?? M.NONE}`,
      text,
    };
  }
}
