import { ConfigLoader } from '../config/config-loader.js';
import type { ScrapmeConfig } from '../config/config.models.js';
import { LOG_LEVEL } from '../logging/logger.models.js';

/**
 * Config for tests: zod defaults + fast retries + silent logs, never .env. Override with env-style keys:
 *   testConfig({ FLOW_RETRIES: '0' })
 */
export function testConfig(overrides: Record<string, string> = {}): ScrapmeConfig {
  return ConfigLoader.load({
    LOG_LEVEL: LOG_LEVEL.SILENT,
    FLOW_RETRIES: '2',
    FLOW_TIMEOUT_MS: '1000',
    FLOW_RETRY_DELAY_MS: '1',
    FLOW_RETRY_MAX_DELAY_MS: '5',
    SCRAP_ANYTHING_URL: 'http://127.0.0.1:9',
    SCRAP_ANYTHING_SECRET: FAKE_API_SECRET,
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

/** The API secret FakeScrapAnything accepts. */
export const FAKE_API_SECRET = 'test-secret';
