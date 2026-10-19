import { ConfigBuilder } from '../config/config-builder.js';
import type { CouchConfig, LightyConfig, MailConfig, ScrapmeConfig, ServiceOptions } from '../config/config.models.js';
import { LOG_LEVEL } from '../logging/logger.models.js';

/** Services for tests: fast retries, silent logs, fake addresses. Sections given in overrides are merged in. */
export class TestConfig {
  /** The API secret FakeScrapAnything accepts. */
  public static readonly API_SECRET = 'test-secret';

  /** Options for Scrapme.create / ConfigBuilder: `TestConfig.services({ scrapAnything: { url } })`. */
  public static services(overrides: TestServiceOverrides = {}): ServiceOptions {
    const base: ServiceOptions = {
      logLevel: LOG_LEVEL.SILENT,
      postgres: { connectionString: 'postgres://test:test@127.0.0.1:9/test' },
      couch: { url: 'http://127.0.0.1:9', user: 'admin', password: 'admin' },
      defaults: { retries: 2, timeoutMs: 1_000, retryDelayMs: 1, maxRetryDelayMs: 5 },
      scrapAnything: { url: 'http://127.0.0.1:9', apiSecret: TestConfig.API_SECRET, requestTimeoutMs: 2_000, pollIntervalMs: 5, waitTimeoutMs: 2_000, stepTimeoutMs: 3_000, stepRetries: 1 },
      mail: { host: '127.0.0.1', port: 9, from: 'scrapme <scrapme@test.local>', to: ['owner@test.local'], timeoutMs: 2_000 },
    };
    return {
      ...base,
      ...(overrides.logLevel ? { logLevel: overrides.logLevel } : {}),
      defaults: { ...base.defaults, ...overrides.defaults },
      scrapAnything: { ...base.scrapAnything!, ...overrides.scrapAnything },
      mail: { ...base.mail!, ...overrides.mail },
      couch: { ...base.couch, ...overrides.couch },
      ...(overrides.queue ? { queue: overrides.queue } : {}),
      ...(overrides.monitor ? { monitor: overrides.monitor } : {}),
      ...(overrides.lighty ? { lighty: overrides.lighty as LightyConfig } : {}),
    };
  }

  public static create(overrides: TestServiceOverrides = {}): ScrapmeConfig {
    return ConfigBuilder.build(TestConfig.services(overrides));
  }

  public static couch(overrides: Partial<CouchConfig> = {}): CouchConfig {
    return TestConfig.create({ couch: overrides }).couch;
  }

  public static mail(overrides: Partial<MailConfig> = {}): MailConfig {
    return TestConfig.create({ mail: overrides as TestServiceOverrides['mail'] }).mail!;
  }

  public static lighty(dsn: string): LightyConfig {
    return TestConfig.create({ lighty: { dsn } }).lighty!;
  }
}

/** Partial sections to merge into TestConfig's defaults. */
export interface TestServiceOverrides {
  logLevel?: ServiceOptions['logLevel'];
  defaults?: ServiceOptions['defaults'];
  scrapAnything?: Partial<NonNullable<ServiceOptions['scrapAnything']>>;
  couch?: Partial<NonNullable<ServiceOptions['couch']>>;
  queue?: ServiceOptions['queue'];
  monitor?: ServiceOptions['monitor'];
  mail?: Partial<NonNullable<ServiceOptions['mail']>>;
  lighty?: Partial<NonNullable<ServiceOptions['lighty']>>;
}
