import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ERROR_CODE, RUN_STATUS, STEP_STATUS, type Flow } from '../../src/index.ts';
import { FakeScrapAnything } from '../../src/testing/fake-scrap-anything.ts';
import { createTestScrapme, type TestScrapme } from '../../src/testing/test-scrapme.ts';
import { BiznesradarUrls } from './biznesradar-urls.ts';
import { REPORT_PERIODICITY, type IncomeStatement } from './biznesradar.models.ts';
import { BiznesradarModule } from './biznesradar.module.ts';

const FIXTURE = new URL('./fixtures/dom-development-q.html', import.meta.url);
const SYMBOL = 'DOM-DEVELOPMENT';
const URL_Q = BiznesradarUrls.incomeStatement(SYMBOL, REPORT_PERIODICITY.QUARTERLY);
const INPUT = { symbol: SYMBOL, url: URL_Q };

/**
 * The whole example: biznesradar.flow.xml with the real commands, parser and scrap-anything client;
 * scrap-anything is a local fake server, CouchDB / SMTP / LightyErrors are in-memory fakes.
 */
describe('biznesradar.flow.xml', () => {
  const api = new FakeScrapAnything();
  let apiUrl: string;
  let t: TestScrapme;
  let flow: Flow;

  before(async () => {
    api.page(URL_Q, { html: await readFile(FIXTURE, 'utf8'), title: 'DOM DEVELOPMENT', runningPolls: 2 });
    apiUrl = await api.start();
  });

  after(async () => {
    await api.stop();
  });

  beforeEach(async () => {
    t = createTestScrapme({ env: { SCRAP_ANYTHING_URL: apiUrl }, commands: BiznesradarModule.COMMANDS, configure: BiznesradarModule.register });
    flow = await t.scrapme.flow(BiznesradarModule.FLOW_FILE);
  });

  it('scrapes, parses, stores and mails — every step succeeds', async () => {
    const result = await t.scrapme.run(flow, INPUT);

    assert.equal(result.status, RUN_STATUS.SUCCEEDED, JSON.stringify(result.error));
    assert.deepEqual(result.steps.map((s) => [s.key, s.status]), ['page', 'report', 'saved', 'message', 'mail'].map((k) => [k, STEP_STATUS.SUCCEEDED]));
    assert.deepEqual(api.created.at(-1)?.body, { url: URL_Q, headers: { 'Accept-Language': 'pl-PL,pl;q=0.9' } });
  });

  it('stores the report under a stable id built by the XML template, with type set by the XML', async () => {
    await t.scrapme.run(flow, INPUT);

    const doc = await t.documents.get<IncomeStatement & { type: string }>(`biznesradar:income-statement:${SYMBOL}:${REPORT_PERIODICITY.QUARTERLY}`);
    assert.equal(doc?.type, 'income-statement');
    assert.equal(doc?.company, 'DOM DEVELOPMENT');
    assert.equal(doc?.periods.at(-1)?.values.IncomeRevenues, 599_947);
  });

  it('mails a summary of the latest quarters to MAIL_TO', async () => {
    await t.scrapme.run(flow, INPUT);

    assert.equal(t.mailer.sent.length, 1);
    assert.deepEqual(t.mailer.sent[0]?.to, ['owner@test.local']);
    assert.equal(t.mailer.sent[0]?.subject, '[scrapme] DOM DEVELOPMENT: 5 periods, latest 2026/Q2');
  });

  it('retries the save step while CouchDB is down and still finishes', async () => {
    t.documents.failNext = 2;

    const result = await t.scrapme.run(flow, INPUT);

    assert.equal(result.status, RUN_STATUS.SUCCEEDED);
    assert.equal(result.steps.find((s) => s.key === 'saved')?.attempts.length, 3);
    assert.equal(t.runs.errors.filter((e) => e.step === 'saved').length, 2);
    assert.equal(t.reporter.reports.length, 0);
  });

  it('fails at the scrape step for an unknown company, reports and stores the error, sends no mail', async () => {
    const result = await t.scrapme.run(flow, { symbol: 'NO-SUCH', url: BiznesradarUrls.incomeStatement('NO-SUCH', REPORT_PERIODICITY.QUARTERLY) });

    assert.equal(result.status, RUN_STATUS.FAILED);
    assert.equal(result.steps[0]?.attempts.length, 1, 'INVALID_TARGET is permanent - no flow retry');
    assert.equal(result.error?.code, 'INVALID_TARGET');
    assert.equal(result.steps[1]?.status, STEP_STATUS.SKIPPED);
    assert.equal(t.reporter.reports.length, 1);
    assert.equal(t.runs.only().status, RUN_STATUS.FAILED);
    assert.equal(t.mailer.sent.length, 0);
  });

  it('refuses to start without the required params', async () => {
    await assert.rejects(t.scrapme.run(flow, { symbol: SYMBOL }), (err: unknown) => (err as { code?: string }).code === ERROR_CODE.FLOW_INPUT);
  });
});
