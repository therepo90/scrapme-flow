import { Flow } from '../../src/index.js';
import { PrintMessageCommand } from './print-message.command.js';

/** The smallest flow: one step that prints a greeting. Its output is in the state as "PrintMessageCommand". */
export const helloFlow = new Flow({
  name: 'hello',
  params: { name: { default: 'World' } },
  steps: [{ command: PrintMessageCommand, input: { text: (s) => 'Hello, ' + s.name + '!' } }],
});
