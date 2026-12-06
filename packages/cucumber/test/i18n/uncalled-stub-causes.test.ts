import { describe, expect, it } from 'vitest';
import { CATALOGS, SUPPORTED_LOCALES } from '../../src/i18n';

// The home, the screen of the incomplete scenarios and check each say what may explain a stub never called. The
// library cannot tell which cause holds: an order among them, or a cause one of the three leaves out, would mislead.
describe('the causes of a stub the service never called', () => {
  it.each(SUPPORTED_LOCALES)('are the same on the home and on the screen of the incomplete scenarios, in %s', (locale) => {
    const catalog = CATALOGS[locale] as Readonly<Record<string, unknown>>;

    expect(String(catalog['incomplete.explain.uncalledMock']).endsWith(`→ ${String(catalog['guide.uncalledMock.resolution'])}`)).toBe(true);
  });

  it.each(SUPPORTED_LOCALES)('are each said by check too, which adds what to do about a cache, in %s', (locale) => {
    const catalog = CATALOGS[locale] as Readonly<Record<string, unknown>>;
    const causes = String(catalog['guide.uncalledMock.resolution']).split('. ').map((sentence) => sentence.replace(/\.$/, ''));

    for (const cause of causes) expect(String(catalog['check.lastRun.uncalled.remedy'])).toContain(cause);
  });
});
