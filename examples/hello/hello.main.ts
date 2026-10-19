/**
 * The smallest example: queues a one-step flow that prints a greeting, runs it (this process is its worker), waits
 * for it and stops. Watch it on the monitor (./scripts/monitor.sh in another terminal).
 *   ./scripts/example.sh hello Ada
 */
import { Container } from 'inversify';
import { Scrapme } from '../../src/index.js';
import { ExampleServices } from '../example-services.js';
import { helloFlow } from './hello.flow.js';

const appContainer = new Container(); // your app's container (bind your own services here if you have any)
const scrapme = Scrapme.create({ container: appContainer, ...ExampleServices.fromEnv() });
await scrapme.start();

const runId = await scrapme.flow(helloFlow, { name: process.argv[2] ?? 'World' });
console.log('queued ' + runId + ' - ' + ExampleServices.monitorLink(runId));
const run = await scrapme.waitFor(runId);

console.log(helloFlow.name + ': ' + run.status);
await scrapme.stop();
