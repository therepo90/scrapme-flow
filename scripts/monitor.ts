/**
 * The monitor UI on its own: reads the runs from CouchDB and shows them on http://localhost:$MONITOR_PORT (3100).
 * Runs no flows - the apps (the examples) run their own. Ctrl+C stops it.
 *   ./scripts/monitor.sh
 */
import { Container } from 'inversify';
import { Scrapme } from '../src/index.js';
import { ExampleServices } from '../examples/example-services.js';

const scrapme = Scrapme.create({ container: new Container(), ...ExampleServices.fromEnv(), monitor: { port: Number(process.env.MONITOR_PORT?.trim() || '3100') } });
try {
  await scrapme.start({ worker: false });
} catch (error) {
  console.error('monitor did not start: ' + (error as Error).message);
  process.exit(1);
}
console.log('scrapme monitor: ' + scrapme.monitorUrl + '  (Ctrl+C stops it)');

const shutdown = async (): Promise<void> => {
  await scrapme.stop();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
