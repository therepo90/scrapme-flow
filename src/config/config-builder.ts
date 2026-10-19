import { z } from 'zod';
import { LOG_LEVEL, LOG_LEVELS } from '../logging/logger.models.js';
import { Urls } from '../util/url.js';
import type { ScrapmeConfig, ServiceOptions } from './config.models.js';
import { DsnCheck } from './dsn-check.js';

/** The services given to Scrapme.create are invalid (thrown by Scrapme.create). */
export class ConfigError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** Checks the services an app gives to Scrapme.create (zod), fills in defaults and freezes the result. */
export class ConfigBuilder {
  /**
   * CouchDB's own rule for database names (docs.couchdb.org, "PUT /{db}"). It is a rule about characters, so a
   * regex is the clearest way to state it.
   */
  private static readonly COUCH_DB_NAME = /^[a-z][a-z0-9_$()+/-]*$/;
  private static readonly STEP_TIMEOUT_MARGIN_MS = 60_000;
  private static readonly SMTP_PORT = 587;
  private static readonly SMTPS_PORT = 465;
  /** pg-boss schema names go into SQL as identifiers. */
  private static readonly SQL_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
  private static readonly QUEUE_PREFIX = 'scrapme_';

  private static readonly ms = (min = 0) => z.number().int().min(min);
  private static readonly dbName = z.string().regex(ConfigBuilder.COUCH_DB_NAME, 'CouchDB names: lowercase letters, digits and _$()+/-, starting with a letter');

  private static readonly schema = z.strictObject({
    logLevel: z.enum(LOG_LEVELS).default(LOG_LEVEL.INFO),
    defaults: z
      .strictObject({
        retries: ConfigBuilder.ms().default(3),
        timeoutMs: ConfigBuilder.ms(1).default(60_000),
        retryDelayMs: ConfigBuilder.ms().default(1_000),
        maxRetryDelayMs: ConfigBuilder.ms().default(30_000),
        maxStoredChars: ConfigBuilder.ms(100).default(2_000),
      })
      .default({ retries: 3, timeoutMs: 60_000, retryDelayMs: 1_000, maxRetryDelayMs: 30_000, maxStoredChars: 2_000 })
      .refine((d) => d.maxRetryDelayMs >= d.retryDelayMs, { message: 'maxRetryDelayMs must be >= retryDelayMs' }),
    postgres: z.strictObject({
      connectionString: z.string().refine((v) => URL.canParse(v), 'must be a postgres:// URL'),
      schema: z.string().regex(ConfigBuilder.SQL_IDENTIFIER, 'letters, digits and _ only').default('scrapme'),
    }),
    queue: z
      .strictObject({
        prefix: z.string().regex(ConfigBuilder.SQL_IDENTIFIER, 'letters, digits and _ only').default(ConfigBuilder.QUEUE_PREFIX),
        retries: ConfigBuilder.ms().default(3),
        retryDelaySeconds: ConfigBuilder.ms().default(30),
        retryBackoff: z.boolean().default(true),
        timeoutSeconds: ConfigBuilder.ms(1).default(3_600),
        concurrency: ConfigBuilder.ms(1).default(1),
        // pg-boss: at least 0.5 s
        pollingIntervalSeconds: z.number().min(0.5).default(2),
        retentionDays: ConfigBuilder.ms(1).default(7),
        shutdownTimeoutMs: ConfigBuilder.ms(0).default(30_000),
      })
      .default({ prefix: ConfigBuilder.QUEUE_PREFIX, retries: 3, retryDelaySeconds: 30, retryBackoff: true, timeoutSeconds: 3_600, concurrency: 1, pollingIntervalSeconds: 2, retentionDays: 7, shutdownTimeoutMs: 30_000 }),
    monitor: z.strictObject({ port: ConfigBuilder.ms(0).max(65_535), host: z.string().default('127.0.0.1') }).optional(),
    scrapAnything: z
      .strictObject({
        url: z.url(),
        apiSecret: z.string().min(1, 'apiSecret is required (API_SECRET of scrap-anything)'),
        requestTimeoutMs: ConfigBuilder.ms(1).default(30_000),
        pollIntervalMs: ConfigBuilder.ms(1).default(2_000),
        waitTimeoutMs: ConfigBuilder.ms(1).default(600_000),
        stepTimeoutMs: ConfigBuilder.ms(1).optional(),
        stepRetries: ConfigBuilder.ms().default(1),
      })
      .transform((s) => ({ ...s, url: Urls.withoutTrailingSlash(s.url), stepTimeoutMs: s.stepTimeoutMs ?? s.waitTimeoutMs + ConfigBuilder.STEP_TIMEOUT_MARGIN_MS }))
      .refine((s) => s.stepTimeoutMs > s.waitTimeoutMs, { message: 'stepTimeoutMs must be greater than waitTimeoutMs (the step waits for the server job)' })
      .optional(),
    couch: z
      .strictObject({
        url: z.url(),
        user: z.string(),
        password: z.string(),
        db: ConfigBuilder.dbName.default('scrapme'),
        runsDb: ConfigBuilder.dbName.default('scrapme_runs'),
        publicUrl: z.url().optional(),
        timeoutMs: ConfigBuilder.ms(1).default(15_000),
        retryLimit: ConfigBuilder.ms().default(2),
      })
      .transform((c) => ({ ...c, url: Urls.withoutTrailingSlash(c.url), publicUrl: Urls.withoutTrailingSlash(c.publicUrl ?? c.url) })),
    mail: z
      .strictObject({
        host: z.string().min(1),
        port: ConfigBuilder.ms(1).optional(),
        secure: z.boolean().default(false),
        user: z.string().optional(),
        password: z.string().optional(),
        timeoutMs: ConfigBuilder.ms(1).default(10_000),
        from: z.string().min(1),
        to: z.array(z.string().min(1)).default([]),
      })
      .transform((m) => ({ ...m, port: m.port ?? (m.secure ? ConfigBuilder.SMTPS_PORT : ConfigBuilder.SMTP_PORT), user: m.user ?? null, password: m.password ?? null }))
      .optional(),
    lighty: z
      .strictObject({
        dsn: z.string().refine((dsn) => DsnCheck.isValid(dsn), 'must look like https://<project-key>@<host>/<project>'),
        environment: z.string().default('production'),
        release: z.string().default('scrapme'),
        flushTimeoutMs: ConfigBuilder.ms(1).default(5_000),
      })
      .optional(),
  });

  public static build(options: ServiceOptions): ScrapmeConfig {
    const parsed = ConfigBuilder.schema.safeParse(options);
    if (!parsed.success) throw new ConfigError(`Invalid scrapme options:\n${z.prettifyError(parsed.error)}`);
    const o = parsed.data;
    return ConfigBuilder.deepFreeze({
      logLevel: o.logLevel,
      flow: o.defaults,
      postgres: o.postgres,
      queue: o.queue,
      monitor: o.monitor ?? null,
      scrapAnything: o.scrapAnything ?? null,
      couch: o.couch,
      mail: o.mail ?? null,
      lighty: o.lighty ?? null,
    });
  }

  private static deepFreeze<T>(value: T): T {
    if (value && typeof value === 'object') {
      for (const v of Object.values(value)) ConfigBuilder.deepFreeze(v);
      Object.freeze(value);
    }
    return value;
  }
}
