/**
 * An app using scrapme-flow from npm:
 *   npm install && npm start -- Ada
 * It queues the hello flow on pg-boss, runs it (this process is the worker), waits for it and prints the result.
 * The run shows up in the scrapme monitor that reads the same CouchDB.
 */
import 'reflect-metadata';
import { Container } from 'inversify';
import { RUN_STATUS, Scrapme } from 'scrapme-flow';
import { helloFlow } from './hello.flow.js';

const env = (key: string, fallback: string): string => process.env[key]?.trim() || fallback;

const appContainer = new Container(); // your app's own services go here; commands find them through it
const scrapme = Scrapme.create({
  container: appContainer,
  postgres: { connectionString: env('POSTGRES_URL', 'postgres://scrapme:scrapme@localhost:5434/scrapme') },
  couch: { url: env('COUCHDB_URL', 'http://localhost:5985'), user: env('COUCHDB_USER', 'admin'), password: env('COUCHDB_PASSWORD', 'admin') },
  logLevel: 'warn',
});

await scrapme.start();
try {
  const runId = await scrapme.flow(helloFlow, { name: process.argv[2] ?? 'World' });
  console.log('queued run ' + runId);
  const run = await scrapme.waitFor(runId, { timeoutMs: 60_000 });
  console.log(helloFlow.name + ': ' + run.status + (run.status === RUN_STATUS.SUCCEEDED ? ' → ' + run.steps[0]?.output : ' (' + run.error?.message + ')'));
  process.exitCode = run.status === RUN_STATUS.SUCCEEDED ? 0 : 1;
} finally {
  await scrapme.stop();
}
