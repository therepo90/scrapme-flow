/** DI tokens of the biznesradar example (your own services get their own symbols, next to scrapme's TYPES). */
export const BIZNESRADAR_TYPES = {
  IncomeStatementParser: Symbol.for('biznesradar.IncomeStatementParser'),
  IncomeStatementMail: Symbol.for('biznesradar.IncomeStatementMail'),
} as const;
