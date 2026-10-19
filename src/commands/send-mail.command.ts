import { inject, injectable } from 'inversify';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { PermanentError } from '../flow/flow-errors.js';
import { ERROR_CODE, type Command, type CommandContext } from '../flow/flow.models.js';
import type { Mailer, SentMail } from '../mail/mail.models.js';
import type { SendMailInput } from './commands.models.js';

/** Sends an e-mail (SMTP; Mailpit in dev). Recipients default to MAIL_TO. Rejected addresses are not retried. */
@injectable()
export class SendMailCommand implements Command<SendMailInput, SentMail> {
  public constructor(
    @inject(TYPES.Mailer) private readonly mailer: Mailer,
    @inject(TYPES.Config) private readonly config: ScrapmeConfig,
  ) {}

  public async execute(input: SendMailInput, ctx: CommandContext): Promise<SentMail> {
    if (!input?.subject || !input.text) throw new PermanentError('SendMailCommand needs { subject, text }', { code: ERROR_CODE.BAD_INPUT });
    const to = input.to === undefined ? [...this.config.mail.to] : Array.isArray(input.to) ? input.to : [input.to];
    if (to.length === 0) throw new PermanentError('no recipients (input.to or MAIL_TO)', { code: ERROR_CODE.BAD_INPUT });
    const sent = await this.mailer.send({ to, subject: input.subject, text: input.text, ...(input.html ? { html: input.html } : {}) });
    ctx.logger.info('mail sent', { to, subject: input.subject, messageId: sent.messageId, ui: this.config.mail.uiUrl });
    return sent;
  }
}
