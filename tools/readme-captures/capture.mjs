import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from 'playwright';

const USAGE = 'node tools/readme-captures/capture.mjs <report of orders.html> <report of get-started.html>';
const OUTPUT_FOLDER = '.github/readme';
const MARGIN = 24;
const CANCELLED_ORDER = 'ordering%2Fcancel-order.feature%3A12';

const [ordersReport, getStartedReport] = process.argv.slice(2);
if (ordersReport === undefined || getStartedReport === undefined) {
  console.error(`Usage: ${USAGE}`);
  process.exit(1);
}

const shots = [
  {
    file: 'report-use-case.png',
    report: ordersReport,
    view: `#tab=explorer&explore=scenario&scenario=${CANCELLED_ORDER}&view=box`,
    element: '.scn-main',
  },
  {
    file: 'report-sequence.png',
    report: ordersReport,
    view: `#tab=explorer&explore=scenario&scenario=${CANCELLED_ORDER}&view=sequence`,
    element: '.scn-main',
  },
  { file: 'report-questions.png', report: getStartedReport, view: '#tab=summary', element: '#homeQuestionsSec' },
];

mkdirSync(OUTPUT_FOLDER, { recursive: true });
const browser = await chromium.launch();
for (const shot of shots) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  await page.goto(`${pathToFileURL(resolve(shot.report)).href}${shot.view}`);
  await page.locator(shot.element).waitFor();
  // The diagrams lay themselves out after the view is shown: an immediate capture catches them half drawn.
  await page.waitForTimeout(1500);
  const box = await page.locator(shot.element).boundingBox();
  // A capture of the whole page, clipped: a capture of the element alone draws the sticky header over its top.
  await page.screenshot({
    path: `${OUTPUT_FOLDER}/${shot.file}`,
    fullPage: true,
    clip: { x: box.x - MARGIN, y: box.y - MARGIN, width: box.width + 2 * MARGIN, height: box.height + 2 * MARGIN },
  });
  await page.close();
}
await browser.close();
