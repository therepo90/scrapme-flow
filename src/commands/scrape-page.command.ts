import { inject, injectable, optional } from 'inversify';
import { RESULT_KIND, ScrapAnythingError, type ScrapAnythingClient, type ScrapeResult } from 'scrap-anything-client';
import type { ScrapmeConfig } from '../config/config.models.js';
import { TYPES } from '../di/types.js';
import { FlowErrors, NotConfiguredError, PermanentError } from '../flow/flow-errors.js';
import { ERROR_CODE, type Command, type CommandContext, type CommandOptions } from '../flow/flow.models.js';
import type { ScrapedPage, ScrapePageInput } from './commands.models.js';

/**
 * Renders a page with scrap-anything: schedules a job (createJob), waits for it (collect — the API is
 * asynchronous, a queue with its own retries behind it) and returns the HTML. One attempt = one server job.
 * When the attempt is aborted (step timeout, cancelled run) the server job is cancelled too. Retries follow the
 * client's `retryable` (TLS / invalid target / 4xx from the API = permanent).
 */
@injectable()
export class ScrapePageCommand implements Command<ScrapePageInput, ScrapedPage> {
  private static readonly FIRST_CLIENT_ERROR = 400;
  public readonly options: CommandOptions;

  public constructor(
    @inject(TYPES.ScrapAnythingClient) @optional() private readonly client: ScrapAnythingClient | undefined,
    @inject(TYPES.Config) config: ScrapmeConfig,
  ) {
    // waiting for the server job is the slow part: the attempt must outlive scrapAnything.waitTimeoutMs
    const s = config.scrapAnything;
    this.options = s ? { timeoutMs: s.stepTimeoutMs, retries: s.stepRetries } : { retries: 0 };
  }

  public async execute(input: ScrapePageInput, ctx: CommandContext): Promise<ScrapedPage> {
    if (!this.client) throw new NotConfiguredError('scrapAnything', 'ScrapePageCommand');
    if (!input?.url) throw new PermanentError('ScrapePageCommand needs { url }', { code: ERROR_CODE.BAD_INPUT });
    const client = this.client;
    const created = await client.createJob({
      url: input.url,
      ...(input.headers ? { headers: input.headers } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
    });
    ctx.logger.info('scrape job scheduled', { jobId: created.jobId, url: input.url, status: created.status });
    const res = await this.collect(client, created.jobId, ctx);
    ctx.logger.info('scrape job done', { jobId: res.jobId, httpStatus: res.result.httpStatus, attempts: res.job.attempts, ms: res.result.durationMs });

    if (res.result.kind !== RESULT_KIND.HTML || res.html === undefined) {
      throw new PermanentError(`${input.url} is not an HTML page (${res.result.contentType})`, { code: ERROR_CODE.NOT_HTML });
    }
    if (res.result.httpStatus >= ScrapePageCommand.FIRST_CLIENT_ERROR && !input.allowHttpErrors) {
      throw new PermanentError(`${input.url} answered HTTP ${res.result.httpStatus}`, { code: ERROR_CODE.HTTP_STATUS });
    }
    return {
      jobId: res.jobId,
      url: input.url,
      finalUrl: res.result.finalUrl,
      httpStatus: res.result.httpStatus,
      title: res.result.title,
      contentType: res.result.contentType,
      html: res.html,
      durationMs: res.result.durationMs,
      fetchedAt: new Date().toISOString(),
    };
  }

  public isRetryable(error: unknown): boolean {
    return error instanceof ScrapAnythingError ? error.retryable : FlowErrors.isRetryable(error);
  }

  /** Wait for the job; an abort of the attempt cancels it on the server (the next poll then ends the wait). */
  private async collect(client: ScrapAnythingClient, jobId: string, ctx: CommandContext): Promise<ScrapeResult> {
    const cancel = (): void => {
      ctx.logger.warn('attempt aborted, cancelling the scrape job', { jobId });
      client.cancelJob(jobId).catch((error: unknown) => ctx.logger.warn('could not cancel the scrape job', { jobId, error }));
    };
    if (ctx.signal.aborted) cancel();
    else ctx.signal.addEventListener('abort', cancel, { once: true });
    try {
      return await client.collect(jobId);
    } finally {
      ctx.signal.removeEventListener('abort', cancel);
    }
  }
}
