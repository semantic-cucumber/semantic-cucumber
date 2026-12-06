import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, Drivers, useDrivers, type BrowserClient, type BrowserNetwork } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { openTheDrivers } from '../../../src/runtime/systems/drivers-opening';
import { forgetDeclaredPages } from '../../../src/runtime/front/pages';

afterEach(() => {
  forgetDrivers();
  forgetDeclaredPages();
});

/** A browser whose network, like a page that does not exist yet, refuses an interception asked for before it opens. */
function browserRefusingAnEarlyInterception() {
  let opened = false;
  let intercepting = false;
  const client: BrowserClient & BrowserNetwork = {
    async open() {
      opened = true;
    },
    async route() {
      if (!opened) throw new Error('route called before the browser opened');
      intercepting = true;
    },
    routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
    async navigate() {},
    async currentUrl() {
      return '*';
    },
    async readStorage() {
      return {};
    },
    async snapshot(projection) {
      return { subject: projection.subject, items: [], description: projection.description };
    },
    async isVisible() {
      return true;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  };
  return { client, intercepting: () => intercepting };
}

describe('the opening of the drivers before the first scenario', () => {
  // A scenario that places no mock reads its calls only if the interception is set before it: set before the page
  // exists, a browser client has nothing to intercept on.
  it('sets the interception of the API calls once the browser is open', async () => {
    const browser = browserRefusingAnEarlyInterception();
    useDrivers({ browser: Drivers.browser(browser.client), http: new BrowserApiDriver(browser.client) });

    await openTheDrivers();

    expect(browser.intercepting()).toBe(true);
  });
});
