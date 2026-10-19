import type { Container } from 'inversify';
import type { ScrapmeConfig } from './config/config.models.js';
import type { CommandMap } from './flow/flow.models.js';

export interface ScrapmeOptions {
  /** Where settings come from (default process.env; load .env with `node --env-file-if-exists=.env`). */
  env?: Record<string, string | undefined>;
  /** A ready config instead of env (tests). */
  config?: ScrapmeConfig;
  /** Your commands, by the name the flow XML uses: `{ ParseIncomeStatement: ParseIncomeStatementCommand }`. */
  commands?: CommandMap;
  /** Bind your own services / replace built-in ones before anything is resolved. */
  configure?: (container: Container) => void;
}
