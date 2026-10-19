import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeSpace } from './text.ts';

describe('normalizeSpace', () => {
  it('turns every run of whitespace (also tabs, new lines, no-break spaces) into one space and trims', () => {
    assert.equal(normalizeSpace('  Przychody ze\n\t  sprzedaży  '), 'Przychody ze sprzedaży');
  });

  it('returns an empty string for whitespace only', () => {
    assert.equal(normalizeSpace(' \n '), '');
  });
});
