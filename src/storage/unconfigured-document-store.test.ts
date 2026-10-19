import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NotConfiguredError } from '../flow/flow-errors.ts';
import { ERROR_CODE } from '../flow/flow.models.ts';
import { UnconfiguredDocumentStore } from './unconfigured-document-store.ts';

describe('UnconfiguredDocumentStore', () => {
  it('fails every call with NOT_CONFIGURED, naming the missing option', async () => {
    const store = new UnconfiguredDocumentStore();

    await assert.rejects(store.save(), (err: unknown) => err instanceof NotConfiguredError && err.code === ERROR_CODE.NOT_CONFIGURED && err.message.includes('couch'));
    await assert.rejects(store.get(), NotConfiguredError);
  });
});
