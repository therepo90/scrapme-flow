/**
 * Example: quarterly income statement of a company from biznesradar.pl → CouchDB → e-mail.
 * The steps are in biznesradar.flow.ts; this file schedules a run, waits for it and prints the result.
 *   ./scripts/example.sh biznesradar [SYMBOL | URL] [--yearly]          (npm run example:biznesradar)
 * Needs: Postgres, CouchDB, Mailpit (./scripts/deps.sh) and scrap-anything (SCRAP_ANYTHING_URL / SCRAP_ANYTHING_SECRET).
 */
import { parseArgs } from 'node:util';
import { Container } from 'inversify';
import { RUN_STATUS, Scrapme, TYPES, type DocumentStore, type SavedDocument, type SentMail } from '../../src/index.js';
import { ExampleServices } from '../example-services.js';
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
const scrapme = Scrapme.create({ container: new Container(), ...ExampleServices.fromEnv() });
await scrapme.start();
console.log('flow ' + incomeStatementFlow.name + ': ' + incomeStatementFlow.describe());
console.log('target: ' + input.url);

const runId = await scrapme.flow(incomeStatementFlow, { ...input });
console.log('run ' + runId + ' - ' + ExampleServices.monitorLink(runId));
const run = await scrapme.waitFor(runId);

console.log('\n' + run.status.toUpperCase() + ' after ' + run.flowAttempts.length + ' flow attempt(s)' + (run.durationMs ? ' in ' + (run.durationMs / 1000).toFixed(1) + ' s' : ''));
for (const step of run.steps) {
  const attempts = step.attempts.map((a) => a.flowAttempt + '.' + a.attempt + ':' + a.outcome + (a.error ? ' (' + (a.error.code ?? a.error.name) + ': ' + a.error.message.slice(0, 80) + ')' : ''));
  console.log('  ' + step.status.padEnd(9) + ' ' + step.key.padEnd(8) + ' ' + step.command.padEnd(34) + ' ' + ((step.durationMs ?? 0) / 1000).toFixed(1).padStart(6) + ' s  ' + attempts.join(' → '));
}
if (run.status === RUN_STATUS.SUCCEEDED) {
  // the step outputs in the run document are shortened; the full report is the document the flow saved
  const output = (key: string): unknown => run.steps.find((s) => s.key === key)?.output;
  const [saved, mail] = [output('saved') as SavedDocument, output('mail') as SentMail];
  const report = (await scrapme.container.get<DocumentStore>(TYPES.DocumentStore).get<IncomeStatement>(saved.id))!;
  const last = report.periods.slice(-SHOWN_PERIODS);
  console.log('\n' + report.company + ' (' + report.ticker + ') - ' + report.periods.length + ' periods, values in ' + report.unit);
  console.log('  ' + ''.padEnd(26) + last.map((p) => p.period.padStart(12)).join(''));
  for (const key of SHOWN_FIELDS) {
    const label = report.fields.find((f) => f.key === key)?.label ?? key;
    console.log('  ' + label.slice(0, 25).padEnd(26) + last.map((p) => (p.values[key]?.toLocaleString('pl-PL') ?? '—').padStart(12)).join(''));
  }
  console.log('\nCouchDB: ' + saved.url);
  console.log('e-mail to ' + mail.to.join(', ') + ' (message ' + mail.messageId + ')');
} else {
  console.log('\nerror: ' + run.error?.message);
  if (run.reportEventId) console.log('reported to LightyErrors: event ' + run.reportEventId);
}
await scrapme.stop();
process.exit(run.status === RUN_STATUS.SUCCEEDED ? 0 : 1);
