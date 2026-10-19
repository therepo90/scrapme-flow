import type { AttemptReport, RunStatus, SerializedError, StepReport } from '../flow/flow.models.js';

/** `type` of the documents in COUCHDB_RUNS_DB. */
export const DOC_TYPE = { FLOW_RUN: 'flow-run', FLOW_ERROR: 'flow-error' } as const;
export type DocType = (typeof DOC_TYPE)[keyof typeof DOC_TYPE];

export interface CouchDoc {
  _id: string;
  _rev?: string;
  [key: string]: unknown;
}

export interface SavedDocument {
  db: string;
  id: string;
  rev: string;
  /** true = new document, false = a new revision of an existing one. */
  created: boolean;
  /** Fauxton (CouchDB web UI) link. */
  url: string;
}

/** Results of flows (SaveDocumentCommand). Upserts whole documents. */
export interface DocumentStore {
  save(id: string, document: Record<string, unknown>, options?: { db?: string }): Promise<SavedDocument>;
  get<T extends object>(id: string, options?: { db?: string }): Promise<(T & CouchDoc) | null>;
}

/** One document per run in COUCHDB_RUNS_DB: `run:<runId>`. */
export interface FlowRunDoc extends CouchDoc {
  type: typeof DOC_TYPE.FLOW_RUN;
  runId: string;
  flow: string;
  status: RunStatus;
  tags: Record<string, string>;
  /** Shortened flow input. */
  input: unknown;
  steps: StepReport[];
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  error?: SerializedError & { step: string };
  reportEventId?: string;
}

/** One document per failed attempt: `error:<runId>:<step>:<attempt>` — every error is kept, also the retried ones. */
export interface FlowErrorDoc extends CouchDoc {
  type: typeof DOC_TYPE.FLOW_ERROR;
  runId: string;
  flow: string;
  step: string;
  command: string;
  attempt: AttemptReport['attempt'];
  maxAttempts: number;
  /** false = it was retried, true = the step gave up. */
  final: boolean;
  error: SerializedError;
  input: unknown;
  at: string;
}

/** Persistence of runs and their errors. Implementations must never throw into the flow (log instead). */
export interface FlowRunStore {
  runStarted(doc: FlowRunDoc): Promise<void>;
  runFinished(doc: FlowRunDoc): Promise<void>;
  attemptFailed(doc: FlowErrorDoc): Promise<void>;
}

/** One CouchDB database (CouchDatabase; in-memory in tests). */
export interface CouchDatabaseApi {
  readonly name: string;
  get<T extends CouchDoc>(id: string): Promise<T | null>;
  /** Write a new document; EXISTS when the id is taken (never overwrites). */
  create(doc: CouchDoc): Promise<CreateResult>;
  /** Create or replace a document. */
  upsert(doc: CouchDoc): Promise<{ rev: string; created: boolean }>;
  /** Fauxton (web UI) link of a document. */
  docUrl(id: string): string;
}

/** Hands out databases by name (CouchConnection). */
export interface CouchDatabases {
  database(name: string): CouchDatabaseApi;
}

/** CouchDB answer to creating a document that may exist already. */
export const CREATE_RESULT = { CREATED: 'created', EXISTS: 'exists' } as const;
export type CreateResult = (typeof CREATE_RESULT)[keyof typeof CREATE_RESULT];
