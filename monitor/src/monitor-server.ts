import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MonitorApi } from './monitor-api.js';
import type { MonitorLogger } from './monitor-logger.js';
import type { MonitorConfig, RunSource } from './monitor.models.js';

/**
 * The monitor: the built Svelte dashboard (web/dist) and its JSON API, on node:http.
 *   GET /health (no login) · /api/overview · /api/runs?limit=&flow=&status= · /api/runs/:runId
 * Read-only. Basic auth on everything but /health when a login is configured.
 */
export class MonitorServer {
  private static readonly API = 'api';
  private static readonly HEALTH = '/health';
  private static readonly DEFAULT_LIMIT = 100;
  private static readonly INDEX = 'index.html';
  private static readonly REALM = 'Basic realm="scrapme monitor", charset="UTF-8"';
  private static readonly TYPES: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
    '.ico': 'image/x-icon',
  };
  /** The built dashboard, next to src/ (tsx) and dist/ (built): monitor/web/dist. */
  private static readonly ASSETS = new URL('../web/dist/', import.meta.url);

  private server: Server | null = null;
  private assets: string | null = null;

  public constructor(
    private readonly config: MonitorConfig,
    private readonly api: MonitorApi,
    private readonly runs: RunSource,
    private readonly logger: MonitorLogger,
  ) {}

  /** Returns the address it listens on. */
  public async start(): Promise<string> {
    this.assets = await MonitorServer.findAssets();
    const server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.config.port, this.config.host, () => resolve());
    });
    this.server = server;
    this.logger.info('monitor ready', { url: this.url, dashboard: this.assets ? 'built' : 'not built - run npm run build:web', login: this.config.login ? 'on' : 'off', couch: this.config.couch.url, runsDb: this.config.couch.runsDb });
    return this.url;
  }

  public get url(): string {
    const address = this.server?.address() as AddressInfo | null | undefined;
    return address ? 'http://' + (this.config.host === '0.0.0.0' ? 'localhost' : this.config.host) + ':' + address.port : '';
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://monitor');
    try {
      if (req.method !== 'GET') return MonitorServer.json(res, 405, { error: 'read-only' });
      if (url.pathname === MonitorServer.HEALTH) {
        const couchdb = await this.runs.up();
        return MonitorServer.json(res, couchdb ? 200 : 503, { ok: couchdb, couchdb });
      }
      if (!this.authorized(req)) {
        res.writeHead(401, { 'www-authenticate': MonitorServer.REALM, 'content-type': 'text/plain' }).end('login required');
        return;
      }
      const [first, resource, id] = url.pathname.split('/').filter(Boolean);
      if (first === MonitorServer.API) return await this.handleApi(res, resource, id, url.searchParams);
      return await this.serveAsset(res, url.pathname);
    } catch (error) {
      this.logger.error('request failed', { path: url.pathname, error });
      MonitorServer.json(res, 500, { error: (error as Error).message });
    }
  }

  private authorized(req: IncomingMessage): boolean {
    const login = this.config.login;
    if (!login) return true;
    const expected = Buffer.from('Basic ' + Buffer.from(login.user + ':' + login.password).toString('base64'));
    const given = Buffer.from(req.headers.authorization ?? '');
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  private async handleApi(res: ServerResponse, resource: string | undefined, id: string | undefined, query: URLSearchParams): Promise<void> {
    switch (resource) {
      case 'overview':
        return MonitorServer.json(res, 200, await this.api.overview());
      case 'runs': {
        if (id) {
          const run = await this.api.run(decodeURIComponent(id));
          return run ? MonitorServer.json(res, 200, run) : MonitorServer.json(res, 404, { error: 'run not found' });
        }
        const limit = Number(query.get('limit') ?? MonitorServer.DEFAULT_LIMIT);
        const flow = query.get('flow') ?? undefined;
        const status = query.get('status') ?? undefined;
        return MonitorServer.json(res, 200, await this.api.list(Number.isFinite(limit) ? limit : MonitorServer.DEFAULT_LIMIT, { ...(flow ? { flow } : {}), ...(status ? { status } : {}) }));
      }
      default:
        return MonitorServer.json(res, 404, { error: 'unknown endpoint' });
    }
  }

  /** Files of the built dashboard; anything else → index.html (the app routes itself). */
  private async serveAsset(res: ServerResponse, path: string): Promise<void> {
    if (!this.assets) {
      res.writeHead(200, { 'content-type': MonitorServer.TYPES['.html']! }).end('<h1>scrapme monitor</h1><p>The dashboard is not built: run <code>npm run build:web</code> in monitor/. The API works: <a href="/api/runs">/api/runs</a>.</p>');
      return;
    }
    const wanted = normalize(join(this.assets, decodeURIComponent(path)));
    const inside = wanted.startsWith(this.assets + sep) || wanted === this.assets;
    const file = inside && (await MonitorServer.isFile(wanted)) ? wanted : join(this.assets, MonitorServer.INDEX);
    res.writeHead(200, { 'content-type': MonitorServer.TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  }

  private static async findAssets(): Promise<string | null> {
    const path = fileURLToPath(MonitorServer.ASSETS);
    if (!(await MonitorServer.isFile(join(path, MonitorServer.INDEX)))) return null;
    let dir = normalize(path);
    while (dir.endsWith(sep)) dir = dir.slice(0, -1);
    return dir;
  }

  private static async isFile(path: string): Promise<boolean> {
    return stat(path).then((s) => s.isFile()).catch(() => false);
  }

  private static json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'content-type': MonitorServer.TYPES['.json']!, 'cache-control': 'no-store' }).end(JSON.stringify(body));
  }
}
