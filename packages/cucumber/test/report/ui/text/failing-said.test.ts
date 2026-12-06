import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { failingSaid } from '../../../../src/report/ui/text/failing-said';
import { translatorOf } from '../../../../src/report/shell/start/page-context';

describe('the scenarios failing a run, as a page that tells of several projects says them', () => {
  const say = (locale: 'en' | 'fr') => translatorOf(createTranslator(CATALOGS[locale], locale) as never, locale);

  it('names each status with its count, so that one not defined is not said failing', () => {
    const mixed = failingSaid([{ status: 'failed', count: 3 }, { status: 'undefined', count: 5 }]);

    expect([say('en')(mixed), say('fr')(mixed)]).toEqual(['3 failing, 5 undefined', '3 en échec, 5 non définis']);
    expect(say('en')(failingSaid([{ status: 'undefined', count: 1 }]))).toBe('1 undefined');
  });
});
