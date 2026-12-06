import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../../../screen-guards/page-reading';

// The sheet of a system, as the reader uses it: opened from its card, a scenario shown under a trail, the way back.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const orders = JSON.parse(fs.readFileSync(path.join(here, '../../../../../..', 'screen-guards', 'models', 'demo-shop-orders.model.json'), 'utf8')) as ReportModel;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

async function systems(): Promise<OpenPage> {
  opened = await openPage(renderFromModel(orders, { locale: 'en' }));
  await click(opened, opened.document.querySelector<HTMLElement>('.tab[data-panel="p-search"]')!);
  await click(opened, opened.document.querySelector<HTMLElement>('#exploreSwitch [data-view="systems"]')!);
  return opened;
}

const click = async (page: OpenPage, target: HTMLElement) => {
  target.click();
  await page.settle();
};
const card = (page: OpenPage, name: string) => page.document.querySelector<HTMLElement>(`#systemCards [data-system="${encodeURIComponent(name)}"]`)!;
const dialog = (page: OpenPage) => page.document.getElementById('systemDlg') as HTMLDialogElement;
const crumbs = (page: OpenPage) => page.document.querySelector<HTMLElement>('#systemDlg .trail-crumbs')!;
const boxIn = (page: OpenPage, selector: string) => page.document.querySelector(`${selector} #usecaseBox`) !== null;
const deep = (page: OpenPage) => [
  dialog(page).classList.contains('trail-deep'),
  crumbs(page).hidden,
  page.document.getElementById('systemDlgBody')!.hidden,
  page.document.querySelectorAll('#systemDlg .trail-level').length,
];

describe('the sheet of a system', () => {
  it('opens on its card, headed by its nature and its name, its scenarios listed last', async () => {
    const page = await systems();

    await click(page, card(page, 'payments:refunds'));

    expect(dialog(page).open).toBe(true);
    expect([page.document.getElementById('systemDlgEyebrow')?.textContent, page.document.getElementById('systemDlgTitle')?.textContent]).toEqual([
      'System · External API',
      'payments:refunds',
    ]);
    expect(page.document.querySelectorAll('#systemDlgBody .system-sheet__scenario').length).toBeGreaterThan(0);
    expect(deep(page)).toEqual([false, true, false, 0]);
  });

  it('shows a scenario under a trail: the system to go back to, the scenario, and the way to the explorer', async () => {
    const page = await systems();
    await click(page, card(page, 'payments:refunds'));
    const scenario = page.document.querySelector<HTMLElement>('#systemDlgBody .system-sheet__scenario')!;
    const name = scenario.textContent!.trim();

    await click(page, scenario);

    expect(deep(page)).toEqual([true, false, true, 1]);
    expect(Array.from(crumbs(page).children).map((part) => [part.className, part.textContent])).toEqual([
      ['trail-step', 'payments:refunds'],
      ['trail-sep', '›'],
      ['trail-here', name],
      ['trail-leave', 'Open in the Explorer →'],
    ]);
    expect(boxIn(page, '#systemDlg .trail-level')).toBe(true);
  });

  it('goes back to the system from the trail, the Box given back to the explorer', async () => {
    const page = await systems();
    await click(page, card(page, 'payments:refunds'));
    await click(page, page.document.querySelector<HTMLElement>('#systemDlgBody .system-sheet__scenario')!);

    await click(page, crumbs(page).querySelector<HTMLElement>('.trail-step')!);

    expect(deep(page)).toEqual([false, true, false, 0]);
    expect(boxIn(page, '#exploreScenario')).toBe(true);
  });

  it('opens again on the system, whatever scenario it showed when it closed', async () => {
    const page = await systems();
    await click(page, card(page, 'payments:refunds'));
    await click(page, page.document.querySelector<HTMLElement>('#systemDlgBody .system-sheet__scenario')!);
    dialog(page).close();
    await page.settle();
    const closed = boxIn(page, '#exploreScenario');

    await click(page, card(page, 'inventory:reservations'));

    expect(closed).toBe(true);
    expect([page.document.getElementById('systemDlgTitle')?.textContent, ...deep(page)]).toEqual(['inventory:reservations', false, true, false, 0]);
  });

  it('leads to the view of the explorer that covers the system, the sheet closed', async () => {
    const page = await systems();
    await click(page, card(page, 'payments:refunds'));

    await click(page, page.document.querySelector<HTMLElement>('#systemDlgBody [data-see="apis"]')!);

    expect([dialog(page).open, page.document.getElementById('exploreApis')?.hidden, page.document.getElementById('exploreSystems')?.hidden]).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('closes from its cross and from its backdrop', async () => {
    const page = await systems();
    await click(page, card(page, 'payments:refunds'));
    await click(page, page.document.getElementById('systemDlgClose')!);
    const byCross = dialog(page).open;
    await click(page, card(page, 'payments:refunds'));

    await click(page, dialog(page));

    expect([byCross, dialog(page).open]).toEqual([false, false]);
  });

  it('tells its sheet to the guard', async () => {
    const page = await systems();

    await click(page, card(page, 'payments:refunds'));

    expect(Object.keys((dialog(page) as HTMLDialogElement & { shownView?: object }).shownView ?? {})).toEqual([
      'eyebrow',
      'title',
      'figures',
      'sections',
      'links',
      'scenariosTitle',
      'scenarios',
      'empty',
    ]);
  });
});
