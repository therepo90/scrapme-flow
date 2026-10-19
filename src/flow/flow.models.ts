import type { Logger } from '../logging/logger.js';

/**
 * Status of a run (stored in its run document). queued → running → succeeded | retrying (pg-boss runs the whole
 * flow again later) | failed (no attempts left, or a permanent error).
 */
export const RUN_STATUS = { QUEUED: 'queued', RUNNING: 'running', RETRYING: 'retrying', SUCCEEDED: 'succeeded', FAILED: 'failed' } as const;
export type RunStatus = (typeof RUN_STATUS)[keyof typeof RUN_STATUS];
/** A run in one of these never changes again. */
export const FINAL_RUN_STATUSES: readonly RunStatus[] = [RUN_STATUS.SUCCEEDED, RUN_STATUS.FAILED];

/** Status of one step of a run. A failed step becomes running again when the flow is retried. */
export const STEP_STATUS = { PENDING: 'pending', RUNNING: 'running', SUCCEEDED: 'succeeded', FAILED: 'failed' } as const;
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
  /** A command needs a service that wasn't given to Scrapme.create (scrapAnything, couch, mail). */
  NOT_CONFIGURED: 'NOT_CONFIGURED',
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
  /** Attempt of this step within the current flow attempt, 1-based. */
  readonly attempt: number;
  readonly maxAttempts: number;
  /** Attempt of the whole flow (pg-boss job), 1-based: > 1 means pg-boss runs the flow again. */
  readonly flowAttempt: number;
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

/** How the whole flow runs on its pg-boss queue (each run = one job; a failed job runs the flow again from its first step). */
export interface FlowQueueOptions {
  /** Flow attempts after the first one (pg-boss retryLimit). Default: the `queue.retries` option (3). */
  readonly retries?: number;
  /** Delay before a flow attempt is retried (pg-boss retryDelay). Default: the `queue.retryDelaySeconds` option. */
  readonly retryDelaySeconds?: number;
  /** Double the delay on every retry (pg-boss retryBackoff). Default: the `queue.retryBackoff` option. */
  readonly retryBackoff?: boolean;
  /** One flow attempt may run this long, then pg-boss fails (and retries) it (expireInSeconds). */
  readonly timeoutSeconds?: number;
}

/**
 * A flow as written in a `*.flow.ts` file: `export const myFlow = new Flow({ name, params, steps })`.
 * JSON-like data plus the command classes (and plain functions where a value is computed).
 */
export interface FlowConfig extends FlowQueueOptions {
  /** Letters, digits, _ and -; the flow's pg-boss queue is named after it (queue prefix + name). */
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
  /** Only what the flow sets; the rest comes from Scrapme.create({ queue }). */
  readonly queue: FlowQueueOptions;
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
  /** Attempt of the step within its flow attempt. */
  attempt: number;
  flowAttempt: number;
  startedAt: string;
  durationMs: number;
  outcome: AttemptOutcome;
  error?: SerializedError;
  /** Delay before the next attempt, when there is one. */
  retryInMs?: number;
}

/** One step of a run, as stored in the run document and shown by the monitor. */
export interface StepReport {
  key: string;
  command: string;
  status: StepStatus;
  /** Every attempt, over all flow attempts (each says which flow attempt it belonged to). */
  attempts: AttemptReport[];
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  /** The output, shortened (long strings cut at defaults.maxStoredChars). */
  output?: unknown;
  error?: SerializedError;
}

/** One attempt of the whole flow (one execution of its pg-boss job). */
export interface FlowAttemptReport {
  attempt: number;
  jobId: string;
  startedAt: string;
  finishedAt?: string;
  outcome?: typeof ATTEMPT_OUTCOME.SUCCEEDED | typeof ATTEMPT_OUTCOME.FAILED;
  error?: SerializedError;
}

export interface ScheduleOptions {
  /** Your own id (e.g. an idempotency key); default random UUID. Scheduling the same id twice is refused. */
  runId?: string;
  /** Run later. */
  startAfter?: Date;
  /** Higher runs first. */
  priority?: number;
}

export interface WaitOptions {
  /** Give up after this many ms (the run goes on). Default 10 minutes. */
  timeoutMs?: number;
  /** Default 1 000. */
  pollIntervalMs?: number;
}

/** Outcome of executing one step with retries (CommandExecutor). */
export type StepExecution =
  | { ok: true; value: unknown; attempts: AttemptReport[]; durationMs: number }
  | { ok: false; error: unknown; attempts: AttemptReport[]; durationMs: number };

/** Called by CommandExecutor after every failed attempt (recorded in the run document). */
export type AttemptFailedListener = (report: AttemptReport, error: unknown, final: boolean) => Promise<void> | void;

/** Called by CommandExecutor before every attempt (the monitor shows the step as running). */
export type AttemptStartedListener = (attempt: number) => Promise<void> | void;

export interface ResolvedStepPolicy {
  maxAttempts: number;
  timeoutMs: number;
  retryDelayMs: number;
  maxRetryDelayMs: number;
}
