import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The head of a front scenario's detail: its name, the pages it crossed, the ways it was played through.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;
const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) =>
  scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;
const variants = ((storefront.execution as unknown as { variants?: Record<string, { way: string }[]> }).variants ?? {}) as Record<string, { way: string }[]>;
const withWays = storefront.scenarios.find((scenario) => (variants[runKeyOf(scenario)] ?? []).length > 0)!;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

async function scenarios(): Promise<OpenPage> {
  opened = await openPage(renderFromModel(storefront, { locale: 'en' }));
  await click(opened, opened.document.querySelector<HTMLElement>('.tab[data-panel="p-front-scn"]')!);
  return opened;
}

const click = async (page: OpenPage, target: HTMLElement) => {
  target.click();
  await page.settle();
};
const head = (page: OpenPage) => page.document.getElementById('fsHead')!;
const leafOf = async (page: OpenPage, key: string) => {
  for (let closed = page.document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]'); closed !== null; closed = page.document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]')) await click(page, closed);
  return Array.from(page.document.querySelectorAll<HTMLElement>('#fsTree .tree-scn')).find((leaf) => decodeURIComponent(leaf.dataset['key']!) === key)!;
};

describe('the head of a front scenario', () => {
  it('names the scenario shown and the pages its journey crossed, the declared ones leading to their sheet', async () => {
    const page = await scenarios();
    const name = page.document.querySelector('#fsTree .tree-scn[aria-current="true"]')?.textContent;
    const declared = head(page).querySelector<HTMLElement>('.fs-chip.cl')!;

    await click(page, declared);

    expect(head(page).querySelector('h2')?.textContent).toBe(name);
    expect(head(page).querySelectorAll('.fs-journey .fs-sep').length).toBe(head(page).querySelectorAll('.fs-journey .fs-chip').length - 1);
    expect((page.document.getElementById('pageSheet') as HTMLDialogElement).open).toBe(true);
    expect(page.document.querySelector('#pageSheetMeta .fp-route')?.textContent).toBe(declared.dataset['page']);
  });

  it('shows the scenario again through a way chosen among its ways, the chip of that way marked', async () => {
    const page = await scenarios();
    await click(page, await leafOf(page, runKeyOf(withWays)));
    const other = Array.from(head(page).querySelectorAll<HTMLElement>('.fs-way')).find((chip) => chip.dataset['way'] !== '')!;

    await click(page, other);

    expect(Array.from(head(page).querySelectorAll<HTMLElement>('.fs-way.on')).map((chip) => chip.dataset['way'])).toEqual([other.dataset['way']]);
    expect(decodeURIComponent(page.document.location.hash)).toContain('way=');
  });

  it('goes with the detail into a sheet that shows the scenario, and comes back with it', async () => {
    const page = await scenarios();
    const name = head(page).querySelector('h2')?.textContent;
    await click(page, head(page).querySelector<HTMLElement>('.fs-chip.cl')!);
    const crossing = page.document.querySelector<HTMLElement>('#pageSheet .ps-scn')!;
    const crossed = crossing.textContent;

    await click(page, crossing);
    const inSheet = [
      page.document.querySelector('#pageSheet .trail-level #fsHead') !== null,
      page.document.querySelector('#pageSheet #fsHead h2')?.textContent,
    ];
    (page.document.getElementById('pageSheet') as HTMLDialogElement).close();
    await page.settle();

    expect(inSheet).toEqual([true, crossed]);
    expect([page.document.querySelector('#fsDetail #fsHead') !== null, head(page).querySelector('h2')?.textContent]).toEqual([true, name]);
  });

  it('tells its head to the guard', async () => {
    const page = await scenarios();

    expect(Object.keys((head(page) as HTMLElement & { shownView?: object }).shownView ?? {})).toEqual(['name', 'journey', 'ways', 'effects']);
  });
});
