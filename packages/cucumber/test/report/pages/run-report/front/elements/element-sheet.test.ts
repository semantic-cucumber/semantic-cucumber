import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The sheet of a front element: one element large, its siblings a click or a key away, its scenarios and the page
// it stands on opened in its trail.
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
const text = (element: Element | null | undefined) => (element?.textContent ?? '').trim();

/** The Elements tab, and the sheet of its first card that has siblings, a scenario and a page to show. */
async function sheetOpened(): Promise<{ readonly page: OpenPage; readonly sheet: HTMLDialogElement }> {
  opened = await openPage(renderFromModel(storefront, { locale: 'en' }));
  const page = opened;
  await click(page, page.document.querySelector('.tab[data-panel="p-front-el"]')!);
  const sheet = page.document.getElementById('feDlg') as HTMLDialogElement;
  for (const card of Array.from(page.document.querySelectorAll('#feBody .fe-card:not(.fp-stack)'))) {
    await click(page, card);
    if (sheet.querySelector('.fe-scn') && sheet.querySelector('#feToPage') && !(sheet.querySelector('#feNext') as HTMLButtonElement).disabled)
      return { page, sheet };
    sheet.close();
  }
  throw new Error('no element with a scenario, a page and a sibling');
}

describe('the sheet of a front element', () => {
  it('opens one element large, its place among its siblings counted', async () => {
    const { sheet } = await sheetOpened();

    expect([sheet.open, text(sheet.querySelector('#feCount')).split('/').length, (sheet.querySelector('#fePrev') as HTMLButtonElement).disabled]).toEqual([
      true,
      2,
      true,
    ]);
  });

  it('steps to the next sibling by its button and back by the arrow key', async () => {
    const { page, sheet } = await sheetOpened();
    const first = text(sheet.querySelector('#feTitle'));

    await click(page, sheet.querySelector('#feNext')!);
    const second = text(sheet.querySelector('#feTitle'));
    sheet.dispatchEvent(new (page.document.defaultView as unknown as typeof window).KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await page.settle();

    expect([second === first, text(sheet.querySelector('#feTitle'))]).toEqual([false, first]);
  });

  it("opens a scenario of the element in the sheet's trail, the siblings out of reach while it is open", async () => {
    const { page, sheet } = await sheetOpened();
    const name = text(sheet.querySelector('.fe-scn'));
    const title = text(sheet.querySelector('#feTitle'));

    await click(page, sheet.querySelector('.fe-scn')!);
    await click(page, sheet.querySelector('#feNext')!);

    expect([text(sheet.querySelector('.trail-here')), text(sheet.querySelector('#feTitle'))]).toEqual([name, title]);
  });

  it('draws in its trail the page the element stands on, with the scenarios crossing it', async () => {
    const { page, sheet } = await sheetOpened();

    await click(page, sheet.querySelector('#feToPage')!);
    const level = sheet.querySelector('.trail-level:not([hidden])');

    expect([
      (sheet.querySelector('.trail-root') as HTMLElement).hidden,
      level?.querySelector('.ps-scns-h') !== null,
      level?.querySelector('.fp-tabs') !== null,
    ]).toEqual([true, true, true]);
    await click(page, sheet.querySelector('.trail-step')!);
    expect([(sheet.querySelector('.trail-root') as HTMLElement).hidden, sheet.querySelectorAll('.trail-level').length]).toEqual([false, 0]);
  });

  it('goes two levels down, the page then a scenario crossing it, named from the element, and back up one level', async () => {
    const { page, sheet } = await sheetOpened();
    const element = text(sheet.querySelector('#feTitle')).split(' ').slice(1).join(' ');
    await click(page, sheet.querySelector('#feToPage')!);
    const pageLabel = text(sheet.querySelector('.trail-here'));
    await click(page, sheet.querySelector('.trail-level:not([hidden]) .ps-scn')!);
    const crumbs = Array.from(sheet.querySelectorAll('.trail-crumbs > *')).map((part) => [part.className, text(part)]);

    await click(page, sheet.querySelectorAll('.trail-step')[1]!);

    expect(crumbs.slice(0, 4)).toEqual([
      ['trail-step', element],
      ['trail-sep', '›'],
      ['trail-step', pageLabel],
      ['trail-sep', '›'],
    ]);
    expect([
      sheet.querySelectorAll('.trail-level').length,
      text(sheet.querySelector('.trail-here')),
      sheet.querySelector('.trail-level:not([hidden]) .ps-scns-h') !== null,
    ]).toEqual([1, pageLabel, true]);
  });
});
