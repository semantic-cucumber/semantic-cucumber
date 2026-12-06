import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { serveProject, type ServedProject } from '../../../../../tools/report-mutations/served-project';

// 077: a history played as commits make it — inventory before and after a scenario — read on the home and its panel.
const inventory = reportMutations('apps/demo-shop/inventory');
const onlyTheWarehouseRestocks = `  Scenario: Only the warehouse restocks
    Given the warehouse holds 0 units of mug-red
    And an internal service is allowed to reserve stock
    When the internal service takes delivery of 5 mug-red
    Then the internal service receives 403
    And the stock is untouched

`;
const played = inventory.history([
  { stack: 'mysql,kafka', edited: { file: 'features/stock/restock.feature', replacements: [[onlyTheWarehouseRestocks, '']] } },
  { stack: 'mysql,kafka' },
]);
let served: ServedProject;

beforeAll(async () => {
  await inventory.play();
  served = await serveProject(inventory.asPlayed.service, played.kept.lastReports, played.kept.store);
}, 20 * 60_000);
afterAll(async () => {
  served?.close();
  await inventory.cleanUp();
});

// Read in inventory's features: 15 scenarios; « Only the warehouse restocks » is the one where restocking answers 403,
// the forbidden case of « Restock a product ». The first run is the suite before that scenario was written.
describe('the history of a suite, as its home and its history panel draw it', () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
    await page.goto(served.pageAddress('home'));
    await page.waitForLoadState('networkidle');
  });
  afterAll(() => browser?.close());

  it('keeps one point per run of the default stack', () => {
    expect(played.kept.homeLine.map((point) => point.measures.scenarios)).toEqual([14, 15]);
  });

  // Both runs are minutes old: a history younger than the week names the day it starts (d06).
  it('says on the home the scenario the suite gained since the history began, and draws a curve under each gauge', async () => {
    const firstRun = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' }).format(new Date(played.kept.homeLine[0]!.at));

    expect(await page.locator('body').innerText()).toContain(`+1 scenario since ${firstRun}.`);
    expect(await page.locator('.spark .spark-line').count()).toBeGreaterThan(0);
  });

  it('tells, in the history panel, the case the new scenario covered and the scenarios gained', async () => {
    await page.locator('.history-open').first().click();
    const panel = page.locator('.history').first();
    // The changes come from the server once the panel opens.
    await expect.poll(() => panel.innerText(), { timeout: 10_000 }).toContain('Restock a product: forbidden');
    const told = await panel.innerText();

    expect(told).toContain('Scenarios: 14 → 15');
    expect(await panel.locator('.metric[data-metric="scenarios"]').innerText()).toMatch(/15\s+\+1/);
  });
});
