import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

/**
 * Just enough SMTP for nodemailer (no TLS, no auth): EHLO, MAIL FROM, RCPT TO, DATA, QUIT. Recipients in
 * `rejectRecipients` get "550"; messages are kept in `messages` (raw data).
 */
export class FakeSmtpServer {
  private static readonly CRLF = '\r\n';
  private static readonly END_OF_DATA = '\r\n.\r\n';
  public readonly messages: { from: string; to: string[]; data: string }[] = [];
  public readonly rejectRecipients = new Set<string>();
  private server: Server | null = null;

  public async start(): Promise<number> {
    this.server = createServer((socket) => this.session(socket));
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    return (this.server!.address() as AddressInfo).port;
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private session(socket: Socket): void {
    const reply = (line: string): void => void socket.write(`${line}${FakeSmtpServer.CRLF}`);
    let buffer = '';
    let inData = false;
    let from = '';
    let to: string[] = [];
    reply('220 fake-smtp ready');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        if (inData) {
          const end = buffer.indexOf(FakeSmtpServer.END_OF_DATA);
          if (end === -1) return;
          this.messages.push({ from, to, data: buffer.slice(0, end) });
          buffer = buffer.slice(end + FakeSmtpServer.END_OF_DATA.length);
          inData = false;
          reply('250 2.0.0 queued as fake');
          continue;
        }
        const eol = buffer.indexOf(FakeSmtpServer.CRLF);
        if (eol === -1) return;
        const line = buffer.slice(0, eol);
        buffer = buffer.slice(eol + FakeSmtpServer.CRLF.length);
        const verb = line.split(' ')[0]!.toUpperCase();
        const arg = FakeSmtpServer.address(line);
        if (verb === 'EHLO' || verb === 'HELO') reply('250 fake-smtp');
        else if (verb === 'MAIL') {
          from = arg;
          to = [];
          reply('250 2.1.0 ok');
        } else if (verb === 'RCPT') {
          if (this.rejectRecipients.has(arg)) reply('550 5.1.1 no such user');
          else {
            to.push(arg);
            reply('250 2.1.5 ok');
          }
        } else if (verb === 'DATA') {
          inData = true;
          reply('354 end with <CRLF>.<CRLF>');
        } else if (verb === 'RSET' || verb === 'NOOP') reply('250 ok');
        else if (verb === 'QUIT') {
          reply('221 bye');
          socket.end();
          return;
        } else reply('502 not implemented');
      }
    });
    socket.on('error', () => undefined);
  }

  /** "MAIL FROM:<a@b.c> SIZE=1" → "a@b.c" */
  private static address(line: string): string {
    const start = line.indexOf('<');
    const end = line.indexOf('>', start + 1);
    return start === -1 || end === -1 ? '' : line.slice(start + 1, end);
  }
}
