import type { Container } from 'inversify';
import type { ServiceOptions } from './config/config.models.js';

/**
 * What Scrapme.create needs: the app's container and the services scrapme connects to (postgres and couch required;
 * scrapAnything, mail, lighty, monitor when used — see ServiceOptions). scrapme reads no environment variables:
 * the app passes everything. Flows are not registered here — pass them to scrapme.flow().
 */
export interface ScrapmeOptions extends ServiceOptions {
  /**
   * Your app's container. Commands are created by scrapme (no bindings needed) and their `@inject(...)`s are
   * looked up here, so they can use your services. Use the same `inversify` as scrapme (it is a peer dependency).
   */
  container?: Container;
}

export interface StartOptions {
  /** Run the flows this process schedules (default true). false = only schedule; workers run elsewhere (scrapme.work). */
  worker?: boolean;
}
