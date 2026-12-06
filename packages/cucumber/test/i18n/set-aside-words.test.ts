import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../src/i18n';

function textsOf(catalog: Readonly<Record<string, unknown>>): [string, string][] {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'string' ? [[key, value] as [string, string]] : Object.values(value as Record<string, string>).map((text) => [key, text] as [string, string]),
  );
}

function keysWriting(catalog: Readonly<Record<string, unknown>>, form: RegExp): string[] {
  return [...new Set(textsOf(catalog).filter(([, text]) => form.test(text)).map(([key]) => key))];
}

describe('the words the published vocabulary sets aside', () => {
  it('never give the When of a scenario the French noun the published vocabulary set aside: the reader knows the When, or the call it made', () => {
    expect(keysWriting(CATALOGS.fr, /(?<![\p{L}])actes?(?![\p{L}])/iu)).toEqual([]);
  });

  it('never call the When of a scenario an act in English, the verb staying free', () => {
    expect(keysWriting(CATALOGS.en, /\b(?:an?|the|each|every|no|its|this|that|same|any) acts?\b/i)).toEqual([]);
  });
});
