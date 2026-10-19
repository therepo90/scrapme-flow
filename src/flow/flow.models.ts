import type { Logger } from '../logging/logger.js';

/** Status of a whole run (stored in the run document, returned by FlowRunner.run). */
export const RUN_STATUS = { RUNNING: 'running', SUCCEEDED: 'succeeded', FAILED: 'failed' } as const;
export type RunStatus = (typeof RUN_STATUS)[keyof typeof RUN_STATUS];
export type FinalRunStatus = Exclude<RunStatus, typeof RUN_STATUS.RUNNING>;

/** Status of one step of a run. `skipped` = never started because an earlier step failed. */
export const STEP_STATUS = { SUCCEEDED: 'succeeded', FAILED: 'failed', SKIPPED: 'skipped' } as const;
export type StepStatus = (typeof STEP_STATUS)[keyof typeof STEP_STATUS];

/** How one attempt of a step ended. */
export const ATTEMPT_OUTCOME = { SUCCEEDED: 'succeeded', FAILED: 'failed', TIMEOUT: 'timeout' } as const;
export type AttemptOutcome = (typeof ATTEMPT_OUTCOME)[keyof typeof ATTEMPT_OUTCOME];

/** `code` of the errors scrapme itself throws (your commands may use their own codes too). */
export const ERROR_CODE = {
  /** PermanentError without a more specific code. */
  PERMANENT: 'PERMANENT',
  /** A command got an input it can't work with. */
  BAD_INPUT: 'BAD_INPUT',
  /** A step input refers to a value the state doesn't have (e.g. a field missing in a previous output). */
  MISSING_VALUE: 'MISSING_VALUE',
  COMMAND_TIMEOUT: 'COMMAND_TIMEOUT',
  FLOW_CANCELLED: 'FLOW_CANCELLED',
  FLOW_FAILED: 'FLOW_FAILED',
  /** The flow definition is invalid (shape, bad reference, duplicate key, not a command). */
  FLOW_DEFINITION: 'FLOW_DEFINITION',
  /** The run input doesn't match the flow's `<param>`s. */
  FLOW_INPUT: 'FLOW_INPUT',
  /** ScrapePageCommand: the URL is a file (PDF…), not an HTML page. */
  NOT_HTML: 'NOT_HTML',
  /** ScrapePageCommand: the target answered 4xx (allowHttpErrors not set). */
  HTTP_STATUS: 'HTTP_STATUS',
  /** SendMailCommand: the SMTP server refused the message (5xx). */
  MAIL_REJECTED: 'MAIL_REJECTED',
} as const;
export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE];

/** Retry/timeout settings. Precedence: step > command.options > FLOW_* config defaults. */
export interface CommandOptions {
  /** Retries after the first attempt (attempts = retries + 1). */
  retries?: number;
  /** Limit of one attempt in ms; on expiry ctx.signal aborts and the attempt fails with CommandTimeoutError. */
  timeoutMs?: number;
  /** First retry delay (doubled per retry, with jitter). */
  retryDelayMs?: number;
  maxRetryDelayMs?: number;
}

/** What a command gets besides its input. */
export interface CommandContext {
  readonly runId: string;
  readonly flow: string;
  /** Key of the step in the flow (the name its output is stored under). */
  readonly step: string;
  /** 1-based. */
  readonly attempt: number;
  readonly maxAttempts: number;
  /** Aborted on timeout or when the run is cancelled — pass it on and stop early. */
  readonly signal: AbortSignal;
  /** Logger with run/flow/step/attempt fields already set. */
  readonly logger: Logger;
  /** Everything produced so far: the flow input plus the outputs of all previous steps, by step key. */
  readonly state: Readonly<Record<string, unknown>>;
}

/**
 * One unit of work. Implement it as an `@injectable()` class: dependencies come through the constructor
 * (`@inject(SomeService)` — resolved from your app's container), the input is what the step's `input` builds
 * (default: the whole state),
 * the returned value is stored in the state under the step key.
 */
export interface Command<I = unknown, O = unknown> {
  /** Defaults for this command; the step can override them. */
  readonly options?: CommandOptions;
  execute(input: I, ctx: CommandContext): Promise<O>;
  /** Override the default retry decision (see isRetryable in flow-errors). */
  isRetryable?(error: unknown): boolean;
}

/** A command class (resolved from the DI container, so its constructor injections work). */
export type CommandClass<I = unknown, O = unknown> = abstract new (...args: never[]) => Command<I, O>;

/** What a step runs: a command class (resolved from the DI container) or a ready instance (e.g. new FunctionCommand(...)). */
export type CommandRef<I = unknown, O = unknown> = CommandClass<I, O> | Command<I, O>;

/** Kind of a param value (checked when a run starts). */
export const VALUE_TYPE = { STRING: 'string', NUMBER: 'number', BOOLEAN: 'boolean', JSON: 'json' } as const;
export type ValueType = (typeof VALUE_TYPE)[keyof typeof VALUE_TYPE];

/** The state as a field function sees it: the run input plus the outputs of the steps so far, by key (shape up to the flow). */
export type FlowState = Readonly<Record<string, any>>;

/** One property of a step input, as written in a flow file. */
export type FieldConfig =
  /** A value from the state (dotted path: "page.finalUrl"); missing → MISSING_VALUE, unless optional. */
  | { readonly from: string; readonly optional?: boolean }
  /** A literal. */
  | { readonly value: unknown }
  /** Computed from the state in plain JS: `(s) => 'doc:' + s.report.symbol`. */
  | ((state: FlowState) => unknown);

/** A value the caller passes into the run, as written in a flow file. */
export interface ParamConfig {
  readonly required?: boolean;
  /** Default `string`. */
  readonly type?: ValueType;
  readonly default?: unknown;
  readonly description?: string;
}

/** One step, as written in a flow file. */
export interface StepConfig extends CommandOptions {
  /** Name the output is stored under in the state. Default: the command's name (class name). */
  readonly key?: string;
  readonly command: CommandRef<never, unknown>;
  /** The step input is (a copy of) this value of the state. Without it and without `input`: the whole state. */
  readonly inputFrom?: string;
  /** The step input is an object with these properties (names may be dotted paths: "headers.Accept-Language"). */
  readonly input?: Readonly<Record<string, FieldConfig>>;
  readonly description?: string;
}

/**
 * A flow as written in a `*.flow.ts` file: `export const myFlow = new Flow({ name, params, steps })`.
 * JSON-like data plus the command classes (and plain functions where a value is computed).
 */
export interface FlowConfig {
  readonly name: string;
  readonly description?: string;
  /** Stored with every run, sent as tags with error reports. */
  readonly tags?: Readonly<Record<string, string>>;
  readonly params?: Readonly<Record<string, ParamConfig>>;
  readonly steps: readonly StepConfig[];
}

/** A param after validation. */
export interface FlowParam {
  readonly name: string;
  readonly required: boolean;
  readonly type: ValueType;
  readonly default?: unknown;
}

/** A field after validation (`name` may be a dotted path). */
export type InputField =
  | { readonly name: string; readonly from: string; readonly optional: boolean }
  | { readonly name: string; readonly value: unknown }
  | { readonly name: string; readonly compute: (state: FlowState) => unknown };

/** How a step builds its input; undefined on the step = the whole state. */
export interface InputSpec {
  readonly from?: string;
  readonly fields: readonly InputField[];
}

/** A step after validation. */
export interface StepDefinition {
  readonly key: string;
  readonly command: CommandRef;
  /** Class name or FunctionCommand name — for logs, stored runs and reports. */
  readonly commandName: string;
  readonly options: CommandOptions;
  readonly input?: InputSpec;
  readonly description?: string;
}

/** A flow after validation (Flow). */
export interface FlowDefinition {
  readonly name: string;
  readonly tags: Readonly<Record<string, string>>;
  readonly params: readonly FlowParam[];
  readonly steps: readonly StepDefinition[];
  readonly description?: string;
}

export interface SerializedError {
  name: string;
  message: string;
  code?: string;
  retryable: boolean;
  stack?: string;
  cause?: SerializedError;
}

export interface AttemptReport {
  attempt: number;
  startedAt: string;
  durationMs: number;
  outcome: AttemptOutcome;
  error?: SerializedError;
  /** Delay before the next attempt, when there is one. */
  retryInMs?: number;
}

export interface StepReport {
  key: string;
  command: string;
  status: StepStatus;
  attempts: AttemptReport[];
  durationMs: number;
  /** Shortened output (FLOW_MAX_STORED_CHARS). */
  output?: unknown;
  error?: SerializedError;
}

export interface FlowRunResult<S = Record<string, unknown>> {
  runId: string;
  flow: string;
  status: FinalRunStatus;
  /** Full state (input + outputs); on failure: up to the failed step. */
  state: S;
  steps: StepReport[];
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  /** The final error (when status = failed). */
  error?: SerializedError;
  /** The error object itself, for rethrowing (not stored). */
  cause?: unknown;
  /** Error report event id (LightyErrors), when reported. */
  reportEventId?: string;
}

export interface RunOptions {
  /** Cancels the run: the current attempt's signal aborts and no further step starts. */
  signal?: AbortSignal;
  /** Provide your own id (e.g. idempotency key); default random UUID. */
  runId?: string;
}

/** Outcome of executing one step with retries (CommandExecutor). */
export type StepExecution =
  | { ok: true; value: unknown; attempts: AttemptReport[]; durationMs: number }
  | { ok: false; error: unknown; attempts: AttemptReport[]; durationMs: number };

/** Called by CommandExecutor after every failed attempt (stored + reported by FlowRunner). */
export type AttemptFailedListener = (report: AttemptReport, error: unknown, final: boolean) => Promise<void> | void;

export interface ResolvedStepPolicy {
  maxAttempts: number;
  timeoutMs: number;
  retryDelayMs: number;
  maxRetryDelayMs: number;
}
