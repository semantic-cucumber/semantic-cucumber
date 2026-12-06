import { describe, expect, it } from 'vitest';
import { CATALOGS, SUPPORTED_LOCALES } from '../../src/i18n';

// The internal design notes are numbered 001, 002…: such a number in a message points a user to a
// document they will never see.
const INTERNAL_NOTE = /\b0\d{2}\b/;

function texts(value: unknown, key = ''): [string, string][] {
  if (typeof value === 'string') return [[key, value]];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([child, nested]) => texts(nested, key === '' ? child : `${key}.${child}`));
}

describe('catalogues', () => {
  for (const locale of SUPPORTED_LOCALES) {
    it(`cite no internal evolution number (${locale})`, () => {
      const leaks = texts(CATALOGS[locale]).filter(([, text]) => INTERNAL_NOTE.test(text));
      expect(leaks.map(([key, text]) => `${key}: ${text.match(INTERNAL_NOTE)?.[0]}`)).toEqual([]);
    });
  }
});
