import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import type { ServedProject } from '../../../../../tools/report-mutations/served-project';

// The other suites read the model the page embeds; this one reads what the page draws from it, in a browser.
const suite = reportMutations('apps/demo-shop/orders');
let served: ServedProject;
let browser: Browser;
let page: Page;
const pageErrors: string[] = [];

beforeAll(async () => {
  await suite.play();
  served = await suite.served();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  page.on('pageerror', (error) => pageErrors.push(error.message));
}, 40 * 60_000);
afterAll(async () => {
  await browser?.close();
  await suite.cleanUp();
});

async function open(address: string): Promise<void> {
  // A goto that changes only the hash stays on the page: the report reads its address once, when it loads.
  await page.goto('about:blank');
  await page.goto(served.pageAddress(`execution${address}`));
  await page.waitForLoadState('networkidle');
}

const boxOf = (scenarioKey: string) => open(`#tab=explorer&explore=scenario&scenario=${encodeURIComponent(scenarioKey)}&view=box`);

/** Each payload the Box opens, as its dialog draws it. */
async function payloadsShown(): Promise<string[]> {
  const buttons = page.locator('#usecaseBox').getByText('◉ payload');
  const shown: string[] = [];
  for (let index = 0; index < (await buttons.count()); index += 1) {
    await buttons.nth(index).click();
    shown.push(await page.locator('dialog[open]').first().innerText());
    await page.locator('dialog[open] .uc-dlg-x').first().click();
  }
  return shown;
}

/** The JSON blocks a drawn request shows, in their order: what was sent, then what was answered. */
const jsonBlocksOf = (text: string) => [...text.matchAll(/^\{[\s\S]*?^\}/gm)].map(([block]) => JSON.parse(block) as Record<string, unknown>);

// Read in orders' features: place-order.feature:14 reads the price of "mug-blue" in the catalog, has inventory
// reserve 2 of them for Alice (which answers RESERVED), records the order and its audit line, answers 201;
// place-order.feature:35 has inventory answer SHORTAGE for 3 "mug-red".
describe('the report of a run, as the page draws it', () => {
  it('draws the Box of a scenario with what it reads, its use case and what it writes', async () => {
    await boxOf('ordering/place-order.feature:14');
    const box = await page.locator('#usecaseBox').innerText();

    for (const drawn of ['Read a product', 'Reserve the stock of an order', 'Place an order', 'POST /orders', 'orders.created', 'events.created', '201']) expect(box).toContain(drawn);
  });

  it('opens the payload of a call on the text it sent and the one it got back, never an object unread', async () => {
    await boxOf('ordering/place-order.feature:14');
    const reservation = (await payloadsShown()).find((shown) => shown.includes('/reservations'));

    expect(reservation).toBeDefined();
    expect(reservation).not.toContain('[object Object]');
    const [sent, answered] = jsonBlocksOf(reservation!);
    expect(sent).toMatchObject({ sku: 'mug-blue', quantity: 2 });
    expect(answered).toEqual({ outcome: 'RESERVED' });
  });

  it('lists, under a mocked route of the APIs view, each answer a scenario gives with the request it answered', async () => {
    await open('#tab=explorer&explore=apis');
    await page.locator(`#apiList [data-key="${encodeURIComponent('inventory:reservations:reserveStock')}"]`).click();
    const detail = await page.locator('#apiDetail').innerText();
    const shortage = detail.slice(detail.indexOf('inventory is out of stock'));
    const [sent, answered] = jsonBlocksOf(shortage.slice(0, shortage.indexOf('Context:')));

    expect(sent).toMatchObject({ sku: 'mug-red', quantity: 3 });
    expect(answered).toEqual({ outcome: 'SHORTAGE' });
  });

  it('lists the use cases in the tree of the scenarios, with as many scenarios as their features hold', async () => {
    await open('#tab=explorer&explore=scenario');
    const useCases = await page.locator('#scnTree .tree-u').evaluateAll((nodes) => nodes.map((node) => `${node.querySelector('.tree-label')?.textContent} ${node.querySelector('.tree-n')?.textContent}`));

    expect(useCases).toEqual(['Cancel an order 7', 'Hide an order from the history 3', 'List my orders 5', 'Place an order 11', 'Refund an order 6']);
  });

  it('draws in the rights table who was let in, who was refused, and who was never tried', async () => {
    await open('#tab=rights');
    await page.getByText('Table', { exact: true }).first().click();
    const cells = await page.locator('#p-rights td[title]').evaluateAll((nodes) => nodes.map((node) => `${decodeURIComponent(node.getAttribute('data-name') ?? '')} · ${node.getAttribute('title')}`));

    expect(cells).toEqual(
      expect.arrayContaining([
        'Place an order · customer · allowed',
        'Place an order · support agent · forbidden',
        'Place an order · visitor · not authenticated',
        'Refund an order · customer · forbidden',
        'Refund an order · support agent · allowed',
        'List my orders · support agent · forbidden',
        'Hide an order from the history · support agent · unknown',
        'Cancel an order · visitor · not authenticated',
      ]),
    );
  });

  // Read in orders' semantics: two databases (db:orders, db:audit), three external APIs (inventory, catalog, payments)
  // and the bus orders publishes on; its features put each of the three APIs down, and nothing else.
  it('draws each system the scenarios touch under its family, and says which ones a scenario puts down', async () => {
    await open('#tab=explorer&explore=systems');
    const drawn = await page.locator('#systemCards').innerText();
    const at = (text: string) => drawn.indexOf(text);
    const families: [string, string[]][] = [
      ['Data', ['db:orders', 'db:audit']],
      ['External APIs', ['inventory:reservations', 'catalog:products', 'payments:refunds']],
      ['Messages', ['bus:orders']],
    ];
    const names = families.flatMap(([, systems]) => systems);
    const cardOf = (name: string) => drawn.slice(at(name), Math.min(...names.map(at).filter((index) => index > at(name)), drawn.length));

    families.forEach(([family, systems], index) => {
      const next = families[index + 1]?.[0];
      for (const system of systems) {
        expect(at(system)).toBeGreaterThan(at(family));
        if (next !== undefined) expect(at(system)).toBeLessThan(at(next));
      }
    });
    expect(names.filter((name) => /failure simulated/i.test(cardOf(name)))).toEqual(['inventory:reservations', 'catalog:products', 'payments:refunds']);
  });

  // Read in orders' code: "Place an order" has two entries, `current` (POST /orders) and `legacy` (POST /api/orders),
  // the second a way of the step that orders (ordering.steps.ts), which the default plan plays once, in the first
  // scenario using it: the confirmed order. "Support cannot place an order" (place-order.feature:84) uses that step
  // too, so its refusal is written for both entries and played through `current` only.
  it('says, on the sheet of the use case, the refusal written for an entry but not played through it', async () => {
    await open('#tab=explorer&explore=actions');
    await page.locator(`.act-card[data-name="${encodeURIComponent('Place an order')}"]:visible`).click();
    const rows = await page.locator('dialog[open] table.cases tbody tr').evaluateAll((nodes) =>
      nodes.map((node) => (node.classList.contains('cases-trigger') ? `entry ${node.textContent?.trim()}` : Array.from(node.querySelectorAll('td')).slice(0, 2).map((cell) => cell.textContent?.trim()).join(' · '))),
    );
    const legacy = rows.slice(rows.indexOf('entry legacy POST /api/orders') + 1);

    expect(rows).toContain('entry legacy POST /api/orders');
    expect(legacy).toContain('forbidden · Written, not played through the legacy route');
  });

  it('asks no business question about a refusal a scenario already writes', async () => {
    await open('');
    const questions = await page.locator('#homeQuestions .q-item').allInnerTexts();

    expect(questions.filter((question) => question.startsWith('“Place an order” — who is not allowed to do it?'))).toEqual([]);
  });

  it('draws every view it was asked without a script error', () => {
    expect(pageErrors).toEqual([]);
  });
});
