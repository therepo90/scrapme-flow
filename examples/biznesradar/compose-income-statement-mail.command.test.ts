import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { testContext } from '../../src/testing/test-context.ts';
import type { IncomeStatement } from './biznesradar.models.ts';
import { ComposeIncomeStatementMailCommand } from './compose-income-statement-mail.command.ts';
import type { IncomeStatementMail } from './income-statement.mail.ts';

describe('ComposeIncomeStatementMailCommand', () => {
  describe('execute', () => {
    it('returns what the injected composer makes of the report and the saved document', async () => {
      const calls: unknown[] = [];
      const composer = { compose: (report: IncomeStatement, saved: unknown) => (calls.push([report.symbol, saved]), { subject: 'S', text: 'T' }) } as unknown as IncomeStatementMail;
      const saved = { db: 'd', id: 'i', rev: 'r', created: true, url: 'u' };

      const message = await new ComposeIncomeStatementMailCommand(composer).execute({ report: { symbol: 'DOM' } as IncomeStatement, saved }, testContext());

      assert.deepEqual(message, { subject: 'S', text: 'T' });
      assert.deepEqual(calls, [['DOM', saved]]);
    });
  });
});
