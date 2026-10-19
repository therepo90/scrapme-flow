import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MonitorConfigError, MonitorConfigLoader } from './monitor-config-loader.ts';

describe('MonitorConfigLoader', () => {
  it('has local defaults: port 3100 on 127.0.0.1, scrapme CouchDB on 5985, no login', () => {
    const config = MonitorConfigLoader.load({});

    assert.equal(config.port, 3100);
    assert.equal(config.host, '127.0.0.1');
    assert.deepEqual(config.couch, { url: 'http://localhost:5985', user: 'admin', password: 'admin', runsDb: 'scrapme_runs', publicUrl: 'http://localhost:5985', timeoutMs: 15_000 });
    assert.equal(config.login, null);
  });

  it('reads the CapRover settings and turns the login on with a password', () => {
    const config = MonitorConfigLoader.load({ NODE_ENV: 'production', PORT: '80', HOST: '0.0.0.0', COUCHDB_URL: 'http://srv-captain--couch:5984/', MONITOR_PASSWORD: 'long-enough' });

    assert.equal(config.couch.url, 'http://srv-captain--couch:5984');
    assert.equal(config.couch.publicUrl, null, 'no Fauxton link in production unless COUCHDB_PUBLIC_URL says where');
    assert.deepEqual(config.login, { user: 'admin', password: 'long-enough' });
  });

  it('refuses to run open in production, a short password and a bad URL', () => {
    assert.throws(() => MonitorConfigLoader.load({ NODE_ENV: 'production' }), MonitorConfigError);
    assert.throws(() => MonitorConfigLoader.load({ MONITOR_PASSWORD: 'short' }), /at least 8/);
    assert.throws(() => MonitorConfigLoader.load({ COUCHDB_URL: 'nope' }), /COUCHDB_URL/);
  });

  it('treats empty values as not set', () => {
    assert.equal(MonitorConfigLoader.load({ MONITOR_PASSWORD: '', COUCHDB_PUBLIC_URL: '' }).login, null);
  });
});
