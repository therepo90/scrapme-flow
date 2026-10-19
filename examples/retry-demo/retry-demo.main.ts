/**
 * Retries, timeouts, DI and error reporting without any website: a flaky step (fails twice, then works), a slow
 * step (times out, then works) and — with --fail — a step that never works. Watch the log, then look at the
 * stored run and errors in CouchDB (and LightyErrors when LIGHTY_DSN is set). Steps: retry-demo.flow.xml.
 *
 *   ./scripts/example.sh retry-demo [--fail]            (npm run example:retry-demo)
 */
import { parseArgs } from 'node:util';
import { RUN_STATUS, Scrapme } from '../../src/index.js';
import { RetryDemoModule } from './retry-demo.module.js';

const { values } = parseArgs({ options: { fail: { type: 'boolean', default: false } } });

const scrapme = Scrapme.create({ commands: RetryDemoModule.COMMANDS, configure: RetryDemoModule.register });
const flow = await scrapme.flow(RetryDemoModule.FLOW_FILE);
const result = await scrapme.run<{ summary: string }>(flow, { symbol: 'DOM', fail: values.fail });

console.log(`\n${result.status.toUpperCase()} in ${result.durationMs} ms (run ${result.runId})`);
for (const step of result.steps) {
  console.log(`  ${step.key.padEnd(9)} ${step.status.padEnd(9)} ${step.attempts.map((a) => `${a.outcome}${a.retryInMs ? ` (+${a.retryInMs} ms)` : ''}`).join(' → ')}`);
}
if (result.status === RUN_STATUS.SUCCEEDED) console.log(`\n${result.state.summary}`);
console.log(`\nruns + errors: ${scrapme.config.couch.publicUrl}/_utils/#database/${scrapme.config.couch.runsDb}/_all_docs`);
if (result.reportEventId) console.log(`LightyErrors event: ${result.reportEventId}`);
await scrapme.close();
// --fail is expected to fail: the demo succeeded when the run ended as asked
const expected = values.fail ? RUN_STATUS.FAILED : RUN_STATUS.SUCCEEDED;
process.exit(result.status === expected ? 0 : 1);
