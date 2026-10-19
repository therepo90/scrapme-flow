import { inject, injectable, type Command, type CommandContext } from '../../src/index.js';
import { REPORT_PERIODICITY, type IncomeStatement, type ParseIncomeStatementInput } from './biznesradar.models.js';
import { BIZNESRADAR_TYPES } from './biznesradar.types.js';
import type { IncomeStatementParser } from './income-statement.parser.js';

/**
 * Step "report": HTML → structured report. The parser is injected (a service of this example, bound in
 * BiznesradarModule). Parsing is deterministic, so the flow gives it no retries.
 */
@injectable()
export class ParseIncomeStatementCommand implements Command<ParseIncomeStatementInput, IncomeStatement> {
  private static readonly QUARTERLY_URL_SUFFIX = ',Q';

  public constructor(@inject(BIZNESRADAR_TYPES.IncomeStatementParser) private readonly parser: IncomeStatementParser) {}

  public async execute(input: ParseIncomeStatementInput, ctx: CommandContext): Promise<IncomeStatement> {
    const report = this.parser.parse(input.page.html, { url: input.page.finalUrl, symbol: input.symbol, jobId: input.page.jobId });
    const latest = report.periods.at(-1);
    ctx.logger.info('income statement parsed', {
      company: report.company,
      periods: report.periods.length,
      fields: report.fields.length,
      latest: latest?.period,
      revenues: latest?.values.IncomeRevenues ?? null,
    });
    if (input.page.url.endsWith(ParseIncomeStatementCommand.QUARTERLY_URL_SUFFIX) && report.periodicity !== REPORT_PERIODICITY.QUARTERLY) {
      ctx.logger.warn('asked for quarterly data but the page has yearly columns');
    }
    return report;
  }
}
