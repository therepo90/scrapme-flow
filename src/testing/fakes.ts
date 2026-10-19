import type { LineLevel, LogSink } from '../logging/logger.models.js';
import type { MailMessage, Mailer, SentMail } from '../mail/mail.models.js';
import type { ErrorReportContext, ErrorReporter } from '../reporting/reporting.models.js';
import { CREATE_RESULT, type CouchDatabaseApi, type CouchDatabases, type CouchDoc, type CreateResult, type DocumentStore, type FlowErrorDoc, type FlowRunDoc, type FlowRunStore, type SavedDocument } from '../storage/storage.models.js';

/** ErrorReporter that remembers what would have gone to LightyErrors. */
export class RecordingErrorReporter implements ErrorReporter {
  public readonly reports: { error: unknown; context: ErrorReportContext }[] = [];
  public readonly logs: { message: string; level: LineLevel | undefined }[] = [];
  public flushes = 0;
  public closed = false;

  public report(error: unknown, context: ErrorReportContext): string {
    this.reports.push({ error, context });
    return `event-${this.reports.length}`;
  }

  public log(message: string, _data?: Record<string, unknown>, level?: LineLevel): void {
    this.logs.push({ message, level });
  }

  public async flush(): Promise<boolean> {
    this.flushes++;
    return true;
  }

  public async close(): Promise<void> {
    this.closed = true;
  }
}

/** FlowRunStore in memory: the last version of every run doc + every error doc. */
export class InMemoryFlowRunStore implements FlowRunStore {
  public readonly runs = new Map<string, FlowRunDoc>();
  public readonly errors: FlowErrorDoc[] = [];
  public readonly events: string[] = [];

  public async runStarted(doc: FlowRunDoc): Promise<void> {
    this.events.push(`started:${doc.runId}`);
    this.runs.set(doc._id, structuredClone(doc));
  }

  public async runFinished(doc: FlowRunDoc): Promise<void> {
    this.events.push(`finished:${doc.runId}:${doc.status}`);
    this.runs.set(doc._id, structuredClone(doc));
  }

  public async attemptFailed(doc: FlowErrorDoc): Promise<void> {
    this.errors.push(structuredClone(doc));
  }

  public only(): FlowRunDoc {
    if (this.runs.size !== 1) throw new Error(`expected exactly one run, got ${this.runs.size}`);
    return [...this.runs.values()][0]!;
  }
}

/** DocumentStore in memory, with CouchDB-like revisions. `failNext` = that many saves fail (retryable). */
export class InMemoryDocumentStore implements DocumentStore {
  public static readonly DEFAULT_DB = 'test';
  public readonly docs = new Map<string, Record<string, unknown> & { _id: string; _rev: string }>();
  public failNext = 0;

  public async save(id: string, document: Record<string, unknown>, options: { db?: string } = {}): Promise<SavedDocument> {
    if (this.failNext > 0) {
      this.failNext--;
      throw Object.assign(new Error('CouchDB unavailable (fake)'), { retryable: true });
    }
    const db = options.db ?? InMemoryDocumentStore.DEFAULT_DB;
    const key = `${db}/${id}`;
    const previous = this.docs.get(key);
    const n = previous ? Number.parseInt(previous._rev, 10) + 1 : 1;
    const rev = `${n}-fake`;
    this.docs.set(key, { ...structuredClone(document), _id: id, _rev: rev });
    return { db, id, rev, created: !previous, url: `http://couch.test/_utils/#database/${db}/${encodeURIComponent(id)}` };
  }

  public async get<T extends object>(id: string, options: { db?: string } = {}): Promise<(T & CouchDoc) | null> {
    return (this.docs.get(`${options.db ?? InMemoryDocumentStore.DEFAULT_DB}/${id}`) as (T & CouchDoc) | undefined) ?? null;
  }
}

/** Mailer that keeps the messages. */
export class FakeMailer implements Mailer {
  public readonly sent: MailMessage[] = [];
  public closed = 0;

  public async send(message: MailMessage): Promise<SentMail> {
    this.sent.push(structuredClone(message));
    return { messageId: `<fake-${this.sent.length}@test>`, to: message.to };
  }

  public close(): void {
    this.closed++;
  }
}

/** LogSink that keeps the lines (parsed). */
export class RecordingLogSink implements LogSink {
  public readonly stdout: Record<string, unknown>[] = [];
  public readonly stderr: Record<string, unknown>[] = [];

  public out(line: string): void {
    this.stdout.push(JSON.parse(line) as Record<string, unknown>);
  }

  public err(line: string): void {
    this.stderr.push(JSON.parse(line) as Record<string, unknown>);
  }

  public get all(): Record<string, unknown>[] {
    return [...this.stdout, ...this.stderr];
  }
}

/** CouchDatabaseApi in memory (revisions like CouchDB). `failNext` = that many calls throw. */
export class InMemoryCouchDatabase implements CouchDatabaseApi {
  public readonly docs = new Map<string, CouchDoc & { _rev: string }>();
  public failNext = 0;

  public constructor(public readonly name: string) {}

  public async get<T extends CouchDoc>(id: string): Promise<T | null> {
    this.maybeFail();
    return (structuredClone(this.docs.get(id)) as T | undefined) ?? null;
  }

  public async create(doc: CouchDoc): Promise<CreateResult> {
    this.maybeFail();
    if (this.docs.has(doc._id)) return CREATE_RESULT.EXISTS;
    this.docs.set(doc._id, { ...structuredClone(doc), _rev: '1-mem' });
    return CREATE_RESULT.CREATED;
  }

  public async upsert(doc: CouchDoc): Promise<{ rev: string; created: boolean }> {
    this.maybeFail();
    const previous = this.docs.get(doc._id);
    const rev = `${previous ? Number.parseInt(previous._rev, 10) + 1 : 1}-mem`;
    this.docs.set(doc._id, { ...structuredClone(doc), _rev: rev });
    return { rev, created: !previous };
  }

  public docUrl(id: string): string {
    return `http://couch.test/_utils/#database/${this.name}/${encodeURIComponent(id)}`;
  }

  private maybeFail(): void {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error('CouchDB down (fake)');
    }
  }
}

/** CouchDatabases in memory. */
export class InMemoryCouch implements CouchDatabases {
  public readonly databases = new Map<string, InMemoryCouchDatabase>();

  public database(name: string): InMemoryCouchDatabase {
    let db = this.databases.get(name);
    if (!db) {
      db = new InMemoryCouchDatabase(name);
      this.databases.set(name, db);
    }
    return db;
  }
}
