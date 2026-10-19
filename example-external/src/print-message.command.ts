import { inject, injectable, type Command, type CommandContext } from 'scrapme-flow';
import { ConsolePrinter } from './console-printer.js';

/** Prints its text on the screen and returns what it printed. */
@injectable()
export class PrintMessageCommand implements Command<{ text: string }, string> {
  public readonly options = { retries: 1, timeoutMs: 5_000 };

  public constructor(@inject(ConsolePrinter) private readonly printer: ConsolePrinter) {}

  public async execute(input: { text: string }, ctx: CommandContext): Promise<string> {
    this.printer.print(input.text);
    ctx.logger.debug('printed', { chars: input.text.length });
    return input.text;
  }
}
