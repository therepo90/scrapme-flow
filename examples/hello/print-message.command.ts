import { inject, injectable, type Command, type CommandContext } from '../../src/index.js';
import { ConsolePrinter } from './console-printer.js';

export interface PrintMessageInput {
  text: string;
}

/** Prints its text on the screen and returns what it printed. */
@injectable()
export class PrintMessageCommand implements Command<PrintMessageInput, string> {
  public constructor(@inject(ConsolePrinter) private readonly printer: ConsolePrinter) {}

  public async execute(input: PrintMessageInput, ctx: CommandContext): Promise<string> {
    this.printer.print(input.text);
    ctx.logger.debug('printed', { chars: input.text.length });
    return input.text;
  }
}
