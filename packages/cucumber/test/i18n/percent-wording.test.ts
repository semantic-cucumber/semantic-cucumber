import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../src/i18n';

describe('a percentage, as each language writes it', () => {
  it('writes its decimal by the language, and no decimal for a whole number', () => {
    const french = createTranslator(CATALOGS.fr, 'fr');
    const english = createTranslator(CATALOGS.en, 'en');

    expect([french('percent.shown', { percent: 65.7 }), english('percent.shown', { percent: 65.7 }), french('percent.shown', { percent: 66 })]).toEqual(['65,7%', '65.7%', '66%']);
  });
});
