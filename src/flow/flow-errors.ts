import { ERROR_CODE, type SerializedError } from './flow.models.js';

/** An error retrying cannot fix (bad input, page without the expected data, rejected e-mail address…). */
export class PermanentError extends Error {
  public readonly retryable = false;
  public readonly code: string;

  public constructor(message: string, options: { code?: string; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = 'PermanentError';
    this.code = options.code ?? ERROR_CODE.PERMANENT;
  }
}

/** A command needs a service that wasn't given to Scrapme.create — fix the options, a retry won't help. */
export class NotConfiguredError extends PermanentError {
  public constructor(service: string, neededBy: string) {
    super(`${neededBy} needs "${service}" in Scrapme.create({ ${service}: { … } })`, { code: ERROR_CODE.NOT_CONFIGURED });
    this.name = 'NotConfiguredError';
  }
}

/** One attempt took longer than its timeoutMs (retryable). */
export class CommandTimeoutError extends Error {
  public readonly retryable = true;
  public readonly code = ERROR_CODE.COMMAND_TIMEOUT;

  public constructor(
    public readonly step: string,
    public readonly timeoutMs: number,
  ) {
    super(`step "${step}" timed out after ${timeoutMs} ms`);
    this.name = 'CommandTimeoutError';
  }
}

/** The run was cancelled through RunOptions.signal (never retried). */
export class FlowCancelledError extends Error {
  public readonly retryable = false;
  public readonly code = ERROR_CODE.FLOW_CANCELLED;

  public constructor(reason?: unknown) {
    super(`flow cancelled${FlowCancelledError.describe(reason)}`, { cause: reason });
    this.name = 'FlowCancelledError';
  }

  private static describe(reason: unknown): string {
    if (reason instanceof Error) return `: ${reason.message}`;
    return reason ? `: ${String(reason)}` : '';
  }
}

/** A run that failed for good; `cause` is the step's last error (for apps that want to throw after waitFor). */
export class FlowFailedError extends Error {
  public readonly code = ERROR_CODE.FLOW_FAILED;

  public constructor(
    public readonly flow: string,
    public readonly step: string,
    public readonly runId: string,
    cause: unknown,
  ) {
    super(`flow "${flow}" failed at step "${step}" (run ${runId}): ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'FlowFailedError';
  }
}

/**
 * A flow can't be used as written: wrong shape, bad reference, duplicate key, not a command. Thrown by
 * new Flow (so at import time of the `*.flow.ts` file) or Scrapme.create — never in the middle of a run.
 */
export class FlowDefinitionError extends Error {
  public readonly retryable = false;
  public readonly code = ERROR_CODE.FLOW_DEFINITION;

  public constructor(
    message: string,
    public readonly flow: string,
  ) {
    super(`flow "${flow}": ${message}`);
    this.name = 'FlowDefinitionError';
  }
}

/** The run input doesn't fit the flow's `<param>`s (missing required, wrong type). Thrown before the run starts. */
export class FlowInputError extends Error {
  public readonly retryable = false;
  public readonly code = ERROR_CODE.FLOW_INPUT;

  public constructor(
    public readonly flow: string,
    public readonly problems: readonly string[],
  ) {
    super(`flow "${flow}": ${problems.join('; ')}`);
    this.name = 'FlowInputError';
  }
}

/** What scrapme needs to know about any error: retry it? how to store it? */
export class FlowErrors {
  private static readonly MAX_CAUSE_DEPTH = 3;

  /**
   * Default retry decision: PermanentError and anything with `retryable === false` (e.g. client errors of
   * scrap-anything-client) are final, cancellations are final, everything else is retried.
   */
  public static isRetryable(error: unknown): boolean {
    if (error instanceof FlowCancelledError || error instanceof PermanentError) return false;
    if (error && typeof error === 'object' && 'retryable' in error && typeof error.retryable === 'boolean') return error.retryable;
    if (error instanceof Error && error.name === 'AbortError') return false;
    return true;
  }

  /** JSON-safe form for storage and reports (follows `cause` 3 levels deep). */
  public static serialize(error: unknown, depth = 0): SerializedError {
    if (!(error instanceof Error)) {
      return { name: 'NonError', message: typeof error === 'string' ? error : (JSON.stringify(error) ?? String(error)), retryable: true };
    }
    const code = (error as { code?: unknown }).code;
    return {
      name: error.name,
      message: error.message,
      ...(typeof code === 'string' || typeof code === 'number' ? { code: String(code) } : {}),
      retryable: FlowErrors.isRetryable(error),
      ...(error.stack ? { stack: error.stack } : {}),
      ...(error.cause !== undefined && depth < FlowErrors.MAX_CAUSE_DEPTH ? { cause: FlowErrors.serialize(error.cause, depth + 1) } : {}),
    };
  }
}
