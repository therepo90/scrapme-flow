import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PermanentError } from '../flow/flow-errors.ts';
import { ERROR_CODE } from '../flow/flow.models.ts';
import { FakeMailer } from '../testing/fakes.ts';
import { testConfig } from '../testing/test-config.ts';
import { testContext } from '../testing/test-context.ts';
import { SendMailCommand } from './send-mail.command.ts';

describe('SendMailCommand', () => {
  describe('execute', () => {
    it('sends to MAIL_TO by default', async () => {
      const mailer = new FakeMailer();

      const sent = await new SendMailCommand(mailer, testConfig({ MAIL_TO: 'a@x.test,b@x.test' })).execute({ subject: 'S', text: 'T' }, testContext());

      assert.deepEqual(mailer.sent, [{ to: ['a@x.test', 'b@x.test'], subject: 'S', text: 'T' }]);
      assert.equal(sent.messageId, '<fake-1@test>');
    });

    it('sends to the given recipients and html', async () => {
      const mailer = new FakeMailer();

      await new SendMailCommand(mailer, testConfig()).execute({ to: 'c@x.test', subject: 'S', text: 'T', html: '<b>T</b>' }, testContext());

      assert.deepEqual(mailer.sent[0], { to: ['c@x.test'], subject: 'S', text: 'T', html: '<b>T</b>' });
    });

    it('refuses a mail without subject/text or without recipients', async () => {
      const command = new SendMailCommand(new FakeMailer(), testConfig());
      const badInput = (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.BAD_INPUT;

      await assert.rejects(command.execute({ subject: 'S' } as never, testContext()), badInput);
      await assert.rejects(command.execute({ to: [], subject: 'S', text: 'T' }, testContext()), badInput);
    });
  });
});
