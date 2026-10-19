import type { FlowRunDoc, Overview, RunSummary } from './models.ts';

/** The monitor's JSON API (same origin: MonitorServer serves both the dashboard and /api). */
export class MonitorClient {
  private static readonly BASE = '/api';

  public overview(): Promise<Overview> {
    return this.get('/overview');
  }

  public runs(filter: { flow?: string; status?: string; limit?: number } = {}): Promise<RunSummary[]> {
    const query = new URLSearchParams();
    if (filter.flow) query.set('flow', filter.flow);
    if (filter.status) query.set('status', filter.status);
    query.set('limit', String(filter.limit ?? 100));
    return this.get('/runs?' + query.toString());
  }

  public run(runId: string): Promise<FlowRunDoc> {
    return this.get('/runs/' + encodeURIComponent(runId));
  }

  private async get<T>(path: string): Promise<T> {
    const res = await fetch(MonitorClient.BASE + path, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status + ' ' + (await res.text()));
    return (await res.json()) as T;
  }
}
