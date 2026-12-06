import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../../../screen-guards/page-reading';

// The comparison of two mocks, as the reader uses it: opened from a mock, another chosen, closed and opened again.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(here, '../../../../../..', 'screen-guards', 'models');

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

const click = async (page: OpenPage, target: HTMLElement) => {
  target.click();
  await page.settle();
};

/** The APIs of the first bench model offering a comparison, its first endpoint with one opened. */
async function comparable(): Promise<OpenPage> {
  for (const file of fs
    .readdirSync(MODELS)
    .filter((name) => name.endsWith('.model.json'))
    .sort()) {
    const model = JSON.parse(fs.readFileSync(path.join(MODELS, file), 'utf8')) as ReportModel;
    const page = await openPage(renderFromModel(model, { locale: 'en' }));
    await click(page, page.document.querySelector<HTMLElement>('.tab[data-panel="p-search"]')!);
    const switcher = page.document.querySelector<HTMLElement>('#exploreSwitch [data-view="apis"]');
    if (switcher && !switcher.hidden) {
      await click(page, switcher);
      for (const mode of Array.from(page.document.querySelectorAll<HTMLElement>('#apiModeSwitch button'))) {
        await click(page, mode);
        for (let at = 0; at < page.document.querySelectorAll('#apiList .api-ep').length; at++) {
          await click(page, page.document.querySelectorAll<HTMLElement>('#apiList .api-ep')[at]!);
          if (page.document.querySelector('#apiDetail .api-cmp-btn')) return (opened = page);
        }
      }
    }
    await page.close();
  }
  throw new Error('no bench model offers a comparison of two mocks');
}

const dialog = (page: OpenPage) => page.document.getElementById('apiCmpDlg') as HTMLDialogElement;
const select = (page: OpenPage) => page.document.getElementById('apiCmpSel') as HTMLSelectElement;
const headings = (page: OpenPage) => Array.from(page.document.querySelectorAll('#apiCmpBody .d2-hd')).map((heading) => heading.textContent);
const choose = async (page: OpenPage, index: number) => {
  select(page).selectedIndex = index;
  select(page).dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('change'));
  await page.settle();
};

describe('the comparison of two mocks', () => {
  it('opens on the mock chosen, compared with the first of the others', async () => {
    const page = await comparable();

    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);

    expect(dialog(page).open).toBe(true);
    expect(headings(page)).toEqual([page.document.getElementById('apiCmpTitle')?.textContent, select(page).options[0]!.textContent]);
    expect(page.document.querySelectorAll('#apiCmpBody .d2').length).toBeGreaterThan(2);
  });

  it('compares with the mock chosen in its list', async () => {
    const page = await comparable();
    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);
    const last = select(page).options.length - 1;

    await choose(page, last);

    expect(headings(page)[1]).toBe(select(page).options[last]!.textContent);
  });

  it('opens again on the first of the others, whichever was chosen before it closed', async () => {
    const page = await comparable();
    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);
    await choose(page, select(page).options.length - 1);
    dialog(page).close();

    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);

    expect([select(page).selectedIndex, headings(page)[1]]).toEqual([0, select(page).options[0]!.textContent]);
  });

  it('closes from its cross and from its backdrop', async () => {
    const page = await comparable();
    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);
    await click(page, page.document.getElementById('apiCmpClose')!);
    const byCross = dialog(page).open;
    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);

    await click(page, dialog(page));

    expect([byCross, dialog(page).open]).toEqual([false, false]);
  });

  it('tells its comparison and the mocks it offers to the guard', async () => {
    const page = await comparable();

    await click(page, page.document.querySelector<HTMLElement>('#apiDetail .api-cmp-btn')!);

    expect(Object.keys((dialog(page) as HTMLDialogElement & { shownView?: object }).shownView ?? {})).toEqual(['title', 'headings', 'rows', 'choices']);
  });
});
