import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Text } from './text.ts';

describe('Text.normalizeSpace', () => {
  it('turns every run of whitespace (also tabs, new lines, no-break spaces) into one space and trims', () => {
    assert.equal(Text.normalizeSpace('  Przychody ze\n\t  sprzedaży  '), 'Przychody ze sprzedaży');
  });

  it('returns an empty string for whitespace only', () => {
    assert.equal(Text.normalizeSpace(' \n '), '');
  });
});
