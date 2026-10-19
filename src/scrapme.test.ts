import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Container } from 'inversify';
import type { ScrapedPage } from './commands/commands.models.ts';
import { FlowDefinitionError, FlowFailedError, PermanentError } from './flow/flow-errors.ts';
import { Flow, FunctionCommand } from './flow/flow.ts';
import { RUN_STATUS } from './flow/flow.models.ts';
import { scrapeFlow } from './flows/scrape.flow.ts';
import { Scrapme } from './scrapme.ts';
import { FakeScrapAnything } from './testing/fake-scrap-anything.ts';
import { TestConfig } from './testing/test-config.ts';
import { TestScrapme } from './testing/test-scrapme.ts';

describe('Scrapme', () => {
  describe('create', () => {
    it('takes the flow as a Flow or as a plain config (checked)', () => {
      const one = new FunctionCommand('one', () => 1);

      assert.ok(Scrapme.create({ flow: { name: 'plain', steps: [{ command: one }] }, config: TestConfig.create() }).flow instanceof Flow);
      assert.throws(() => Scrapme.create({ flow: { name: 'bad', steps: [] }, config: TestConfig.create() }), FlowDefinitionError);
    });

    it('makes its container a child of the app container', () => {
      const app = new Container();
      app.bind('answer').toConstantValue(42);

      const scrapme = Scrapme.create({ container: app, flow: scrapeFlow, config: TestConfig.create() });

      assert.equal(scrapme.container.get('answer'), 42);
    });
  });

  describe('run (the built-in scrapeFlow)', () => {
    const api = new FakeScrapAnything()
      .page('https://ok.test/', { html: '<h1>ok</h1>', title: 'OK', runningPolls: 1 })
      .page('https://missing.test/', { html: 'not found', httpStatus: 404 })
      .page('https://banned.test/', { html: '', failWith: { code: 'BLOCKED', message: '403 from target' } });
    let apiUrl: string;

    before(async () => {
      apiUrl = await api.start();
    });

    after(async () => {
      await api.stop();
    });

    it('renders one page and stores the run', async () => {
      const t = TestScrapme.create(scrapeFlow, { env: { SCRAP_ANYTHING_URL: apiUrl } });

      const { page } = await t.scrapme.runOrThrow<{ page: ScrapedPage }>({ url: 'https://ok.test/', headers: { 'Accept-Language': 'pl' } });

      assert.equal(page.html, '<h1>ok</h1>');
      assert.deepEqual(api.created.at(-1)?.body, { url: 'https://ok.test/', headers: { 'Accept-Language': 'pl' } });
      assert.equal(t.runs.only().flow, 'scrape');
      assert.equal(t.runs.only().status, RUN_STATUS.SUCCEEDED);
    });

    it('fails for a 4xx target, unless allowHttpErrors', async () => {
      const t = TestScrapme.create(scrapeFlow, { env: { SCRAP_ANYTHING_URL: apiUrl } });

      await assert.rejects(t.scrapme.runOrThrow({ url: 'https://missing.test/' }), (err: unknown) => err instanceof FlowFailedError && err.cause instanceof PermanentError);
      const { page } = await t.scrapme.runOrThrow<{ page: ScrapedPage }>({ url: 'https://missing.test/', allowHttpErrors: true });
      assert.equal(page.httpStatus, 404);
    });

    it('schedules a new server job when a job failed with a retryable code (SCRAPE_STEP_RETRIES)', async () => {
      const t = TestScrapme.create(scrapeFlow, { env: { SCRAP_ANYTHING_URL: apiUrl, SCRAPE_STEP_RETRIES: '1' } });
      const before = api.created.length;

      const result = await t.scrapme.run({ url: 'https://banned.test/' });

      assert.equal(result.status, RUN_STATUS.FAILED);
      assert.equal(api.created.length - before, 2);
      assert.equal(t.runs.errors.length, 2);
      assert.equal(t.reporter.reports.length, 1);
    });

    it('fails without retrying when the API secret is wrong', async () => {
      const t = TestScrapme.create(scrapeFlow, { env: { SCRAP_ANYTHING_URL: apiUrl, SCRAP_ANYTHING_SECRET: 'wrong' } });

      await t.scrapme.run({ url: 'https://ok.test/' });

      assert.equal(t.runs.errors.length, 1);
      assert.ok(t.runs.errors[0]?.error.message.includes('401'));
    });
  });
});
