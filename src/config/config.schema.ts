import { z } from 'zod';
import { LOG_LEVEL, LOG_LEVELS } from '../logging/logger.models.js';
import { DsnCheck } from './dsn-check.js';

/** The zod schema of every setting, with its default. Documented in .env.example. */
export class ConfigSchema {
  /**
   * CouchDB's own rule for database names (docs.couchdb.org, "PUT /{db}"). It is a rule about characters, so a
   * regex is the clearest way to state it.
   */
  private static readonly COUCH_DB_NAME = /^[a-z][a-z0-9_$()+/-]*$/;
  private static readonly TRUE_VALUES = ['true', '1', 'yes'] as const;
  private static readonly FALSE_VALUES = ['false', '0', 'no'] as const;
  private static readonly LIST_SEPARATOR = ',';

  private static int(def: number, min = 0) {
    return z.coerce.number().int().min(min).default(def);
  }

  private static str(def: string) {
    return z.string().trim().default(def);
  }

  private static bool(def: boolean) {
    const C = ConfigSchema;
    return z
      .enum([...C.TRUE_VALUES, ...C.FALSE_VALUES])
      .default(def ? C.TRUE_VALUES[0] : C.FALSE_VALUES[0])
      .transform((v) => (C.TRUE_VALUES as readonly string[]).includes(v));
  }

  private static couchDbName(def: string) {
    return z.string().regex(ConfigSchema.COUCH_DB_NAME, 'CouchDB names: lowercase letters, digits and _$()+/-, starting with a letter').default(def);
  }

  private static list(def: string) {
    return z
      .string()
      .default(def)
      .transform((v) => v.split(ConfigSchema.LIST_SEPARATOR).map((s) => s.trim()).filter(Boolean));
  }

  public static readonly env = z
    .object({
      LOG_LEVEL: z.enum(LOG_LEVELS).default(LOG_LEVEL.INFO),

      SCRAP_ANYTHING_URL: z.url().default('http://localhost:3000'),
      SCRAP_ANYTHING_SECRET: ConfigSchema.str(''),
      SCRAP_ANYTHING_REQUEST_TIMEOUT_MS: ConfigSchema.int(30_000, 1),
      SCRAP_ANYTHING_POLL_INTERVAL_MS: ConfigSchema.int(2_000, 1),
      SCRAP_ANYTHING_WAIT_TIMEOUT_MS: ConfigSchema.int(600_000, 1),
      SCRAPE_STEP_TIMEOUT_MS: ConfigSchema.int(660_000, 1),
      SCRAPE_STEP_RETRIES: ConfigSchema.int(1),

      COUCHDB_URL: z.url().default('http://localhost:5984'),
      COUCHDB_PUBLIC_URL: ConfigSchema.str(''),
      COUCHDB_USER: ConfigSchema.str('admin'),
      COUCHDB_PASSWORD: ConfigSchema.str('admin'),
      COUCHDB_DB: ConfigSchema.couchDbName('scrapme'),
      COUCHDB_RUNS_DB: ConfigSchema.couchDbName('scrapme_runs'),
      COUCHDB_TIMEOUT_MS: ConfigSchema.int(15_000, 1),
      COUCHDB_RETRY_LIMIT: ConfigSchema.int(2),

      SMTP_HOST: ConfigSchema.str('localhost'),
      SMTP_PORT: ConfigSchema.int(1025, 1),
      SMTP_SECURE: ConfigSchema.bool(false),
      SMTP_USER: ConfigSchema.str(''),
      SMTP_PASSWORD: ConfigSchema.str(''),
      SMTP_TIMEOUT_MS: ConfigSchema.int(10_000, 1),
      MAIL_FROM: ConfigSchema.str('scrapme <scrapme@localhost>'),
      MAIL_TO: ConfigSchema.list('owner@localhost'),
      MAIL_UI_URL: ConfigSchema.str('http://localhost:8025'),

      LIGHTY_DSN: ConfigSchema.str(''),
      LIGHTY_ENVIRONMENT: ConfigSchema.str('development'),
      LIGHTY_RELEASE: ConfigSchema.str('scrapme@0.1.0'),
      LIGHTY_FLUSH_TIMEOUT_MS: ConfigSchema.int(5_000, 1),

      FLOW_RETRIES: ConfigSchema.int(2),
      FLOW_TIMEOUT_MS: ConfigSchema.int(60_000, 1),
      FLOW_RETRY_DELAY_MS: ConfigSchema.int(1_000),
      FLOW_RETRY_MAX_DELAY_MS: ConfigSchema.int(30_000),
      FLOW_SAVE_RUNS: ConfigSchema.bool(true),
      FLOW_MAX_STORED_CHARS: ConfigSchema.int(2_000, 100),
    })
    .refine((e) => e.SCRAPE_STEP_TIMEOUT_MS > e.SCRAP_ANYTHING_WAIT_TIMEOUT_MS, {
      message: 'SCRAPE_STEP_TIMEOUT_MS must be greater than SCRAP_ANYTHING_WAIT_TIMEOUT_MS (the step waits for the server job)',
      path: ['SCRAPE_STEP_TIMEOUT_MS'],
    })
    .refine((e) => e.FLOW_RETRY_MAX_DELAY_MS >= e.FLOW_RETRY_DELAY_MS, {
      message: 'FLOW_RETRY_MAX_DELAY_MS must be >= FLOW_RETRY_DELAY_MS',
      path: ['FLOW_RETRY_MAX_DELAY_MS'],
    })
    .refine((e) => !e.LIGHTY_DSN || DsnCheck.isValid(e.LIGHTY_DSN), {
      message: 'LIGHTY_DSN must look like https://<project-key>@<host>/<project>',
      path: ['LIGHTY_DSN'],
    });
}

export type ParsedEnv = z.infer<typeof ConfigSchema.env>;
