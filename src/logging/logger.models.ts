/** Levels of log lines, in order of importance. */
export const LINE_LEVEL = { DEBUG: 'debug', INFO: 'info', WARN: 'warn', ERROR: 'error' } as const;
export type LineLevel = (typeof LINE_LEVEL)[keyof typeof LINE_LEVEL];

/** Thresholds for LOG_LEVEL: a line level, or `silent` (tests). */
export const LOG_LEVEL = { ...LINE_LEVEL, SILENT: 'silent' } as const;
export type LogLevel = (typeof LOG_LEVEL)[keyof typeof LOG_LEVEL];

/** Lowest to highest; a line is written when its level is at or above the threshold. */
export const LOG_LEVELS = [LOG_LEVEL.DEBUG, LOG_LEVEL.INFO, LOG_LEVEL.WARN, LOG_LEVEL.ERROR, LOG_LEVEL.SILENT] as const;

export type LogFields = Record<string, unknown>;

/** Where log lines go (process.stdout / process.stderr by default; tests pass their own). */
export interface LogSink {
  out(line: string): void;
  err(line: string): void;
}
