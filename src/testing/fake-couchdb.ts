import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A tiny CouchDB on a random local port, enough for CouchConnection/CouchDatabase: GET /_up, PUT /<db>,
 * GET/PUT /<db>/<id> with revisions and 409 conflicts, Basic auth. `failNext` = that many requests answer 503.
 */
export class FakeCouchDb {
  private static readonly ALL_DOCS = '_all_docs';
  public readonly databases = new Map<string, Map<string, Record<string, unknown> & { _rev: string }>>();
  public readonly requests: string[] = [];
  public failNext = 0;
  private server: Server | null = null;
  private baseUrl = '';

  public constructor(
    private readonly user = 'admin',
    private readonly password = 'secret',
  ) {}

  public async start(): Promise<string> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    this.baseUrl = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}`;
    return this.baseUrl;
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const url = new URL(req.url ?? '/', this.baseUrl);
    const [db, id] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    this.requests.push(`${req.method} ${[db, id].filter(Boolean).join('/')}`);
    const json = (status: number, body: unknown): void => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

    if (this.failNext > 0) {
      this.failNext--;
      return json(503, { error: 'unavailable' });
    }
    if (db === '_up') return json(200, { status: 'ok' });
    const expected = `Basic ${Buffer.from(`${this.user}:${this.password}`).toString('base64')}`;
    if (req.headers.authorization !== expected) return json(401, { error: 'unauthorized' });
    if (!db) return json(400, { error: 'bad_request' });

    if (!id) {
      if (req.method !== 'PUT') return json(405, { error: 'method_not_allowed' });
      if (this.databases.has(db)) return json(412, { error: 'file_exists' });
      this.databases.set(db, new Map());
      return json(201, { ok: true });
    }
    const docs = this.databases.get(db);
    if (!docs) return json(404, { error: 'not_found', reason: 'Database does not exist.' });
    if (id === FakeCouchDb.ALL_DOCS && req.method === 'GET') {
      const descending = url.searchParams.get('descending') === 'true';
      const start = JSON.parse(url.searchParams.get('startkey') ?? '""') as string;
      const end = JSON.parse(url.searchParams.get('endkey') ?? '"\\ufff0"') as string;
      const [low, high] = descending ? [end, start] : [start, end];
      const ids = [...docs.keys()].filter((k) => k >= low && k <= high).sort();
      if (descending) ids.reverse();
      const limit = Number(url.searchParams.get('limit') ?? ids.length);
      return json(200, { rows: ids.slice(0, limit).map((k) => ({ id: k, key: k, doc: docs.get(k) })) });
    }
    const current = docs.get(id);
    if (req.method === 'GET') return current ? json(200, current) : json(404, { error: 'not_found' });
    if (req.method !== 'PUT') return json(405, { error: 'method_not_allowed' });

    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    if (current && body._rev !== current._rev) return json(409, { error: 'conflict' });
    if (!current && body._rev !== undefined) return json(409, { error: 'conflict' });
    const rev = `${current ? Number.parseInt(current._rev, 10) + 1 : 1}-fake`;
    docs.set(id, { ...body, _id: id, _rev: rev });
    return json(201, { ok: true, id, rev });
  }
}
