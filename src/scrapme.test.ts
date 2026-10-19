import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { BUILTIN_COMMAND } from './commands/commands.models.ts';
import { FlowDefinitionError, FlowFailedError, PermanentError } from './flow/flow-errors.ts';
import { Commands } from './flow/flow.ts';
import { ERROR_CODE, RUN_STATUS } from './flow/flow.models.ts';
import { Scrapme } from './scrapme.ts';
import { FakeScrapAnything } from './testing/fake-scrap-anything.ts';
import { createTestScrapme } from './testing/test-scrapme.ts';

describe('Scrapme', () => {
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

  describe('scrape', () => {
    it('renders one page through the built-in scrape flow (src/flows/scrape.flow.xml)', async () => {
      const t = createTestScrapme({ env: { SCRAP_ANYTHING_URL: apiUrl } });

      const page = await t.scrapme.scrape({ url: 'https://ok.test/', headers: { 'Accept-Language': 'pl' } });

      assert.equal(page.html, '<h1>ok</h1>');
      assert.deepEqual(api.created.at(-1)?.body, { url: 'https://ok.test/', headers: { 'Accept-Language': 'pl' } });
      assert.equal(t.runs.only().flow, 'scrape');
      assert.equal(t.runs.only().status, RUN_STATUS.SUCCEEDED);
    });

    it('throws FlowFailedError for a 4xx target, unless allowHttpErrors', async () => {
      const t = createTestScrapme({ env: { SCRAP_ANYTHING_URL: apiUrl } });

      await assert.rejects(t.scrapme.scrape('https://missing.test/'), (err: unknown) => err instanceof FlowFailedError && err.cause instanceof PermanentError);
      assert.equal((await t.scrapme.scrape({ url: 'https://missing.test/', allowHttpErrors: true })).httpStatus, 404);
    });

    it('schedules a new server job when a job failed with a retryable code (SCRAPE_STEP_RETRIES)', async () => {
      const t = createTestScrapme({ env: { SCRAP_ANYTHING_URL: apiUrl, SCRAPE_STEP_RETRIES: '1' } });
      const before = api.created.length;

      await assert.rejects(t.scrapme.scrape('https://banned.test/'), FlowFailedError);

      assert.equal(api.created.length - before, 2);
      assert.equal(t.runs.errors.length, 2);
      assert.equal(t.reporter.reports.length, 1);
    });

    it('fails without retrying when the API secret is wrong', async () => {
      const t = createTestScrapme({ env: { SCRAP_ANYTHING_URL: apiUrl, SCRAP_ANYTHING_SECRET: 'wrong' } });

      await assert.rejects(t.scrapme.scrape('https://ok.test/'), FlowFailedError);

      assert.equal(t.runs.errors.length, 1);
      assert.ok(t.runs.errors[0]?.error.message.includes('401'));
    });
  });

  describe('create', () => {
    it('registers the built-in commands and the given ones', () => {
      const t = createTestScrapme({ commands: { Mine: Commands.from('mine', () => 1) } });

      assert.deepEqual(t.scrapme.commands.names(), [...Object.values(BUILTIN_COMMAND), 'Mine'].sort());
    });
  });

  describe('flow / flowFromXml', () => {
    it('loads the built-in scrape flow from its file', async () => {
      const flow = await createTestScrapme().scrapme.flow(Scrapme.SCRAPE_FLOW_FILE);

      assert.equal(flow.name, 'scrape');
      assert.deepEqual(flow.commands, [BUILTIN_COMMAND.SCRAPE_PAGE]);
    });

    it('refuses a flow with an unregistered command when it is loaded', () => {
      assert.throws(
        () => createTestScrapme().scrapme.flowFromXml('<flow name="x"><step key="a" command="Typo"/></flow>'),
        (err: unknown) => err instanceof FlowDefinitionError && err.code === ERROR_CODE.UNKNOWN_COMMAND,
      );
    });
  });

  describe('close', () => {
    it('closes the error reporter and the mailer', async () => {
      const t = createTestScrapme();

      await t.scrapme.close();

      assert.equal(t.reporter.closed, true);
      assert.equal(t.mailer.closed, 1);
    });
  });
});
