import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { parseEnv } from 'node:util';
import { LOG_LEVEL } from '../logging/logger.models.ts';
import { ConfigError, ConfigLoader } from './config-loader.ts';
import { ConfigSchema } from './config.schema.ts';

const ENV_EXAMPLE = new URL('../../.env.example', import.meta.url);

describe('ConfigLoader', () => {
  describe('load', () => {
    it('fills every setting from defaults', () => {
      const config = ConfigLoader.load({});

      assert.equal(config.logLevel, LOG_LEVEL.INFO);
      assert.equal(config.scrapAnything.url, 'http://localhost:3000');
      assert.equal(config.couch.db, 'scrapme');
      assert.equal(config.couch.publicUrl, 'http://localhost:5984');
      assert.deepEqual(config.mail.to, ['owner@localhost']);
      assert.equal(config.flow.saveRuns, true);
    });

    it('treats empty strings as not set and parses lists and booleans', () => {
      const config = ConfigLoader.load({ COUCHDB_DB: '', MAIL_TO: 'a@x.pl, b@x.pl,', FLOW_SAVE_RUNS: 'no', SMTP_SECURE: '1' });

      assert.equal(config.couch.db, 'scrapme');
      assert.deepEqual(config.mail.to, ['a@x.pl', 'b@x.pl']);
      assert.equal(config.flow.saveRuns, false);
      assert.equal(config.smtp.secure, true);
    });

    it('drops trailing slashes of CouchDB URLs and falls back to COUCHDB_URL for the public one', () => {
      const config = ConfigLoader.load({ COUCHDB_URL: 'http://couch:5984//' });

      assert.equal(config.couch.url, 'http://couch:5984');
      assert.equal(config.couch.publicUrl, 'http://couch:5984');
    });

    it('refuses a scrape step timeout shorter than the server wait', () => {
      assert.throws(
        () => ConfigLoader.load({ SCRAP_ANYTHING_WAIT_TIMEOUT_MS: '600000', SCRAPE_STEP_TIMEOUT_MS: '60000' }),
        (err: unknown) => err instanceof ConfigError && err.message.includes('SCRAPE_STEP_TIMEOUT_MS'),
      );
    });

    it('refuses a malformed LightyErrors DSN, an invalid CouchDB name and a non-number', () => {
      assert.throws(() => ConfigLoader.load({ LIGHTY_DSN: 'not-a-dsn' }), /LIGHTY_DSN/);
      assert.throws(() => ConfigLoader.load({ COUCHDB_DB: 'Results' }), /COUCHDB_DB/);
      assert.throws(() => ConfigLoader.load({ FLOW_RETRIES: 'many' }), /FLOW_RETRIES/);
    });

    it('returns a frozen config', () => {
      const config = ConfigLoader.load({});

      assert.ok(Object.isFrozen(config));
      assert.ok(Object.isFrozen(config.flow));
      assert.ok(Object.isFrozen(config.mail.to));
    });
  });

  describe('.env.example', () => {
    it('documents every setting of the schema and nothing else', async () => {
      const documented = Object.keys(parseEnv(await readFile(ENV_EXAMPLE, 'utf8'))).sort();

      assert.deepEqual(documented, Object.keys(ConfigSchema.env.shape).sort());
    });

    it('shows the defaults (loading it gives the same config as loading nothing)', async () => {
      const example = parseEnv(await readFile(ENV_EXAMPLE, 'utf8'));

      assert.deepEqual(ConfigLoader.load(example), ConfigLoader.load({}));
    });
  });
});
