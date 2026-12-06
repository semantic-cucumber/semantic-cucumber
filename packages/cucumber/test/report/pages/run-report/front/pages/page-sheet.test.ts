import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The sheet of a front page, beside a scenario: opened from the scenario's chip, its crossing scenarios shown in
// its trail, the way to the page in the Pages.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

const click = async (page: OpenPage, target: Element) => {
  (target as HTMLElement).click();
  await page.settle();
};

/** The scenarios tab, its first scenario that crosses a page, and the sheet of that page opened from its chip. */
async function sheetOpened(): Promise<{ readonly page: OpenPage; readonly route: string; readonly sheet: HTMLDialogElement }> {
  opened = await openPage(renderFromModel(storefront, { locale: 'en' }));
  const page = opened;
  await click(page, page.document.querySelector('.tab[data-panel="p-front-scn"]')!);
  for (let closed = page.document.querySelector('#fsTree .tree-node[aria-expanded="false"]'); closed !== null; closed = page.document.querySelector('#fsTree .tree-node[aria-expanded="false"]')) await click(page, closed);
  for (const item of Array.from(page.document.querySelectorAll('#fsTree .tree-scn'))) {
    await click(page, item);
    const chip = page.document.querySelector<HTMLElement>('#fsHead .fs-chip.cl');
    if (chip === null) continue;
    await click(page, chip);
    return { page, route: chip.dataset['page']!, sheet: page.document.getElementById('pageSheet') as HTMLDialogElement };
  }
  throw new Error('no scenario crosses a page');
}

describe('the sheet of a front page', () => {
  it('opens beside the scenario: the page by its route, the scenarios crossing it, the one shown marked', async () => {
    const { route, sheet } = await sheetOpened();

    expect([sheet.open, sheet.querySelector('.fp-route')?.textContent]).toEqual([true, route]);
    expect(sheet.querySelectorAll('.ps-scn').length).toBeGreaterThan(0);
    expect(sheet.querySelectorAll('.ps-scn.on').length).toBe(1);
  });

  it("opens a crossing scenario in the sheet's trail, and goes back to the page by its crumb", async () => {
    const { page, sheet } = await sheetOpened();
    const scenario = sheet.querySelector('.ps-scn')!;
    const name = scenario.querySelector('span:last-child')?.textContent;

    await click(page, scenario);
    const deep = [
      (sheet.querySelector('.trail-crumbs') as HTMLElement).hidden,
      sheet.querySelector('.trail-here')?.textContent,
      (sheet.querySelector('#pageSheetBody') as HTMLElement).hidden,
    ];
    await click(page, sheet.querySelector('.trail-step')!);

    expect(deep).toEqual([false, name, true]);
    expect([(sheet.querySelector('.trail-crumbs') as HTMLElement).hidden, (sheet.querySelector('#pageSheetBody') as HTMLElement).hidden]).toEqual([
      true,
      false,
    ]);
  });

  it('takes the reader to the page in the Pages, the sheet closed', async () => {
    const { page, route, sheet } = await sheetOpened();

    await click(page, sheet.querySelector('#pageSheetOpen')!);

    expect([
      sheet.open,
      page.document.getElementById('p-front-pages')?.classList.contains('active'),
      page.document.querySelector('#fpPage .fp-route')?.textContent,
    ]).toEqual([false, true, route]);
  });

  it('shows the elements of the page on its tabs, a tab chosen marked', async () => {
    const { page, sheet } = await sheetOpened();
    const tabs = Array.from(sheet.querySelectorAll<HTMLElement>('.fp-tabs button'));
    const last = tabs[tabs.length - 1]!;

    await click(page, last);

    expect(Array.from(sheet.querySelectorAll<HTMLElement>('.fp-tabs button')).map((tab) => tab.classList.contains('on'))).toEqual(
      tabs.map((tab) => tab === last),
    );
  });
});
