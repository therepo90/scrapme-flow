export interface MailMessage {
  to: string[];
  subject: string;
  text: string;
  html?: string;
}

export interface SentMail {
  messageId: string;
  to: string[];
}

/** Sends e-mail. SMTP 5xx (address rejected…) = PermanentError, everything else is retryable. */
export interface Mailer {
  send(message: MailMessage): Promise<SentMail>;
  close(): void;
}
