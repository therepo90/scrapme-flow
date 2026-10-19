import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { testContext } from '../../src/testing/test-context.ts';
import { IncomeStatementParser } from './income-statement.parser.ts';
import { ParseIncomeStatementCommand } from './parse-income-statement.command.ts';

const FIXTURE = new URL('./fixtures/dom-development-q.html', import.meta.url);

describe('ParseIncomeStatementCommand', () => {
  describe('execute', () => {
    it('parses the scraped page with the injected parser, using the final URL and the job id', async () => {
      const page = { jobId: 'job-9', url: 'https://x.test/DOM,Q', finalUrl: 'https://x.test/DOM-final,Q', httpStatus: 200, title: null, contentType: 'text/html', html: await readFile(FIXTURE, 'utf8'), durationMs: 1, fetchedAt: '' };

      const report = await new ParseIncomeStatementCommand(new IncomeStatementParser()).execute({ symbol: 'DOM-DEVELOPMENT', page }, testContext());

      assert.equal(report.url, 'https://x.test/DOM-final,Q');
      assert.equal(report.scrapeJobId, 'job-9');
      assert.equal(report.symbol, 'DOM-DEVELOPMENT');
      assert.equal(report.periods.length, 5);
    });
  });
});
