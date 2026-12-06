import { afterEach, describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import { browserDriver, forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import type { BrowserClient, BrowserConditions } from '../../src/browser/browser-client';

function browserUnder(options: { applies?: boolean } = {}) {
  const applied: BrowserConditions[] = [];
  const client: BrowserClient = {
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    ...(options.applies === false
      ? {}
      : {
          async applyConditions(conditions: BrowserConditions) {
            applied.push(conditions);
          },
        }),
    async snapshot(projection) {
      return { subject: projection.subject, items: [] };
    },
    async isVisible() {
      return false;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  };
  useDrivers({ browser: Drivers.browser(client) });
  return applied;
}

afterEach(() => forgetDrivers());

describe('the conditions a scenario plays the browser under', () => {
  it('are handed to the client as written', async () => {
    const applied = browserUnder();

    await browserDriver().applyConditions({ online: false, screen: { width: 390, height: 844 } });

    expect(applied).toEqual([{ online: false, screen: { width: 390, height: 844 } }]);
  });

  it('name the method the client lacks to set them', async () => {
    browserUnder({ applies: false });

    await expect(browserDriver().applyConditions({ online: false })).rejects.toThrow(/applyConditions\(\)/u);
  });

  it('refuse a condition the library does not know, naming the known ones', async () => {
    browserUnder();

    await expect(browserDriver().applyConditions({ language: 'fr' } as never)).rejects.toThrow(/"language".*clock, online, permissions, screen/su);
  });
});
