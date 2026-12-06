import { copyFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { chromium } from '@playwright/test';

import { CATALOGS, type Locale } from '../../packages/cucumber/src/i18n';

import { captureRights, captureSequence, captureUseCase } from './gallery';

const ROOT = resolve(import.meta.dirname, '../..');
const ORDERS_REPORT = join(ROOT, 'apps/demo-shop/orders/reports/semantic-report.html');
// Its use case reads a table and writes both a table and an event: every kind of box at once.
const INVENTORY_REPORT = join(ROOT, 'apps/demo-shop/inventory/reports/semantic-report.html');
// Embedded whole: the site asks it for one scenario's replay (`?embed=replay`).
const FRONT_REPORT = join(ROOT, 'apps/demo-shop/storefront/reports/semantic-report.html');

const outDirectory = resolve(process.argv[2] ?? join(ROOT, '../semantic-cucumber-site/src/assets/gallery'));
mkdirSync(outDirectory, { recursive: true });

const browser = await chromium.launch();
try {
  for (const locale of Object.keys(CATALOGS) as Locale[]) {
    await captureUseCase(
      browser,
      { report: INVENTORY_REPORT, action: 'Reserve the stock of an order', scenario: 'Enough units are available' },
      locale,
      outDirectory,
    );
    await captureSequence(
      browser,
      { report: ORDERS_REPORT, action: 'Place an order', scenario: 'The stock is reserved, the order is confirmed' },
      locale,
      outDirectory,
    );
    await captureRights(browser, ORDERS_REPORT, locale, outDirectory);
  }
  // Whole reports, for the site's "explore a report" links; the front one also serves the embedded replay.
  copyFileSync(ORDERS_REPORT, join(outDirectory, 'orders-report.html'));
  copyFileSync(FRONT_REPORT, join(outDirectory, 'front-report.html'));
  console.log(`Gallery written to ${outDirectory}, each capture once per language`);
} finally {
  await browser.close();
}
