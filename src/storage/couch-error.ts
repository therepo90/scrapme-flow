/** A CouchDB request answered with an unexpected status. 5xx/409-on-update are worth retrying. */
export class CouchError extends Error {
  private static readonly CONFLICT = 409;
  private static readonly SERVER_ERROR = 500;
  /** got's status when there was no response at all. */
  private static readonly NO_RESPONSE = 0;
  private static readonly BODY_PREVIEW_CHARS = 300;
  public readonly retryable: boolean;

  public constructor(
    operation: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`CouchDB ${operation} -> HTTP ${status}${body ? `: ${JSON.stringify(body).slice(0, CouchError.BODY_PREVIEW_CHARS)}` : ''}`);
    this.name = 'CouchError';
    this.retryable = status >= CouchError.SERVER_ERROR || status === CouchError.CONFLICT || status === CouchError.NO_RESPONSE;
  }
}
