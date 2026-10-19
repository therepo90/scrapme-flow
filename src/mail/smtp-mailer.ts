import { inject, injectable } from 'inversify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { PermanentError } from '../flow/flow-errors.js';
import { ERROR_CODE } from '../flow/flow.models.js';
import type { MailMessage, Mailer, SentMail } from './mail.models.js';

/** SMTP via nodemailer — in dev Mailpit (localhost:1025, UI :8025) catches everything. Connects on the first send. */
@injectable()
export class SmtpMailer implements Mailer {
  /** SMTP 5xx = permanent negative reply (RFC 5321) — sending the same message again fails the same way. */
  private static readonly PERMANENT_REPLY_CLASS = 5;
  private transporter: Transporter | null = null;

  public constructor(@inject(TYPES.Config) private readonly config: ScrapmeConfig) {}

  public async send(message: MailMessage): Promise<SentMail> {
    try {
      const info = await this.connection().sendMail({
        from: this.config.mail.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      });
      return { messageId: String(info.messageId ?? ''), to: message.to };
    } catch (err) {
      const code = (err as { responseCode?: number }).responseCode;
      if (typeof code === 'number' && Math.floor(code / 100) === SmtpMailer.PERMANENT_REPLY_CLASS) {
        throw new PermanentError(`SMTP ${code}: ${(err as Error).message}`, { code: ERROR_CODE.MAIL_REJECTED, cause: err });
      }
      throw err;
    }
  }

  public close(): void {
    this.transporter?.close();
    this.transporter = null;
  }

  private connection(): Transporter {
    if (!this.transporter) {
      const s = this.config.smtp;
      this.transporter = nodemailer.createTransport({
        host: s.host,
        port: s.port,
        secure: s.secure,
        ...(s.user ? { auth: { user: s.user, pass: s.password } } : {}),
        connectionTimeout: s.timeoutMs,
        greetingTimeout: s.timeoutMs,
        socketTimeout: s.timeoutMs,
      });
    }
    return this.transporter;
  }
}
