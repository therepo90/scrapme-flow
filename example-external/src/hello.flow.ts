import { Flow } from 'scrapme-flow';
import { PrintMessageCommand } from './print-message.command.js';

/** One step that prints a greeting; its output is stored under "greeting". */
export const helloFlow = new Flow({
  name: 'hello-external',
  params: { name: { default: 'World' } },
  steps: [{ key: 'greeting', command: PrintMessageCommand, input: { text: (s) => 'Hello, ' + s.name + '!' } }],
});
