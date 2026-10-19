import type { ServiceOptions } from '../src/index.js';

/**
 * The examples are apps: they read their own .env (scrapme itself reads no environment variables) and pass
 * the connection data to Scrapme.create. Keys and defaults: .env.example.
 */
export class ExampleServices {
  public static fromEnv(env: NodeJS.ProcessEnv = process.env): ServiceOptions {
    const v = (key: string, fallback: string): string => env[key]?.trim() || fallback;
    const optional = (key: string): string | undefined => env[key]?.trim() || undefined;
    const scrapSecret = optional('SCRAP_ANYTHING_SECRET');
    const smtpHost = optional('SMTP_HOST');
    const lightyDsn = optional('LIGHTY_DSN');
    return {
      logLevel: v('LOG_LEVEL', 'info') as ServiceOptions['logLevel'],
      postgres: { connectionString: v('POSTGRES_URL', 'postgres://scrapme:scrapme@localhost:5434/scrapme') },
      couch: { url: v('COUCHDB_URL', 'http://localhost:5985'), user: v('COUCHDB_USER', 'admin'), password: v('COUCHDB_PASSWORD', 'admin') },
      ...(scrapSecret ? { scrapAnything: { url: v('SCRAP_ANYTHING_URL', 'http://localhost:3000'), apiSecret: scrapSecret } } : {}),
      ...(smtpHost ? { mail: { host: smtpHost, port: Number(v('SMTP_PORT', '1026')), from: v('MAIL_FROM', 'scrapme <scrapme@localhost>'), to: v('MAIL_TO', 'owner@localhost').split(',').map((s) => s.trim()) } } : {}),
      ...(lightyDsn ? { lighty: { dsn: lightyDsn } } : {}),
    };
  }

  /** Where the monitor (./scripts/monitor.sh) shows a run. */
  public static monitorLink(runId: string, env: NodeJS.ProcessEnv = process.env): string {
    return 'http://localhost:' + (env.MONITOR_PORT?.trim() || '3100') + '/#' + runId;
  }
}
