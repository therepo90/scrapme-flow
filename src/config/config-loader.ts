import { z } from 'zod';
import type { ScrapmeConfig } from './config.models.js';
import { ConfigSchema, type ParsedEnv } from './config.schema.js';
import { Urls } from '../util/url.js';

export class ConfigError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** The only place that reads environment variables. Empty strings count as "not set" (default applies). */
export class ConfigLoader {
  public static load(env: Record<string, string | undefined> = process.env): ScrapmeConfig {
    const cleaned: Record<string, string> = {};
    for (const key of Object.keys(ConfigSchema.env.shape)) {
      const value = env[key];
      if (value !== undefined && value.trim() !== '') cleaned[key] = value;
    }
    const parsed = ConfigSchema.env.safeParse(cleaned);
    if (!parsed.success) throw new ConfigError(`Invalid scrapme configuration:\n${z.prettifyError(parsed.error)}`);
    return ConfigLoader.deepFreeze(ConfigLoader.toConfig(parsed.data));
  }

  private static toConfig(e: ParsedEnv): ScrapmeConfig {
    return {
      logLevel: e.LOG_LEVEL,
      scrapAnything: {
        url: e.SCRAP_ANYTHING_URL,
        secret: e.SCRAP_ANYTHING_SECRET,
        requestTimeoutMs: e.SCRAP_ANYTHING_REQUEST_TIMEOUT_MS,
        pollIntervalMs: e.SCRAP_ANYTHING_POLL_INTERVAL_MS,
        waitTimeoutMs: e.SCRAP_ANYTHING_WAIT_TIMEOUT_MS,
      },
      scrape: { stepTimeoutMs: e.SCRAPE_STEP_TIMEOUT_MS, stepRetries: e.SCRAPE_STEP_RETRIES },
      couch: {
        url: Urls.withoutTrailingSlash(e.COUCHDB_URL),
        publicUrl: Urls.withoutTrailingSlash(e.COUCHDB_PUBLIC_URL || e.COUCHDB_URL),
        user: e.COUCHDB_USER,
        password: e.COUCHDB_PASSWORD,
        db: e.COUCHDB_DB,
        runsDb: e.COUCHDB_RUNS_DB,
        timeoutMs: e.COUCHDB_TIMEOUT_MS,
        retryLimit: e.COUCHDB_RETRY_LIMIT,
      },
      smtp: {
        host: e.SMTP_HOST,
        port: e.SMTP_PORT,
        secure: e.SMTP_SECURE,
        user: e.SMTP_USER,
        password: e.SMTP_PASSWORD,
        timeoutMs: e.SMTP_TIMEOUT_MS,
      },
      mail: { from: e.MAIL_FROM, to: e.MAIL_TO, uiUrl: e.MAIL_UI_URL },
      lighty: {
        dsn: e.LIGHTY_DSN,
        environment: e.LIGHTY_ENVIRONMENT,
        release: e.LIGHTY_RELEASE,
        flushTimeoutMs: e.LIGHTY_FLUSH_TIMEOUT_MS,
      },
      flow: {
        retries: e.FLOW_RETRIES,
        timeoutMs: e.FLOW_TIMEOUT_MS,
        retryDelayMs: e.FLOW_RETRY_DELAY_MS,
        maxRetryDelayMs: e.FLOW_RETRY_MAX_DELAY_MS,
        saveRuns: e.FLOW_SAVE_RUNS,
        maxStoredChars: e.FLOW_MAX_STORED_CHARS,
      },
    };
  }

  private static deepFreeze<T>(value: T): T {
    if (value && typeof value === 'object') {
      for (const v of Object.values(value)) ConfigLoader.deepFreeze(v);
      Object.freeze(value);
    }
    return value;
  }
}
