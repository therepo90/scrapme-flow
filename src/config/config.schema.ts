import { z } from 'zod';
import { LOG_LEVEL, LOG_LEVELS } from '../logging/logger.models.js';
import { DsnCheck } from './dsn-check.js';

/**
 * CouchDB's own rule for database names (docs.couchdb.org, "PUT /{db}"). It is a rule about characters, so a
 * regex is the clearest way to state it.
 */
const COUCH_DB_NAME = /^[a-z][a-z0-9_$()+/-]*$/;
const TRUE_VALUES = ['true', '1', 'yes'] as const;
const FALSE_VALUES = ['false', '0', 'no'] as const;
const LIST_SEPARATOR = ',';

const int = (def: number, min = 0) => z.coerce.number().int().min(min).default(def);
const str = (def: string) => z.string().trim().default(def);
const bool = (def: boolean) =>
  z
    .enum([...TRUE_VALUES, ...FALSE_VALUES])
    .default(def ? TRUE_VALUES[0] : FALSE_VALUES[0])
    .transform((v) => (TRUE_VALUES as readonly string[]).includes(v));
const couchDbName = (def: string) => z.string().regex(COUCH_DB_NAME, 'CouchDB names: lowercase letters, digits and _$()+/-, starting with a letter').default(def);
const list = (def: string) =>
  z
    .string()
    .default(def)
    .transform((v) => v.split(LIST_SEPARATOR).map((s) => s.trim()).filter(Boolean));

/** Every setting with its default. Documented in .env.example. */
export const envSchema = z
  .object({
    LOG_LEVEL: z.enum(LOG_LEVELS).default(LOG_LEVEL.INFO),

    SCRAP_ANYTHING_URL: z.url().default('http://localhost:3000'),
    SCRAP_ANYTHING_SECRET: str(''),
    SCRAP_ANYTHING_REQUEST_TIMEOUT_MS: int(30_000, 1),
    SCRAP_ANYTHING_POLL_INTERVAL_MS: int(2_000, 1),
    SCRAP_ANYTHING_WAIT_TIMEOUT_MS: int(600_000, 1),
    SCRAPE_STEP_TIMEOUT_MS: int(660_000, 1),
    SCRAPE_STEP_RETRIES: int(1),

    COUCHDB_URL: z.url().default('http://localhost:5984'),
    COUCHDB_PUBLIC_URL: str(''),
    COUCHDB_USER: str('admin'),
    COUCHDB_PASSWORD: str('admin'),
    COUCHDB_DB: couchDbName('scrapme'),
    COUCHDB_RUNS_DB: couchDbName('scrapme_runs'),
    COUCHDB_TIMEOUT_MS: int(15_000, 1),
    COUCHDB_RETRY_LIMIT: int(2),

    SMTP_HOST: str('localhost'),
    SMTP_PORT: int(1025, 1),
    SMTP_SECURE: bool(false),
    SMTP_USER: str(''),
    SMTP_PASSWORD: str(''),
    SMTP_TIMEOUT_MS: int(10_000, 1),
    MAIL_FROM: str('scrapme <scrapme@localhost>'),
    MAIL_TO: list('owner@localhost'),
    MAIL_UI_URL: str('http://localhost:8025'),

    LIGHTY_DSN: str(''),
    LIGHTY_ENVIRONMENT: str('development'),
    LIGHTY_RELEASE: str('scrapme@0.1.0'),
    LIGHTY_FLUSH_TIMEOUT_MS: int(5_000, 1),

    FLOW_RETRIES: int(2),
    FLOW_TIMEOUT_MS: int(60_000, 1),
    FLOW_RETRY_DELAY_MS: int(1_000),
    FLOW_RETRY_MAX_DELAY_MS: int(30_000),
    FLOW_SAVE_RUNS: bool(true),
    FLOW_MAX_STORED_CHARS: int(2_000, 100),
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

export type ParsedEnv = z.infer<typeof envSchema>;
