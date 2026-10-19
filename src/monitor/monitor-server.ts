import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inject, injectable } from 'inversify';
import type { MonitorConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import type { Logger } from '../logging/logger.js';
import type { MonitorApi } from './monitor-api.js';

/**
 * The monitoring dashboard: the built Svelte app (dashboard/dist) and its JSON API, on node:http.
 *   GET /api/overview · /api/runs?limit=&flow=&status= · /api/runs/:runId
 * Read-only. Binds to 127.0.0.1 unless monitor.host says otherwise.
 */
@injectable()
export class MonitorServer {
  private static readonly API = 'api';
  private static readonly DEFAULT_LIMIT = 100;
  private static readonly INDEX = 'index.html';
  private static readonly TYPES: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
    '.ico': 'image/x-icon',
  };
  /** Where the built dashboard is: next to the sources (tsx) or next to dist/ (the published package). */
  private static readonly ASSET_DIRS = [new URL('../../dashboard/dist/', import.meta.url), new URL('../../../dashboard/dist/', import.meta.url)];

  private server: Server | null = null;
  private assets: string | null = null;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.MonitorConfig) private readonly config: MonitorConfig,
    @inject(TYPES.MonitorApi) private readonly api: MonitorApi,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'monitor' });
  }

  /** Returns the dashboard URL. */
  public async start(): Promise<string> {
    this.assets = await MonitorServer.findAssets();
    const server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.config.port, this.config.host, () => resolve());
    });
    this.server = server;
    const url = this.url;
    this.logger.info('monitor ready', { url, dashboard: this.assets ? 'built' : 'not built - run npm run build:dashboard' });
    return url;
  }

  public get url(): string {
    const address = this.server?.address() as AddressInfo | null | undefined;
    return address ? `http://${this.config.host}:${address.port}` : '';
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://monitor');
    const [first, resource, id] = url.pathname.split('/').filter(Boolean);
    try {
      if (req.method !== 'GET') return MonitorServer.json(res, 405, { error: 'read-only' });
      if (first === MonitorServer.API) return await this.handleApi(res, resource, id, url.searchParams);
      return await this.serveAsset(res, url.pathname);
    } catch (error) {
      this.logger.error('monitor request failed', { path: url.pathname, error });
      MonitorServer.json(res, 500, { error: (error as Error).message });
    }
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
        return MonitorServer.json(res, 200, await this.api.runs(Number.isFinite(limit) ? limit : MonitorServer.DEFAULT_LIMIT, { ...(flow ? { flow } : {}), ...(status ? { status } : {}) }));
      }
      default:
        return MonitorServer.json(res, 404, { error: 'unknown endpoint' });
    }
  }

  /** Files of the built dashboard; anything else → index.html (the app routes itself). */
  private async serveAsset(res: ServerResponse, path: string): Promise<void> {
    if (!this.assets) {
      res.writeHead(200, { 'content-type': MonitorServer.TYPES['.html']! }).end('<h1>scrapme monitor</h1><p>The dashboard is not built: run <code>npm run build:dashboard</code> in scrapme. The API works: <a href="/api/runs">/api/runs</a>.</p>');
      return;
    }
    const wanted = normalize(join(this.assets, decodeURIComponent(path)));
    const inside = wanted.startsWith(this.assets + sep) || wanted === this.assets;
    const file = inside && (await MonitorServer.isFile(wanted)) ? wanted : join(this.assets, MonitorServer.INDEX);
    res.writeHead(200, { 'content-type': MonitorServer.TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  }

  private static async findAssets(): Promise<string | null> {
    for (const candidate of MonitorServer.ASSET_DIRS) {
      const path = fileURLToPath(candidate);
      if (!(await MonitorServer.isFile(join(path, MonitorServer.INDEX)))) continue;
      let dir = normalize(path);
      while (dir.endsWith(sep)) dir = dir.slice(0, -1);
      return dir;
    }
    return null;
  }

  private static async isFile(path: string): Promise<boolean> {
    return stat(path).then((s) => s.isFile()).catch(() => false);
  }

  private static json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'content-type': MonitorServer.TYPES['.json']!, 'cache-control': 'no-store' }).end(JSON.stringify(body));
  }
}
