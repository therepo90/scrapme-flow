import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LOG_LEVEL } from '../logging/logger.models.ts';
import { ConfigBuilder, ConfigError } from './config-builder.ts';

const REQUIRED = { postgres: { connectionString: 'postgres://u:p@localhost:5434/scrapme' }, couch: { url: 'http://couch:5984//', user: 'admin', password: 'pw' } };
const SCRAP = { url: 'http://localhost:3000/', apiSecret: 's3cret' };

describe('ConfigBuilder', () => {
  describe('build', () => {
    it('needs postgres and couch; fills in the defaults of everything else', () => {
      const config = ConfigBuilder.build(REQUIRED);

      assert.equal(config.logLevel, LOG_LEVEL.INFO);
      assert.deepEqual(config.flow, { retries: 3, timeoutMs: 60_000, retryDelayMs: 1_000, maxRetryDelayMs: 30_000, maxStoredChars: 2_000 });
      assert.equal(config.postgres.schema, 'scrapme');
      assert.deepEqual(
        { ...config.queue },
        { prefix: 'scrapme_', retries: 3, retryDelaySeconds: 30, retryBackoff: true, timeoutSeconds: 3_600, concurrency: 1, pollingIntervalSeconds: 2, retentionDays: 7, shutdownTimeoutMs: 30_000 },
      );
      assert.equal(config.couch.url, 'http://couch:5984');
      assert.equal(config.couch.publicUrl, 'http://couch:5984');
      assert.equal(config.couch.runsDb, 'scrapme_runs');
      assert.deepEqual([config.scrapAnything, config.mail, config.lighty, config.monitor], [null, null, null, null]);
    });

    it('refuses options without postgres or couch', () => {
      assert.throws(() => ConfigBuilder.build({ couch: REQUIRED.couch } as never), (err: unknown) => err instanceof ConfigError && err.message.includes('postgres'));
      assert.throws(() => ConfigBuilder.build({ postgres: REQUIRED.postgres } as never), (err: unknown) => err instanceof ConfigError && err.message.includes('couch'));
    });

    it('fills in the defaults of optional services that are given', () => {
      const config = ConfigBuilder.build({ ...REQUIRED, scrapAnything: SCRAP, monitor: { port: 3100 }, queue: { prefix: 'jobs_' } });

      assert.deepEqual(config.scrapAnything, { url: 'http://localhost:3000', apiSecret: 's3cret', requestTimeoutMs: 30_000, pollIntervalMs: 2_000, waitTimeoutMs: 600_000, stepTimeoutMs: 660_000, stepRetries: 1 });
      assert.deepEqual(config.monitor, { port: 3100, host: '127.0.0.1' });
      assert.equal(config.queue.prefix, 'jobs_');
      assert.equal(config.queue.retries, 3);
    });

    it('picks the SMTP port from secure when none is given', () => {
      assert.equal(ConfigBuilder.build({ ...REQUIRED, mail: { host: 'smtp.x', from: 'a@x' } }).mail?.port, 587);
      assert.equal(ConfigBuilder.build({ ...REQUIRED, mail: { host: 'smtp.x', from: 'a@x', secure: true } }).mail?.port, 465);
    });

    it('keeps the step timeout of ScrapePage above its wait', () => {
      assert.equal(ConfigBuilder.build({ ...REQUIRED, scrapAnything: { ...SCRAP, waitTimeoutMs: 1_000 } }).scrapAnything?.stepTimeoutMs, 61_000);
      assert.throws(() => ConfigBuilder.build({ ...REQUIRED, scrapAnything: { ...SCRAP, waitTimeoutMs: 1_000, stepTimeoutMs: 500 } }), /stepTimeoutMs/);
    });

    it('refuses invalid options with a ConfigError naming the field', () => {
      const cases: [object, string][] = [
        [{ postgres: { connectionString: 'nope' } }, 'connectionString'],
        [{ postgres: { ...REQUIRED.postgres, schema: 'my-schema' } }, 'schema'],
        [{ scrapAnything: { url: 'nope', apiSecret: 'x' } }, 'url'],
        [{ scrapAnything: { url: 'http://x', apiSecret: '' } }, 'apiSecret'],
        [{ couch: { ...REQUIRED.couch, db: 'Results' } }, 'db'],
        [{ lighty: { dsn: 'not-a-dsn' } }, 'dsn'],
        [{ defaults: { retryDelayMs: 10, maxRetryDelayMs: 5 } }, 'maxRetryDelayMs'],
        [{ couch: { ...REQUIRED.couch, typo: 1 } }, 'typo'],
      ];
      for (const [options, field] of cases) {
        assert.throws(() => ConfigBuilder.build({ ...REQUIRED, ...options } as never), (err: unknown) => err instanceof ConfigError && err.message.includes(field), field);
      }
    });

    it('returns a frozen config', () => {
      const config = ConfigBuilder.build({ ...REQUIRED, mail: { host: 'smtp.x', from: 'a@x', to: ['b@x'] } });

      assert.ok(Object.isFrozen(config));
      assert.ok(Object.isFrozen(config.mail?.to));
    });
  });
});
