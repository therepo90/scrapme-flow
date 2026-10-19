/**
 * Example: quarterly income statement of a company from biznesradar.pl → CouchDB → e-mail.
 * The steps are in biznesradar.flow.ts; this file runs it and prints the result.
 *   ./scripts/example.sh biznesradar [SYMBOL | URL] [--yearly]          (npm run example:biznesradar)
 *   node --env-file-if-exists=.env --import tsx examples/biznesradar/biznesradar.main.ts DOM-DEVELOPMENT
 * Needs: scrap-anything running (SCRAP_ANYTHING_URL / SCRAP_ANYTHING_SECRET), CouchDB, Mailpit (./scripts/deps.sh).
 */
import { parseArgs } from 'node:util';
import { Container } from 'inversify';
import { RUN_STATUS, Scrapme, type SavedDocument, type SentMail } from '../../src/index.js';
import { REPORT_PERIODICITY, type BiznesradarInput, type IncomeStatement } from './biznesradar.models.js';
import { incomeStatementFlow } from './biznesradar.flow.js';
import { BiznesradarUrls } from './biznesradar-urls.js';

const DEFAULT_TARGET = 'DOM-DEVELOPMENT';
const SHOWN_FIELDS = ['IncomeRevenues', 'IncomeEBIT', 'IncomeNetProfit'];
const SHOWN_PERIODS = 4;

const { positionals, values } = parseArgs({ allowPositionals: true, options: { yearly: { type: 'boolean', default: false } } });
const symbol = BiznesradarUrls.symbolFrom(positionals[0] ?? DEFAULT_TARGET);
const periodicity = values.yearly ? REPORT_PERIODICITY.YEARLY : REPORT_PERIODICITY.QUARTERLY;
const input: BiznesradarInput = { symbol, url: BiznesradarUrls.incomeStatement(symbol, periodicity) };

// your app's container: the commands' services (IncomeStatementParser, IncomeStatementMail) need no bindings
const scrapme = Scrapme.create({ container: new Container(), flow: incomeStatementFlow });
console.log(`flow ${incomeStatementFlow.name}: ${incomeStatementFlow.describe()}`);
console.log(`target: ${input.url}`);

const result = await scrapme.run<{ report: IncomeStatement; saved: SavedDocument; mail: SentMail }>({ ...input });

console.log(`\nrun ${result.runId}: ${result.status.toUpperCase()} in ${(result.durationMs / 1000).toFixed(1)} s`);
for (const step of result.steps) {
  const attempts = step.attempts.map((a) => `${a.outcome}${a.error ? ` (${a.error.code ?? a.error.name}: ${a.error.message.slice(0, 80)})` : ''}`);
  console.log(`  ${step.status.padEnd(9)} ${step.key.padEnd(8)} ${step.command.padEnd(27)} ${(step.durationMs / 1000).toFixed(1).padStart(6)} s  ${attempts.join(' → ')}`);
}
if (result.status === RUN_STATUS.SUCCEEDED) {
  const { report, saved, mail } = result.state;
  const last = report.periods.slice(-SHOWN_PERIODS);
  console.log(`\n${report.company} (${report.ticker}) - ${report.periods.length} periods, values in ${report.unit}`);
  console.log(`  ${''.padEnd(26)}${last.map((p) => p.period.padStart(12)).join('')}`);
  for (const key of SHOWN_FIELDS) {
    const label = report.fields.find((f) => f.key === key)?.label ?? key;
    console.log(`  ${label.slice(0, 25).padEnd(26)}${last.map((p) => (p.values[key]?.toLocaleString('pl-PL') ?? '—').padStart(12)).join('')}`);
  }
  console.log(`\nCouchDB: ${saved.url}`);
  console.log(`e-mail to ${mail.to.join(', ')}: ${scrapme.config.mail.uiUrl}`);
} else {
  console.log(`\nerror: ${result.error?.message}`);
  console.log(`run + errors in CouchDB: ${scrapme.config.couch.publicUrl}/_utils/#database/${scrapme.config.couch.runsDb}/_all_docs`);
  if (result.reportEventId) console.log(`reported to LightyErrors: event ${result.reportEventId}`);
}

process.exit(result.status === RUN_STATUS.SUCCEEDED ? 0 : 1);
