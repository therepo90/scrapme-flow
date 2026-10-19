import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Container } from 'inversify';
import { ScrapePageCommand } from './commands/scrape-page.command.ts';
import { ConfigError } from './config/config-builder.ts';
import { FlowDefinitionError } from './flow/flow-errors.ts';
import { Flow, FunctionCommand } from './flow/flow.ts';
import { ERROR_CODE, RUN_STATUS } from './flow/flow.models.ts';
import { RunWaitTimeoutError, Scrapme } from './scrapme.ts';
import { FakeScrapAnything } from './testing/fake-scrap-anything.ts';
import { TestConfig } from './testing/test-config.ts';
import { OPTIONAL_SERVICE, TestScrapme } from './testing/test-scrapme.ts';

const oneFlow = new Flow({ name: 'one', steps: [{ key: 'one', command: new FunctionCommand('one', () => 1) }] });
const scrapeFlow = new Flow({ name: 'scrape', retries: 1, params: { url: { required: true } }, steps: [{ key: 'page', command: ScrapePageCommand, input: { url: { from: 'url' } } }] });

describe('Scrapme', () => {
  describe('create', () => {
    it('checks the service options before connecting anything', () => {
      assert.throws(() => Scrapme.create({ ...TestConfig.services(), couch: { url: 'nope', user: 'a', password: 'b' } }), ConfigError);
    });

    it('makes its container a child of the app container', () => {
      const app = new Container();
      app.bind('answer').toConstantValue(42);

      const scrapme = Scrapme.create({ container: app, ...TestConfig.services() });

      assert.equal(scrapme.container.get('answer'), 42);
    });
  });

  describe('flow', () => {
    it('needs start() first', async () => {
      const scrapme = Scrapme.create(TestConfig.services());

      await assert.rejects(scrapme.flow(oneFlow), /not started/);
    });

    it('queues the run on the queue of its flow, starts that worker once, and the run succeeds', async () => {
      const t = await TestScrapme.create();

      const first = await t.run(oneFlow);
      await t.run(oneFlow);

      assert.equal(first.status, RUN_STATUS.SUCCEEDED);
      assert.equal(first.steps[0]?.output, 1);
      assert.deepEqual([...t.queue.handlers.keys()], ['scrapme_one']);
      assert.equal((await t.scrapme.listRuns()).length, 2);
    });

    it('refuses a different flow with a name that runs here already', async () => {
      const t = await TestScrapme.create();
      await t.run(oneFlow);
      const other = new Flow({ name: 'one', steps: [{ command: new FunctionCommand('two', () => 2) }] });

      await assert.rejects(t.scrapme.flow(other), FlowDefinitionError);
    });

    it('with worker: false only schedules (another process runs the flow)', async () => {
      const t = await TestScrapme.create({ worker: false });

      await t.scrapme.flow(oneFlow);

      assert.equal(t.queue.handlers.size, 0);
      assert.equal(t.queue.scheduled.length, 1);
    });
  });

  describe('waitFor', () => {
    it('returns the run once it is finished and gives up after timeoutMs', async () => {
      const t = await TestScrapme.create();
      const runId = await t.scrapme.flow(oneFlow);

      await assert.rejects(t.scrapme.waitFor(runId, { timeoutMs: 20, pollIntervalMs: 5 }), RunWaitTimeoutError);
      await t.queue.drain();
      assert.equal((await t.scrapme.waitFor(runId, { timeoutMs: 1_000, pollIntervalMs: 5 })).status, RUN_STATUS.SUCCEEDED);
    });
  });

  describe('a service that was not given', () => {
    it('fails only the step that needs it, with NOT_CONFIGURED, without running the flow again', async () => {
      const t = await TestScrapme.create({ without: [OPTIONAL_SERVICE.SCRAP_ANYTHING] });

      const run = await t.run(scrapeFlow, { url: 'https://ok.test/' });

      assert.equal(run.status, RUN_STATUS.FAILED);
      assert.equal(run.error?.code, ERROR_CODE.NOT_CONFIGURED);
      assert.equal(run.flowAttempts.length, 1);
    });
  });

  describe('scraping with the real client (fake scrap-anything)', () => {
    const api = new FakeScrapAnything()
      .page('https://ok.test/', { html: '<h1>ok</h1>', title: 'OK', runningPolls: 1 })
      .page('https://banned.test/', { html: '', failWith: { code: 'BLOCKED', message: '403 from target' } });
    let apiUrl: string;

    before(async () => {
      apiUrl = await api.start();
    });

    after(async () => {
      await api.stop();
    });

    it('renders a page in a flow and stores the step output', async () => {
      const t = await TestScrapme.create({ services: { scrapAnything: { url: apiUrl } } });

      const run = await t.run(scrapeFlow, { url: 'https://ok.test/' });

      assert.equal(run.status, RUN_STATUS.SUCCEEDED);
      assert.equal((run.steps[0]?.output as { html: string }).html, '<h1>ok</h1>');
    });

    it('retries a blocked page: command retries inside the attempt, then the whole flow again, then failed', async () => {
      const t = await TestScrapme.create({ services: { scrapAnything: { url: apiUrl, stepRetries: 1 } } });
      const before = api.created.length;

      const run = await t.run(scrapeFlow, { url: 'https://banned.test/' });

      assert.equal(run.status, RUN_STATUS.FAILED);
      assert.equal(api.created.length - before, 4, '2 flow attempts × (1 + stepRetries) server jobs');
      assert.equal(run.error?.code, 'BLOCKED');
      assert.equal(t.queue.failed.length, 1);
    });
  });
});
