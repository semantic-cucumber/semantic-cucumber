import { describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import type { BrowserClient } from '../../src/browser/browser-client';

const client: BrowserClient = {
  async open() {},
  async navigate() {},
  async currentUrl() {
    return '/';
  },
  async readLocalStorage() {
    return {};
  },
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

describe('a browser driver', () => {
  // A sign-in by the form is measured only where the session can be read: elsewhere it is not measured, never refused.
  it('says whether its client can read the session the application placed', () => {
    expect(Drivers.browser(client).readsSession()).toBe(false);
    expect(Drivers.browser({ ...client, readSession: async () => ({ cookies: {}, localStorage: {} }) }).readsSession()).toBe(true);
  });
});
