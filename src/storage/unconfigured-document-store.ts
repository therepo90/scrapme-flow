import { injectable } from 'inversify';
import { NotConfiguredError } from '../flow/flow-errors.js';
import type { CouchDoc, DocumentStore, SavedDocument } from './storage.models.js';

/** Bound when Scrapme.create got no `couch`: SaveDocumentCommand fails at once with NOT_CONFIGURED. */
@injectable()
export class UnconfiguredDocumentStore implements DocumentStore {
  private static readonly SERVICE = 'couch';
  private static readonly USER = 'SaveDocumentCommand';

  public async save(): Promise<SavedDocument> {
    throw new NotConfiguredError(UnconfiguredDocumentStore.SERVICE, UnconfiguredDocumentStore.USER);
  }

  public async get<T extends object>(): Promise<(T & CouchDoc) | null> {
    throw new NotConfiguredError(UnconfiguredDocumentStore.SERVICE, UnconfiguredDocumentStore.USER);
  }
}
