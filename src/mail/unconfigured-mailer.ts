import { injectable } from 'inversify';
import { NotConfiguredError } from '../flow/flow-errors.js';
import type { Mailer, SentMail } from './mail.models.js';

/** Bound when Scrapme.create got no `mail`: SendMailCommand fails at once with NOT_CONFIGURED. */
@injectable()
export class UnconfiguredMailer implements Mailer {
  public async send(): Promise<SentMail> {
    throw new NotConfiguredError('mail', 'SendMailCommand');
  }

  public close(): void {}
}
