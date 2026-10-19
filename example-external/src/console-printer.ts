import { injectable } from 'scrapme-flow';

/** A service of this app: writes lines to the screen. Commands inject it by its class - nothing to bind. */
@injectable()
export class ConsolePrinter {
  public print(line: string): void {
    console.log(line);
  }
}
