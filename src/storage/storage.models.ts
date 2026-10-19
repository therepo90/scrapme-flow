import type { FlowAttemptReport, RunStatus, SerializedError, StepReport } from '../flow/flow.models.js';

/** `type` of the documents in couch.runsDb. */
export const DOC_TYPE = { FLOW_RUN: 'flow-run' } as const;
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

/**
 * One document per run in couch.runsDb: `run:<runId>`. Written when the run is scheduled and after every change
 * (flow attempt started / ended, step started / succeeded / failed) — the monitor reads it.
 */
export interface FlowRunDoc extends CouchDoc {
  type: typeof DOC_TYPE.FLOW_RUN;
  runId: string;
  flow: string;
  status: RunStatus;
  tags: Record<string, string>;
  /** The run input (params with defaults). */
  input: Record<string, unknown>;
  /** The steps of the current (last) flow attempt; `attempts` keeps the attempts of every flow attempt. */
  steps: StepReport[];
  /** Key of the step running now (or that failed last). */
  currentStep: string | null;
  flowAttempts: FlowAttemptReport[];
  /** pg-boss: attempts = retries + 1. */
  maxFlowAttempts: number;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  error?: SerializedError & { step: string };
  reportEventId?: string;
}

/** The run documents (CouchRunStore). Failures are thrown: a flow that can't record its progress fails its attempt. */
export interface RunStore {
  create(doc: FlowRunDoc): Promise<void>;
  get(runId: string): Promise<FlowRunDoc | null>;
  /** Read-modify-write, retried on conflicts; returns the stored document. */
  update(runId: string, change: (doc: FlowRunDoc) => void): Promise<FlowRunDoc>;
  /** Newest first. */
  list(limit: number): Promise<FlowRunDoc[]>;
}

/** One CouchDB database (CouchDatabase; in-memory in tests). */
export interface CouchDatabaseApi {
  readonly name: string;
  get<T extends CouchDoc>(id: string): Promise<T | null>;
  /** Write a new document; EXISTS when the id is taken (never overwrites). */
  create(doc: CouchDoc): Promise<CreateResult>;
  /** Create or replace a document. */
  upsert(doc: CouchDoc): Promise<{ rev: string; created: boolean }>;
  /** Read, change and write back, again on a conflict; null when the document doesn't exist. */
  update<T extends CouchDoc>(id: string, change: (doc: T) => void): Promise<T | null>;
  /** Documents whose id starts with `prefix`, in id order. */
  byPrefix<T extends CouchDoc>(prefix: string, limit: number, descending?: boolean): Promise<T[]>;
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
