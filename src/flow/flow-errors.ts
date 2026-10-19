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

/** Thrown by runOrThrow when a run failed; `cause` is the step's last error. */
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
 * A flow can't be used as written: invalid XML, unknown command, bad reference. Thrown when the flow is loaded
 * (or, for commands registered later, before the run starts) — never in the middle of a run.
 */
export class FlowDefinitionError extends Error {
  public readonly retryable = false;

  public constructor(
    message: string,
    public readonly source: string,
    public readonly code: string = ERROR_CODE.FLOW_DEFINITION,
  ) {
    super(`${source}: ${message}`);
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

/**
 * Default retry decision: PermanentError and anything with `retryable === false` (e.g. client errors of
 * scrap-anything-client) are final, cancellations are final, everything else is retried.
 */
export function isRetryable(error: unknown): boolean {
  if (error instanceof FlowCancelledError || error instanceof PermanentError) return false;
  if (error && typeof error === 'object' && 'retryable' in error && typeof error.retryable === 'boolean') return error.retryable;
  if (error instanceof Error && error.name === 'AbortError') return false;
  return true;
}

/** JSON-safe form for storage and reports (follows `cause` 3 levels deep). */
export function serializeError(error: unknown, depth = 0): SerializedError {
  const MAX_CAUSE_DEPTH = 3;
  if (!(error instanceof Error)) {
    return { name: 'NonError', message: typeof error === 'string' ? error : (JSON.stringify(error) ?? String(error)), retryable: true };
  }
  const code = (error as { code?: unknown }).code;
  return {
    name: error.name,
    message: error.message,
    ...(typeof code === 'string' || typeof code === 'number' ? { code: String(code) } : {}),
    retryable: isRetryable(error),
    ...(error.stack ? { stack: error.stack } : {}),
    ...(error.cause !== undefined && depth < MAX_CAUSE_DEPTH ? { cause: serializeError(error.cause, depth + 1) } : {}),
  };
}
