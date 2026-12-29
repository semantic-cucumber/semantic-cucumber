import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { INVENTORY_SOURCE } from '../src/action-inventory';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});

async function inventoryOf(html: string): Promise<Adapters.ReplayInteractive[]> {
  const page = await browser.newPage();
  await page.setContent(html);
  const found = await page.evaluate(`(${INVENTORY_SOURCE})(document, () => true, () => ({}), null)`);
  await page.close();
  return found as Adapters.ReplayInteractive[];
}

describe('the action inventory, in a browser', () => {
  it('tells disabled the controls of a disabled fieldset, except those of its first legend', async () => {
    const found = await inventoryOf(`<form><fieldset disabled><legend><button type="button">Help</button></legend><button>Save</button><input aria-label="E-mail"></fieldset></form>`);
    expect(found.map((element) => [element.name, element.disabled])).toEqual([['Help', undefined], ['Save', true], ['E-mail', true]]);
  });
});
