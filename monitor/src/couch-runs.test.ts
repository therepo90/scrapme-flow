import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { CouchRuns } from './couch-runs.ts';
import { MonitorFixtures } from './testing/monitor-fixtures.ts';

/** A tiny CouchDB: GET /scrapme_runs/_all_docs and /scrapme_runs/<id>, with Basic auth. */
describe('CouchRuns', () => {
  const docs = new Map<string, unknown>([
    ['run:01b', MonitorFixtures.run('01b', 'hello')],
    ['run:01a', { _id: 'run:01a', runId: '01a', status: 'succeeded', steps: [] }],
  ]);
  const queries: URLSearchParams[] = [];
  let server: Server;
  let url: string;
  let dbExists = true;

  before(async () => {
    server = createServer((req, res) => {
      const u = new URL(req.url ?? '/', 'http://x');
      if (req.headers.authorization !== 'Basic ' + Buffer.from('admin:admin').toString('base64')) return void res.writeHead(401).end('{}');
      if (u.pathname === '/_up') return void res.writeHead(200).end('{"status":"ok"}');
      if (!dbExists) return void res.writeHead(404).end('{"error":"not_found"}');
      if (u.pathname === '/scrapme_runs/_all_docs') {
        queries.push(u.searchParams);
        return void res.writeHead(200).end(JSON.stringify({ rows: [...docs.entries()].map(([id, doc]) => ({ id, doc })) }));
      }
      const doc = docs.get(decodeURIComponent(u.pathname.replace('/scrapme_runs/', '')));
      return void (doc ? res.writeHead(200).end(JSON.stringify(doc)) : res.writeHead(404).end('{"error":"not_found"}'));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  });

  after(() => server.close());

  const couchRuns = () => new CouchRuns({ ...MonitorFixtures.config().couch, url });

  it('lists the run documents newest first, skipping documents of older scrapme versions', async () => {
    const runs = await couchRuns().list(10);

    assert.deepEqual(runs.map((r) => r.runId), ['01b']);
    assert.equal(queries.at(-1)?.get('descending'), 'true');
    assert.equal(queries.at(-1)?.get('endkey'), '"run:"');
  });

  it('gets one run; null when missing or in an older format', async () => {
    assert.equal((await couchRuns().get('01b'))?.flow, 'hello');
    assert.equal(await couchRuns().get('01a'), null);
    assert.equal(await couchRuns().get('nope'), null);
  });

  it('has no runs before scrapme created the database', async () => {
    dbExists = false;
    assert.deepEqual(await couchRuns().list(10), []);
    dbExists = true;
  });

  it('says whether CouchDB is up', async () => {
    assert.equal(await couchRuns().up(), true);
    assert.equal(await new CouchRuns({ ...MonitorFixtures.config().couch, url: 'http://127.0.0.1:9', timeoutMs: 200 }).up(), false);
  });
});
