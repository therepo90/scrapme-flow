/** Names of the built-in commands in flow XML (`<step command="ScrapePage">`). */
export const BUILTIN_COMMAND = {
  SCRAPE_PAGE: 'ScrapePage',
  SAVE_DOCUMENT: 'SaveDocument',
  SEND_MAIL: 'SendMail',
} as const;
export type BuiltinCommand = (typeof BUILTIN_COMMAND)[keyof typeof BUILTIN_COMMAND];

/**
 * Input of ScrapePageCommand. scrap-anything decides how long to wait (it always waits until the page —
 * SPA or not — has rendered) and retries on its own, so there is nothing to tune per page.
 */
export interface ScrapePageInput {
  url: string;
  /** Extra request headers for the target (e.g. Accept-Language). */
  headers?: Record<string, string>;
  /** 0–100, higher runs first on the server. */
  priority?: number;
  /** Accept HTTP 4xx answers of the target as a result (default: PermanentError HTTP_STATUS). */
  allowHttpErrors?: boolean;
}

/** Output of ScrapePageCommand. */
export interface ScrapedPage {
  jobId: string;
  url: string;
  finalUrl: string;
  httpStatus: number;
  title: string | null;
  contentType: string;
  html: string;
  durationMs: number;
  fetchedAt: string;
}

/** Input of SaveDocumentCommand. */
export interface SaveDocumentInput {
  /** Document id (same id = new revision of the same document). */
  id: string;
  document: Record<string, unknown>;
  /** Default COUCHDB_DB. */
  db?: string;
}

/** Input of SendMailCommand. */
export interface SendMailInput {
  /** Default MAIL_TO. */
  to?: string | string[];
  subject: string;
  text: string;
  html?: string;
}
