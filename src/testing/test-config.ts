import { ConfigLoader } from '../config/config-loader.js';
import type { ScrapmeConfig } from '../config/config.models.js';
import { LOG_LEVEL } from '../logging/logger.models.js';

/** Config for tests: zod defaults + fast retries + silent logs, never .env. */
export class TestConfig {
  /** The API secret FakeScrapAnything accepts. */
  public static readonly API_SECRET = 'test-secret';

  /** Override with env-style keys: `TestConfig.create({ FLOW_RETRIES: '0' })`. */
  public static create(overrides: Record<string, string> = {}): ScrapmeConfig {
    return ConfigLoader.load({
      LOG_LEVEL: LOG_LEVEL.SILENT,
      FLOW_RETRIES: '2',
      FLOW_TIMEOUT_MS: '1000',
      FLOW_RETRY_DELAY_MS: '1',
      FLOW_RETRY_MAX_DELAY_MS: '5',
      SCRAP_ANYTHING_URL: 'http://127.0.0.1:9',
      SCRAP_ANYTHING_SECRET: TestConfig.API_SECRET,
      SCRAP_ANYTHING_REQUEST_TIMEOUT_MS: '2000',
      SCRAP_ANYTHING_POLL_INTERVAL_MS: '5',
      SCRAP_ANYTHING_WAIT_TIMEOUT_MS: '2000',
      SCRAPE_STEP_TIMEOUT_MS: '3000',
      SCRAPE_STEP_RETRIES: '1',
      MAIL_TO: 'owner@test.local',
      LIGHTY_FLUSH_TIMEOUT_MS: '1000',
      ...overrides,
    });
  }
}
