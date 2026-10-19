import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermanentError } from '../flow/flow-errors.ts';
import { ERROR_CODE } from '../flow/flow.models.ts';
import { InMemoryDocumentStore } from '../testing/fakes.ts';
import { TestContext } from '../testing/test-context.ts';
import { SaveDocumentCommand } from './save-document.command.ts';

describe('SaveDocumentCommand', () => {
  describe('execute', () => {
    it('upserts the document: the second save of the same id is a new revision', async () => {
      const store = new InMemoryDocumentStore();
      const command = new SaveDocumentCommand(store);

      const first = await command.execute({ id: 'a', document: { n: 1 } }, TestContext.create());
      const second = await command.execute({ id: 'a', document: { n: 2 } }, TestContext.create());

      assert.equal(first.created, true);
      assert.equal(second.created, false);
      assert.equal((await store.get<{ n: number }>('a'))?.n, 2);
    });

    it('saves into another database when asked', async () => {
      const store = new InMemoryDocumentStore();

      const saved = await new SaveDocumentCommand(store).execute({ id: 'a', document: {}, db: 'other' }, TestContext.create());

      assert.equal(saved.db, 'other');
    });

    it('refuses an input without id or document', async () => {
      const command = new SaveDocumentCommand(new InMemoryDocumentStore());

      await assert.rejects(command.execute({ id: 'a' } as never, TestContext.create()), (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.BAD_INPUT);
    });
  });
});
