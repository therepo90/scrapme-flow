import { REPORT_PERIODICITY, type ReportPeriodicity } from './biznesradar.models.js';

/** URLs of biznesradar.pl's income statement pages. */
export class BiznesradarUrls {
  public static readonly BASE = 'https://www.biznesradar.pl/raporty-finansowe-rachunek-zyskow-i-strat/';
  /** Quarterly data lives at "<symbol>,Q"; the plain URL shows yearly columns. */
  private static readonly QUARTERLY_SUFFIX = ',Q';
  private static readonly SUFFIX_SEPARATOR = ',';
  private static readonly WEB_PROTOCOLS = new Set(['http:', 'https:']);

  public static incomeStatement(symbol: string, periodicity: ReportPeriodicity): string {
    const suffix = periodicity === REPORT_PERIODICITY.QUARTERLY ? BiznesradarUrls.QUARTERLY_SUFFIX : '';
    return new URL(`${encodeURIComponent(symbol)}${suffix}`, BiznesradarUrls.BASE).toString();
  }

  /** "https://…/rachunek-zyskow-i-strat/DOM-DEVELOPMENT,Q" → "DOM-DEVELOPMENT"; a plain symbol is returned trimmed. */
  public static symbolFrom(urlOrSymbol: string): string {
    const text = urlOrSymbol.trim();
    const url = URL.canParse(text) ? new URL(text) : null;
    if (!url || !BiznesradarUrls.WEB_PROTOCOLS.has(url.protocol)) return text;
    const last = url.pathname.split('/').filter(Boolean).pop() ?? '';
    return decodeURIComponent(last).split(BiznesradarUrls.SUFFIX_SEPARATOR)[0] ?? '';
  }
}
