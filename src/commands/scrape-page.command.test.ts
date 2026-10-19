import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ScrapAnythingClient, ScrapeJobFailedError } from 'scrap-anything-client';
import { PermanentError } from '../flow/flow-errors.ts';
import { ERROR_CODE } from '../flow/flow.models.ts';
import { FakeScrapAnything } from '../testing/fake-scrap-anything.ts';
import { TestConfig } from '../testing/test-config.ts';
import { TestContext } from '../testing/test-context.ts';
import { ScrapePageCommand } from './scrape-page.command.ts';

describe('ScrapePageCommand', () => {
  const api = new FakeScrapAnything()
    .page('https://ok.test/', { html: '<h1>ok</h1>', title: 'OK', runningPolls: 2 })
    .page('https://missing.test/', { html: 'not found', httpStatus: 404 })
    .page('https://pdf.test/', { html: '', contentType: 'application/pdf' })
    .page('https://banned.test/', { html: '', failWith: { code: 'BLOCKED', message: '403 from target' } })
    .page('https://slow.test/', { html: '<p>', runningPolls: 1_000 });
  let command: ScrapePageCommand;
  let client: ScrapAnythingClient;

  before(async () => {
    const baseUrl = await api.start();
    client = new ScrapAnythingClient({ baseUrl, apiSecret: TestConfig.API_SECRET, pollIntervalMs: 2, waitTimeoutMs: 2_000, retries: 0 });
    command = new ScrapePageCommand(client, TestConfig.create());
  });

  after(async () => {
    await api.stop();
  });

  describe('execute', () => {
    it('schedules a job with only url / headers / priority, waits for it and returns the rendered page', async () => {
      const page = await command.execute({ url: 'https://ok.test/', headers: { 'Accept-Language': 'pl' }, priority: 5 }, TestContext.create());

      assert.equal(page.html, '<h1>ok</h1>');
      assert.equal(page.title, 'OK');
      assert.equal(page.httpStatus, 200);
      assert.deepEqual(api.created.at(-1)?.body, { url: 'https://ok.test/', headers: { 'Accept-Language': 'pl' }, priority: 5 });
      assert.equal(api.rejected.length, 0, 'the API accepted the job (no removed fields like waitUntil)');
    });

    it('treats a 4xx answer of the target as permanent, unless allowHttpErrors', async () => {
      await assert.rejects(command.execute({ url: 'https://missing.test/' }, TestContext.create()), (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.HTTP_STATUS);

      const page = await command.execute({ url: 'https://missing.test/', allowHttpErrors: true }, TestContext.create());
      assert.equal(page.httpStatus, 404);
    });

    it('refuses a file result as NOT_HTML', async () => {
      await assert.rejects(command.execute({ url: 'https://pdf.test/' }, TestContext.create()), (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.NOT_HTML);
    });

    it('fails with the job error, retryable as the client says', async () => {
      await assert.rejects(command.execute({ url: 'https://banned.test/' }, TestContext.create()), (err: unknown) => {
        assert.ok(err instanceof ScrapeJobFailedError);
        assert.equal(err.code, 'BLOCKED');
        assert.equal(command.isRetryable(err), true);
        return true;
      });
      await assert.rejects(command.execute({ url: 'https://unknown.test/' }, TestContext.create()), (err: unknown) => !command.isRetryable(err));
    });

    it('cancels the server job when the attempt is aborted', async () => {
      const ac = new AbortController();
      setTimeout(() => ac.abort(new Error('step timeout')), 20);

      await assert.rejects(command.execute({ url: 'https://slow.test/' }, TestContext.create({ signal: ac.signal })));

      assert.equal(api.cancelled.at(-1), api.created.at(-1)?.jobId);
    });

    it('fails with NOT_CONFIGURED when Scrapme got no scrapAnything', async () => {
      const unconfigured = new ScrapePageCommand(undefined, TestConfig.create());

      await assert.rejects(unconfigured.execute({ url: 'https://ok.test/' }, TestContext.create()), (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.NOT_CONFIGURED);
    });

    it('refuses an input without url', async () => {
      await assert.rejects(command.execute({} as never, TestContext.create()), (err: unknown) => err instanceof PermanentError && err.code === ERROR_CODE.BAD_INPUT);
    });
  });
});
