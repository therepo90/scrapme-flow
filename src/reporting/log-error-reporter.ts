import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import type { LineLevel } from '../logging/logger.models.js';
import type { ErrorReportContext, ErrorReporter } from './reporting.models.js';

/** Used when LIGHTY_DSN is empty: the final error of a run goes to the log (and CouchDB, via FlowRunStore). */
@injectable()
export class LogErrorReporter implements ErrorReporter {
  private readonly logger: Logger;

  public constructor(@inject(TYPES.Logger) logger: Logger) {
    this.logger = logger.child({ component: 'error-report' });
  }

  public report(error: unknown, context: ErrorReportContext): string {
    this.logger.error('flow step failed (set LIGHTY_DSN to send it to LightyErrors)', { error, ...context });
    return '';
  }

  public log(_message: string, _data?: Record<string, unknown>, _level?: LineLevel): void {
    // the regular logger already printed it
  }

  public async flush(): Promise<boolean> {
    return true;
  }

  public async close(): Promise<void> {}
}
