import { LINE_LEVEL, LOG_LEVELS, type LineLevel, type LogFields, type LogLevel, type LogSink } from './logger.models.js';

/** Structured JSON-lines logger (stdout, warn/error to stderr). Create children for per-component / per-run context. */
export class Logger {
  public static readonly PROCESS_SINK: LogSink = {
    out: (line) => process.stdout.write(line),
    err: (line) => process.stderr.write(line),
  };

  private readonly threshold: number;

  public constructor(
    private readonly level: LogLevel,
    private readonly base: LogFields = {},
    private readonly sink: LogSink = Logger.PROCESS_SINK,
  ) {
    this.threshold = LOG_LEVELS.indexOf(level);
  }

  public child(extra: LogFields): Logger {
    return new Logger(this.level, { ...this.base, ...extra }, this.sink);
  }

  public debug(msg: string, fields?: LogFields): void {
    this.write(LINE_LEVEL.DEBUG, msg, fields);
  }

  public info(msg: string, fields?: LogFields): void {
    this.write(LINE_LEVEL.INFO, msg, fields);
  }

  public warn(msg: string, fields?: LogFields): void {
    this.write(LINE_LEVEL.WARN, msg, fields);
  }

  public error(msg: string, fields?: LogFields): void {
    this.write(LINE_LEVEL.ERROR, msg, fields);
  }

  private write(level: LineLevel, msg: string, fields: LogFields = {}): void {
    if (LOG_LEVELS.indexOf(level) < this.threshold) return;
    const line: LogFields = { t: new Date().toISOString(), level, msg };
    for (const [k, v] of Object.entries({ ...this.base, ...fields })) {
      if (v !== undefined) line[k] = Logger.serialize(v);
    }
    const text = `${JSON.stringify(line)}\n`;
    if (level === LINE_LEVEL.ERROR || level === LINE_LEVEL.WARN) this.sink.err(text);
    else this.sink.out(text);
  }

  private static serialize(value: unknown): unknown {
    if (value instanceof Error) {
      const e = value as Error & { code?: string };
      return { name: e.name, message: e.message, code: e.code, stack: e.stack };
    }
    return value;
  }
}
