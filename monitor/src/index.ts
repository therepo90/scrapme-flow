/**
 * scrapme monitor: shows the runs of scrapme flows (their run documents in CouchDB) on a dashboard.
 *   npm run dev      (.env of this folder, or the environment)        npm start   (built: dist/)
 */
import { CouchRuns } from './couch-runs.js';
import { MonitorApi } from './monitor-api.js';
import { MonitorConfigLoader } from './monitor-config-loader.js';
import { MonitorLogger } from './monitor-logger.js';
import { MonitorServer } from './monitor-server.js';

let config;
try {
  config = MonitorConfigLoader.load();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
const logger = new MonitorLogger(config.logLevel);
const runs = new CouchRuns(config.couch);
const server = new MonitorServer(config, new MonitorApi(runs, config.couch), runs, logger);
try {
  await server.start();
} catch (error) {
  logger.error('monitor did not start', { error });
  process.exit(1);
}
console.log('scrapme monitor: ' + server.url + (config.login ? ' (login: ' + config.login.user + ')' : '') + ' · Ctrl+C stops it');

const shutdown = async (): Promise<void> => {
  await server.stop();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
