import type { Container } from 'inversify';
import type { ScrapmeConfig } from './config/config.models.js';
import type { Flow } from './flow/flow.js';
import type { FlowConfig } from './flow/flow.models.js';

export interface ScrapmeOptions {
  /** The flow this Scrapme runs (exported from a `*.flow.ts` file; a plain config is checked first). */
  flow: Flow | FlowConfig;
  /**
   * Your app's container. Commands are created by scrapme (no bindings needed) and their `@inject(...)`s are
   * looked up here, so they can use your services. Use the same `inversify` as scrapme (it is a peer dependency).
   */
  container?: Container;
  /** Where settings come from (default process.env; load .env with `node --env-file-if-exists=.env`). */
  env?: Record<string, string | undefined>;
  /** A ready config instead of env (tests). */
  config?: ScrapmeConfig;
}
