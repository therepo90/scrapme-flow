import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { RUN_STATUS, STEP_STATUS, type FlowRunDoc } from 'scrapme-flow/models';
import { MonitorApi } from './monitor-api.ts';
import { MonitorLogger } from './monitor-logger.ts';
import { MonitorServer } from './monitor-server.ts';
import { MONITOR_LOG_LEVEL, type MonitorConfig, type Overview, type RunSummary } from './monitor.models.ts';
import { InMemoryRuns, MonitorFixtures } from './testing/monitor-fixtures.ts';

const runs = () => new InMemoryRuns([MonitorFixtures.run('01a', 'ok'), MonitorFixtures.run('01b', 'bad', RUN_STATUS.FAILED, 'boom')]);

async function serve(config: MonitorConfig, source = runs()) {
  const server = new MonitorServer(config, new MonitorApi(source, config.couch), source, new MonitorLogger(MONITOR_LOG_LEVEL.SILENT));
  const base = await server.start();
  const get = async <T>(path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> => {
    const res = await fetch(base + path, { headers });
    const text = await res.text();
    return { status: res.status, body: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text) as T };
  };
  return { server, base, get, source };
}

describe('MonitorServer', () => {
  describe('without a login', () => {
    let s: Awaited<ReturnType<typeof serve>>;
    before(async () => {
      s = await serve(MonitorFixtures.config());
    });
    after(() => s.server.stop());

    it('lists runs newest first with their steps', async () => {
      const { body } = await s.get<RunSummary[]>('/api/runs');

      assert.deepEqual(body.map((r) => [r.flow, r.status]), [['bad', RUN_STATUS.FAILED], ['ok', RUN_STATUS.SUCCEEDED]]);
      assert.deepEqual(body[1]?.steps, [{ key: 'a', status: STEP_STATUS.SUCCEEDED, attempts: 0 }]);
      assert.equal(body[0]?.error, 'boom');
    });

    it('filters runs by flow and status', async () => {
      assert.deepEqual((await s.get<RunSummary[]>('/api/runs?flow=ok')).body.map((r) => r.flow), ['ok']);
      assert.deepEqual((await s.get<RunSummary[]>('/api/runs?status=' + RUN_STATUS.FAILED)).body.map((r) => r.flow), ['bad']);
    });

    it('returns one run, or 404', async () => {
      assert.equal((await s.get<FlowRunDoc>('/api/runs/01a')).body.runId, '01a');
      assert.equal((await s.get('/api/runs/nope')).status, 404);
    });

    it('counts runs by status and names the flows that have runs', async () => {
      const { body } = await s.get<Overview>('/api/overview');

      assert.equal(body.counts[RUN_STATUS.SUCCEEDED], 1);
      assert.equal(body.counts[RUN_STATUS.FAILED], 1);
      assert.deepEqual(body.flows, ['bad', 'ok']);
    });

    it('is read-only and answers unknown endpoints with 404', async () => {
      assert.equal((await fetch(s.base + '/api/runs', { method: 'POST' })).status, 405);
      assert.equal((await s.get('/api/nope')).status, 404);
    });

    it('serves the dashboard page (or says how to build it)', async () => {
      const res = await fetch(s.base + '/');

      assert.equal(res.status, 200);
      assert.ok((res.headers.get('content-type') ?? '').startsWith('text/html'));
    });

    it('reports its health from CouchDB: 200, or 503 when CouchDB is down', async () => {
      assert.deepEqual(await s.get('/health'), { status: 200, body: { ok: true, couchdb: true } });
      s.source.healthy = false;
      assert.equal((await s.get('/health')).status, 503);
      s.source.healthy = true;
    });
  });

  describe('with a login', () => {
    let s: Awaited<ReturnType<typeof serve>>;
    const basic = (user: string, password: string) => ({ authorization: 'Basic ' + Buffer.from(user + ':' + password).toString('base64') });
    before(async () => {
      s = await serve(MonitorFixtures.config({ login: { user: 'admin', password: 'secret-123' } }));
    });
    after(() => s.server.stop());

    it('asks for basic auth on the dashboard and the API, refuses a wrong password', async () => {
      const page = await fetch(s.base + '/');
      assert.equal(page.status, 401);
      assert.match(page.headers.get('www-authenticate') ?? '', /^Basic/);
      assert.equal((await s.get('/api/runs', basic('admin', 'wrong'))).status, 401);
    });

    it('lets the right login in', async () => {
      assert.equal((await s.get<RunSummary[]>('/api/runs', basic('admin', 'secret-123'))).body.length, 2);
    });

    it('keeps /health open (for CapRover and uptime checks)', async () => {
      assert.equal((await s.get('/health')).status, 200);
    });
  });
});
