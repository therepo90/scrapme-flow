import { injectable } from '../../src/index.js';

/** Writes lines to the screen. A service of the app — commands inject it by its class. */
@injectable()
export class ConsolePrinter {
  public print(line: string): void {
    console.log(line);
  }
}
