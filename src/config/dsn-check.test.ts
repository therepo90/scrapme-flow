import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DsnCheck } from './dsn-check.ts';

describe('DsnCheck', () => {
  describe('isValid', () => {
    it('accepts http(s)://<key>@<host>/<project>', () => {
      assert.equal(DsnCheck.isValid('https://abc123@errors.example.com/scrapme'), true);
      assert.equal(DsnCheck.isValid('http://key@localhost:3001/p'), true);
    });

    it('refuses missing key, missing project, a password, other protocols and garbage', () => {
      for (const dsn of ['https://errors.example.com/p', 'https://key@errors.example.com/', 'https://key:secret@host/p', 'ftp://key@host/p', 'not-a-dsn']) {
        assert.equal(DsnCheck.isValid(dsn), false, dsn);
      }
    });
  });
});
