import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.js';
import { PermanentError } from '../flow/flow-errors.js';
import { ERROR_CODE, type Command, type CommandContext } from '../flow/flow.models.js';
import type { DocumentStore, SavedDocument } from '../storage/storage.models.js';
import type { SaveDocumentInput } from './commands.models.js';

/** Upserts a document into CouchDB (COUCHDB_DB or input.db). Idempotent: a retry writes the same id again. */
@injectable()
export class SaveDocumentCommand implements Command<SaveDocumentInput, SavedDocument> {
  public constructor(@inject(TYPES.DocumentStore) private readonly store: DocumentStore) {}

  public async execute(input: SaveDocumentInput, ctx: CommandContext): Promise<SavedDocument> {
    if (!input?.id || !input.document) throw new PermanentError('SaveDocumentCommand needs { id, document }', { code: ERROR_CODE.BAD_INPUT });
    const saved = await this.store.save(input.id, input.document, input.db ? { db: input.db } : {});
    ctx.logger.info(saved.created ? 'document created' : 'document updated', { db: saved.db, id: saved.id, rev: saved.rev, url: saved.url });
    return saved;
  }
}
