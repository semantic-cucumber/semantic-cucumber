import { describe, expect, it } from 'vitest';
import { BrowserDriver } from '../../src/browser/browser.driver';
import type { BrowserClient, DomProjection, SerializedLocator } from '../../src/browser/browser-client';

function client(filtersByContent: boolean) {
  const clicked: SerializedLocator[] = [];
  const read: DomProjection[] = [];
  const port: BrowserClient = {
    ...(filtersByContent ? { filtersByContent: true as const } : {}),
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async snapshot(projection) {
      read.push(projection);
      return { subject: projection.subject, items: [] };
    },
    async isVisible() {
      return true;
    },
    async click(locator) {
      clicked.push(locator);
    },
    async fill() {},
    async select() {},
    async close() {},
  };
  return { driver: new BrowserDriver(port), clicked, read };
}

const bobsRow: SerializedLocator = { kind: 'css', value: 'li', has: [{ select: 'strong', text: 'Bob' }] };
const withdrawBob: SerializedLocator = { kind: 'role', role: 'button', name: 'Retirer', within: bobsRow };

describe('a locator that keeps only the element holding a text', () => {
  it('reaches a client that says it filters by content', async () => {
    const { driver, clicked } = client(true);

    await driver.click(withdrawBob);

    expect(clicked).toEqual([withdrawBob]);
  });

  // Ignored, the filter would leave the first row's button, clicked without a word: the wrong person loses access.
  it('is refused before a client that does not say so, rather than acting on the first row', async () => {
    const { driver, clicked } = client(false);

    await expect(driver.click(withdrawBob)).rejects.toThrow(/filtersByContent/);
    expect(clicked).toEqual([]);
  });

  it('is refused as well when it reads, as an element is read before a gesture', async () => {
    const { driver, read } = client(false);
    const projection: DomProjection = { subject: 'accesses', select: '', selectKind: 'locator', locator: withdrawBob, data: '(element) => ({})', mode: 'state', capture: false };

    await expect(driver.state(projection).since(null)).rejects.toThrow(/filtersByContent/);
    expect(read).toEqual([]);
  });
});
