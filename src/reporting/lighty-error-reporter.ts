import { inject, injectable } from 'inversify';
import { LightyClient, type LogLevel as LightyLogLevel } from 'lighty-errors-client';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import { LINE_LEVEL, type LineLevel } from '../logging/logger.models.js';
import type { ErrorReportContext, ErrorReporter } from './reporting.models.js';

/**
 * Reports to LightyErrors (sentry-clone) with lighty-errors-client. The client is created lazily and NOT
 * installed: a library must not patch the host's console or process hooks — FlowRunner flushes after a failed run.
 */
@injectable()
export class LightyErrorReporter implements ErrorReporter {
  /** Our line levels → lighty-errors-client's (it says "warning"). */
  private static readonly LEVELS: Record<LineLevel, LightyLogLevel> = {
    [LINE_LEVEL.DEBUG]: 'debug',
    [LINE_LEVEL.INFO]: 'info',
    [LINE_LEVEL.WARN]: 'warning',
    [LINE_LEVEL.ERROR]: 'error',
  };
  private static readonly LIBRARY = 'scrapme';
  /** Level of the event for a step that finally failed. */
  private static readonly REPORT_LEVEL = 'error' as const;
  private client: LightyClient | null = null;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'lighty' });
  }

  public report(error: unknown, context: ErrorReportContext): string {
    try {
      return this.lighty().captureException(error, {
        level: LightyErrorReporter.REPORT_LEVEL,
        tags: { flow: context.flow, step: context.step, command: context.command, ...context.tags },
        extra: {
          runId: context.runId,
          attempt: context.attempt,
          maxAttempts: context.maxAttempts,
          ...(context.input !== undefined ? { input: context.input } : {}),
          ...context.extra,
        },
      });
    } catch (err) {
      this.logger.warn('could not report the error to LightyErrors', { error: err });
      return '';
    }
  }

  public log(message: string, data?: Record<string, unknown>, level: LineLevel = LINE_LEVEL.INFO): void {
    this.lighty().addLog(message, data, LightyErrorReporter.LEVELS[level]);
  }

  public async flush(timeoutMs = this.config.lighty.flushTimeoutMs): Promise<boolean> {
    if (!this.client) return true;
    const ok = await this.client.flush(timeoutMs);
    if (!ok) this.logger.warn('LightyErrors did not accept all events in time (they stay queued and are retried)', { timeoutMs });
    return ok;
  }

  public async close(timeoutMs = this.config.lighty.flushTimeoutMs): Promise<void> {
    const client = this.client;
    this.client = null;
    if (client) await client.close(timeoutMs);
  }

  private lighty(): LightyClient {
    if (!this.client) {
      const l = this.config.lighty;
      this.client = new LightyClient({
        dsn: l.dsn,
        environment: l.environment,
        release: l.release,
        captureConsole: false,
        captureUncaught: false,
        unhandledRejections: 'none',
        extra: { library: LightyErrorReporter.LIBRARY },
      });
    }
    return this.client;
  }
}
