import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ReceivedLightyEvent {
  level: string;
  exception?: { type: string; value: string };
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
  logs?: { message: string; level: string }[];
}

/** LightyErrors ingest endpoint on a random port: remembers every batch, answers 202 "queued". */
export class FakeLighty {
  private static readonly PROJECT_KEY_HEADER = 'x-project-key';
  public readonly batches: { path: string; key: string | undefined; events: ReceivedLightyEvent[] }[] = [];
  private server: Server | null = null;

  public get events(): ReceivedLightyEvent[] {
    return this.batches.flatMap((b) => b.events);
  }

  /** Returns a DSN pointing at this server: http://<key>@127.0.0.1:<port>/<project>. */
  public async start(key = 'project-key', project = 'scrapme-test'): Promise<string> {
    this.server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { events: ReceivedLightyEvent[] };
      const header = req.headers[FakeLighty.PROJECT_KEY_HEADER];
      this.batches.push({ path: req.url ?? '', key: typeof header === 'string' ? header : undefined, events: body.events });
      res.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify({ results: body.events.map((_, index) => ({ index, status: 'queued' })) }));
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    return `http://${key}@127.0.0.1:${(this.server!.address() as AddressInfo).port}/${project}`;
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
