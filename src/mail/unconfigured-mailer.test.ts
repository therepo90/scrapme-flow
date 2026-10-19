import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NotConfiguredError } from '../flow/flow-errors.ts';
import { UnconfiguredMailer } from './unconfigured-mailer.ts';

describe('UnconfiguredMailer', () => {
  it('fails to send with NOT_CONFIGURED, naming the missing option', async () => {
    await assert.rejects(new UnconfiguredMailer().send(), (err: unknown) => err instanceof NotConfiguredError && err.message.includes('mail'));
  });
});
