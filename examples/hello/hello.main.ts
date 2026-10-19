/**
 * The smallest example: an app with its own container runs a one-step flow that prints a greeting.
 *   npm run example:hello -- Ada
 */
import { Container } from 'inversify';
import { Scrapme } from '../../src/index.js';
import { helloFlow } from './hello.flow.js';

const appContainer = new Container(); // your app's container (bind your own services here if you have any)
const scrapme = Scrapme.create({ container: appContainer, flow: helloFlow });

const result = await scrapme.run({ name: process.argv[2] ?? 'World' });

console.log(`${helloFlow.name}: ${result.status}`);
