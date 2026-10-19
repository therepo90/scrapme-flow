import { z } from 'zod';
import { MONITOR_LOG_LEVEL, type MonitorConfig } from './monitor.models.js';

/** The environment is invalid (the process exits with this message). */
export class MonitorConfigError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'MonitorConfigError';
  }
}

/**
 * The monitor is an app: it reads its settings from the environment (`.env` locally, App Configs on CapRover).
 * Keys and defaults: monitor/.env.example.
 */
export class MonitorConfigLoader {
  private static readonly PRODUCTION = 'production';
  private static readonly MIN_PASSWORD = 8;
  private static readonly int = (min: number, max = Number.MAX_SAFE_INTEGER) => z.coerce.number().int().min(min).max(max);
  /** Empty strings count as "not set". */
  private static readonly optional = z.string().trim().transform((v) => v || undefined).optional();

  private static readonly schema = z.object({
    NODE_ENV: z.string().optional(),
    PORT: MonitorConfigLoader.int(0, 65_535).default(3100),
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    COUCHDB_URL: z.url().default('http://localhost:5985'),
    COUCHDB_USER: z.string().default('admin'),
    COUCHDB_PASSWORD: z.string().default('admin'),
    COUCHDB_RUNS_DB: z.string().min(1).default('scrapme_runs'),
    COUCHDB_PUBLIC_URL: MonitorConfigLoader.optional,
    COUCHDB_TIMEOUT_MS: MonitorConfigLoader.int(1).default(15_000),
    MONITOR_USER: z.string().trim().min(1).default('admin'),
    MONITOR_PASSWORD: MonitorConfigLoader.optional,
    LOG_LEVEL: z.enum(MONITOR_LOG_LEVEL).default(MONITOR_LOG_LEVEL.INFO),
  });

  public static load(env: NodeJS.ProcessEnv = process.env): MonitorConfig {
    const parsed = MonitorConfigLoader.schema.safeParse(env);
    if (!parsed.success) throw new MonitorConfigError('Invalid configuration:\n' + z.prettifyError(parsed.error));
    const e = parsed.data;
    if (e.MONITOR_PASSWORD !== undefined && e.MONITOR_PASSWORD.length < MonitorConfigLoader.MIN_PASSWORD) {
      throw new MonitorConfigError('MONITOR_PASSWORD must have at least ' + MonitorConfigLoader.MIN_PASSWORD + ' characters');
    }
    if (e.NODE_ENV === MonitorConfigLoader.PRODUCTION && e.MONITOR_PASSWORD === undefined) {
      throw new MonitorConfigError('MONITOR_PASSWORD is required in production (the monitor would be open to anyone)');
    }
    const trim = (url: string): string => url.replace(/\/+$/, '');
    return {
      port: e.PORT,
      host: e.HOST,
      couch: {
        url: trim(e.COUCHDB_URL),
        user: e.COUCHDB_USER,
        password: e.COUCHDB_PASSWORD,
        runsDb: e.COUCHDB_RUNS_DB,
        publicUrl: e.COUCHDB_PUBLIC_URL ? trim(e.COUCHDB_PUBLIC_URL) : e.NODE_ENV === MonitorConfigLoader.PRODUCTION ? null : trim(e.COUCHDB_URL),
        timeoutMs: e.COUCHDB_TIMEOUT_MS,
      },
      login: e.MONITOR_PASSWORD === undefined ? null : { user: e.MONITOR_USER, password: e.MONITOR_PASSWORD },
      logLevel: e.LOG_LEVEL,
    };
  }
}
