import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { JOB_STATUS, RESULT_KIND, type JobError } from 'scrap-anything-client';
import { TestConfig } from './test-config.js';

export interface FakePage {
  html: string;
  httpStatus?: number;
  title?: string;
  /** Polls answered with "running" before the final status. */
  runningPolls?: number;
  /** End the job as failed with this server error instead. */
  failWith?: JobError;
  /** Answer as a file result (PDF…) instead of HTML. */
  contentType?: string;
}

/**
 * Minimal scrap-anything API on a random local port: POST /jobs (validated like the real one — unknown fields
 * are refused), GET /jobs/:id, GET /jobs/:id/html, DELETE /jobs/:id. Pages are served by URL; unknown URLs end
 * as failed INVALID_TARGET.
 */
export class FakeScrapAnything {
  private static readonly JOB_FIELDS = new Set(['url', 'headers', 'priority', 'webhookUrl']);
  private static readonly JOBS = 'jobs';
  private static readonly HTML = 'html';
  private static readonly FILES = 'files';
  public readonly pages = new Map<string, FakePage>();
  public readonly created: { jobId: string; body: Record<string, unknown> }[] = [];
  public readonly cancelled: string[] = [];
  public readonly rejected: { status: number; body: unknown }[] = [];
  private readonly jobs = new Map<string, { url: string; polls: number; cancelled: boolean }>();
  private server: Server | null = null;
  private baseUrl = '';

  public page(url: string, page: FakePage): this {
    this.pages.set(url, page);
    return this;
  }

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
    const [resource, jobId, sub] = new URL(req.url ?? '/', this.baseUrl).pathname.split('/').filter(Boolean);
    const json = (status: number, body: unknown): void => {
      if (status >= 400) this.rejected.push({ status, body });
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    };

    if (resource === FakeScrapAnything.FILES) return void res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF-fake');
    if (resource !== FakeScrapAnything.JOBS) return void json(404, { error: 'Not found' });

    if (req.method === 'POST' && !jobId) {
      if (req.headers.authorization !== `Bearer ${TestConfig.API_SECRET}`) return void json(401, { error: 'Unauthorized: bad secret' });
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
      const unknown = Object.keys(body).filter((k) => !FakeScrapAnything.JOB_FIELDS.has(k));
      if (unknown.length > 0 || typeof body.url !== 'string') {
        return void json(400, { error: 'Validation failed', details: unknown.map((k) => `${k}: unrecognized key`) });
      }
      const id = randomUUID();
      this.created.push({ jobId: id, body });
      this.jobs.set(id, { url: body.url, polls: 0, cancelled: false });
      return void json(202, { jobId: id, status: JOB_STATUS.QUEUED, statusUrl: `/jobs/${id}`, resultUrl: `/jobs/${id}/result` });
    }

    const job = jobId ? this.jobs.get(jobId) : undefined;
    if (!jobId || !job) return void json(404, { error: 'Job not found' });
    const page = this.pages.get(job.url);

    if (req.method === 'DELETE') {
      this.cancelled.push(jobId);
      job.cancelled = true;
      return void json(202, { jobId, status: JOB_STATUS.CANCELLED });
    }
    if (sub === FakeScrapAnything.HTML) {
      if (!page || page.contentType) return void json(409, { error: 'No HTML result' });
      return void res.writeHead(200, { 'content-type': 'text/html' }).end(page.html);
    }

    job.polls++;
    const base = { jobId, url: job.url, attempts: 1, maxAttempts: 4, createdOn: new Date().toISOString(), startedOn: null, completedOn: null };
    if (job.cancelled) return void json(200, { ...base, status: JOB_STATUS.CANCELLED });
    if (!page) return void json(200, { ...base, status: JOB_STATUS.FAILED, error: { code: 'INVALID_TARGET', message: `no fake page for ${job.url}` } });
    if (job.polls <= (page.runningPolls ?? 0)) return void json(200, { ...base, status: JOB_STATUS.RUNNING });
    if (page.failWith) return void json(200, { ...base, status: JOB_STATUS.FAILED, error: page.failWith });
    const file = page.contentType ? `${this.baseUrl}/${FakeScrapAnything.FILES}/${jobId}/file.pdf` : undefined;
    return void json(200, {
      ...base,
      status: JOB_STATUS.DONE,
      result: {
        kind: file ? RESULT_KIND.FILE : RESULT_KIND.HTML,
        contentType: page.contentType ?? 'text/html',
        ...(file ? { fileUrl: file } : {}),
        httpStatus: page.httpStatus ?? 200,
        finalUrl: job.url,
        title: page.title ?? null,
        bytes: page.html.length,
        durationMs: 10,
        proxy: 'fake',
      },
      links: { result: `/jobs/${jobId}/result`, ...(file ? { file } : { html: `/jobs/${jobId}/html` }), couchdb: 'fake' },
    });
  }
}
