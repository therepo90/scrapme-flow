import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { PermanentError } from '../flow/flow-errors.ts';
import { ERROR_CODE } from '../flow/flow.models.ts';
import { FakeSmtpServer } from '../testing/fake-smtp-server.ts';
import { TestConfig } from '../testing/test-config.ts';
import { SmtpMailer } from './smtp-mailer.ts';

/** The real nodemailer against a fake SMTP server. */
describe('SmtpMailer', () => {
  const smtp = new FakeSmtpServer();
  let mailer: SmtpMailer;

  before(async () => {
    const port = await smtp.start();
    smtp.rejectRecipients.add('nobody@x.test');
    mailer = new SmtpMailer(TestConfig.create({ SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_TIMEOUT_MS: '2000', MAIL_FROM: 'scrapme <scrapme@x.test>' }));
  });

  afterEach(() => {
    mailer.close();
  });

  after(async () => {
    await smtp.stop();
  });

  describe('send', () => {
    it('sends from MAIL_FROM to the recipients', async () => {
      const sent = await mailer.send({ to: ['owner@x.test'], subject: 'Hello', text: 'Body' });

      const message = smtp.messages.at(-1);
      assert.equal(message?.from, 'scrapme@x.test');
      assert.deepEqual(message?.to, ['owner@x.test']);
      assert.ok(message?.data.includes('Subject: Hello'));
      assert.deepEqual(sent.to, ['owner@x.test']);
      assert.ok(sent.messageId);
    });

    it('turns a 5xx refusal into a PermanentError MAIL_REJECTED', async () => {
      await assert.rejects(
        mailer.send({ to: ['nobody@x.test'], subject: 'S', text: 'T' }),
        (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.MAIL_REJECTED,
      );
    });
  });
});
