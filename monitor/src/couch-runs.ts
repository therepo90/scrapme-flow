import { RunDocIds, type FlowRunDoc } from 'scrapme-flow/models';
import type { MonitorConfig, RunSource } from './monitor.models.js';

/** Reads scrapme's run documents from CouchDB over its HTTP API (read-only). */
export class CouchRuns implements RunSource {
  private static readonly NOT_FOUND = 404;
  /** Sorts after every character a run id can have — the end of the `run:` key range. */
  private static readonly HIGHEST_CHAR = '￰';
  private readonly authorization: string;

  public constructor(private readonly couch: MonitorConfig['couch']) {
    this.authorization = 'Basic ' + Buffer.from(couch.user + ':' + couch.password).toString('base64');
  }

  public async list(limit: number): Promise<FlowRunDoc[]> {
    const query = new URLSearchParams({
      include_docs: 'true',
      descending: 'true',
      limit: String(limit),
      startkey: JSON.stringify(RunDocIds.RUN_PREFIX + CouchRuns.HIGHEST_CHAR),
      endkey: JSON.stringify(RunDocIds.RUN_PREFIX),
    });
    const body = await this.request<{ rows: { doc?: unknown }[] }>(this.dbPath() + '/_all_docs?' + query.toString());
    return (body?.rows ?? []).map((r) => r.doc).filter((d): d is FlowRunDoc => RunDocIds.isRunDoc(d));
  }

  public async get(runId: string): Promise<FlowRunDoc | null> {
    const doc = await this.request<unknown>(this.dbPath() + '/' + encodeURIComponent(RunDocIds.run(runId)));
    return RunDocIds.isRunDoc(doc) ? doc : null;
  }

  public async up(): Promise<boolean> {
    try {
      const res = await fetch(this.couch.url + '/_up', { headers: { authorization: this.authorization }, signal: AbortSignal.timeout(this.couch.timeoutMs) });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** The parsed body; null on 404 (no database yet = no runs, or no such document). */
  private async request<T>(path: string): Promise<T | null> {
    const res = await fetch(this.couch.url + '/' + path, {
      headers: { authorization: this.authorization, accept: 'application/json' },
      signal: AbortSignal.timeout(this.couch.timeoutMs),
    });
    if (res.status === CouchRuns.NOT_FOUND) return null;
    if (!res.ok) throw new Error('CouchDB ' + res.status + ' for GET /' + path.split('?')[0] + ': ' + (await res.text()).slice(0, 200));
    return (await res.json()) as T;
  }

  private dbPath(): string {
    return encodeURIComponent(this.couch.runsDb);
  }
}
