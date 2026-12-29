import { afterEach, describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import { browserDriver, forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import type { BrowserClient, Locale } from '../../src/browser/browser-client';

function browserOf(useLocale?: BrowserClient['useLocale']): void {
  const client = { ...(useLocale === undefined ? {} : { useLocale }) } as unknown as BrowserClient;
  useDrivers({ browser: Drivers.browser(client) });
}

afterEach(() => forgetDrivers());

describe('the language and time zone a browser client is asked for', () => {
  it('are handed to it', async () => {
    const applied: Locale[] = [];
    browserOf(async (locale) => void applied.push(locale));

    await browserDriver().useLocale({ language: 'fr-FR' });

    expect(applied).toEqual([{ language: 'fr-FR' }]);
  });

  it('name the method the client lacks to take them', async () => {
    browserOf();

    await expect(browserDriver().useLocale({ language: 'fr-FR' })).rejects.toThrow(/useLocale\(\)/);
    await expect(browserDriver().useLocale({})).resolves.toBeUndefined();
  });
});
