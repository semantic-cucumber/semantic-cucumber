import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The Pages of a front, as the reader uses them: the grid, a page opened on its tabs, the way back, its address.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;
const shownPages = (storefront.pages ?? []).filter((page) => page.kind === 'page');
const cart = shownPages.find((page) => page.route === '/cart')!;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

async function reportAt(address = ''): Promise<OpenPage> {
  opened = await openPage(renderFromModel(storefront, { locale: 'en' }), address ? `http://localhost/#${address}` : undefined);
  return opened;
}

async function pages(): Promise<OpenPage> {
  const page = await reportAt();
  await click(page, page.document.querySelector<HTMLElement>('.tab[data-panel="p-front-pages"]')!);
  return page;
}

const click = async (page: OpenPage, target: HTMLElement) => {
  target.click();
  await page.settle();
};
const all = (document: Document, selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const address = (document: Document) => decodeURIComponent(document.location.hash);
const cardOf = (document: Document, route: string) => all(document, '#fpGrid .fp-card').find((card) => card.querySelector('.fp-route')?.textContent === route)!;
const tabs = (document: Document) => all(document, '#fpPage .fp-tabs button').map((button) => [button.dataset['v'], button.classList.contains('on')]);

describe('the Pages of a front', () => {
  it('draws the grid the first time its tab opens, a card for each page shown', async () => {
    const page = await reportAt();
    const before = page.document.getElementById('fpGrid')?.children.length;

    await click(page, page.document.querySelector<HTMLElement>('.tab[data-panel="p-front-pages"]')!);

    expect(before).toBe(0);
    expect(page.document.querySelector('#fpGrid .view-title')?.textContent).toBe('Pages');
    expect(
      all(page.document, '#fpGrid .fp-card .fp-route')
        .map((route) => route.textContent)
        .sort(),
    ).toEqual(shownPages.map((shown) => shown.route).sort());
    expect([page.document.getElementById('fpGrid')?.hidden, page.document.getElementById('fpPage')?.hidden]).toEqual([false, true]);
  });

  it('opens a page from its card, on its default tab, and names it in the address', async () => {
    const page = await pages();

    await click(page, cardOf(page.document, '/cart'));

    expect([page.document.getElementById('fpGrid')?.hidden, page.document.getElementById('fpPage')?.hidden]).toEqual([true, false]);
    expect(page.document.querySelector('#fpPage .fp-crumb a')?.textContent).toBe('Pages');
    expect(page.document.querySelector('#fpPage .fp-head .fp-route')?.textContent).toBe('/cart');
    expect(tabs(page.document).filter(([, on]) => on).length).toBe(1);
    expect(address(page.document)).toContain('page=/cart');
  });

  it('shows the elements of each tab, and the scenarios crossing the page on its own', async () => {
    const page = await pages();
    await click(page, cardOf(page.document, '/cart'));
    const views = tabs(page.document).map(([view]) => view as string);

    const shown: Record<string, unknown> = {};
    for (const view of views) {
      await click(page, page.document.querySelector<HTMLElement>(`#fpPage .fp-tabs button[data-v="${view}"]`)!);
      shown[view] =
        view === 'scenarios'
          ? all(page.document, '#fpScn option').length
          : all(page.document, '#fpPage .fp-body .fe-card').length + all(page.document, '#fpPage .fp-body .fs-empty').length;
      expect(tabs(page.document).filter(([, on]) => on)).toEqual([[view, true]]);
    }

    expect(views).toEqual(['ignored', 'used', 'scenarios']);
    expect(shown['scenarios']).toBe(cart.scenarios.length);
    expect(address(page.document)).toContain('pageView=scenarios');
  });

  it('shows beside the scenarios tab the scenario chosen in its list', async () => {
    const page = await pages();
    await click(page, cardOf(page.document, '/cart'));
    await click(page, page.document.querySelector<HTMLElement>('#fpPage .fp-tabs button[data-v="scenarios"]')!);
    const select = page.document.getElementById('fpScn') as HTMLSelectElement;
    const first = page.document.querySelector('#fpScnDetail #fsHead h2')?.textContent;

    select.value = '1';
    select.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('change'));
    await page.settle();

    expect(first).toBe(select.options[0]!.textContent);
    expect(page.document.querySelector('#fpScnDetail #fsHead h2')?.textContent).toBe(select.options[1]!.textContent);
  });

  it('opens an element of the page in its sheet, among the elements of its tab', async () => {
    const page = await pages();
    await click(page, cardOf(page.document, '/cart'));
    await click(page, page.document.querySelector<HTMLElement>('#fpPage .fp-tabs button[data-v="used"]')!);
    const cards = all(page.document, '#fpPage .fp-body .fe-card:not(.fp-stack)');

    await click(page, cards[0]!);

    expect((page.document.getElementById('feDlg') as HTMLDialogElement).open).toBe(true);
    expect(page.document.getElementById('feCount')?.textContent).toMatch(new RegExp(` / ${cards.length}$`));
    expect(page.document.getElementById('feTitle')?.textContent).toContain(cards[0]!.querySelector('.fe-name')?.textContent);
  });

  it('goes back to the grid from its crumb, the address no longer naming the page', async () => {
    const page = await pages();
    await click(page, cardOf(page.document, '/cart'));

    await click(page, page.document.querySelector<HTMLElement>('#fpPage .fp-crumb a')!);

    expect([page.document.getElementById('fpGrid')?.hidden, page.document.getElementById('fpPage')?.hidden]).toEqual([false, true]);
    expect(address(page.document)).not.toContain('page=');
  });

  it('opens the page its address names, on the tab it names, and says when it names none of its pages', async () => {
    const named = await reportAt('tab=pages&page=/cart&pageView=scenarios');
    const onScenarios = tabs(named.document).filter(([, on]) => on);
    await named.close();
    const missing = await reportAt('tab=pages&page=/nowhere');

    expect(onScenarios).toEqual([['scenarios', true]]);
    expect(missing.document.getElementById('navMiss')?.textContent).toContain('/nowhere');
  });

  it('opens a page crossed by a scenario in a sheet beside it, then in the Pages', async () => {
    const page = await reportAt();
    await click(page, page.document.querySelector<HTMLElement>('.tab[data-panel="p-front-scn"]')!);
    const chip = page.document.querySelector<HTMLElement>('#fsHead .fs-chip.cl')!;
    const route = chip.dataset['page'];

    await click(page, chip);
    const sheet = page.document.getElementById('pageSheet') as HTMLDialogElement;
    const inSheet = [
      sheet.open,
      page.document.querySelector('#pageSheetMeta .fp-route')?.textContent,
      all(page.document, '#pageSheetBody .fp-tabs button').length > 0,
    ];
    await click(page, page.document.getElementById('pageSheetOpen')!);

    expect(inSheet).toEqual([true, route, true]);
    expect([sheet.open, page.document.querySelector('#fpPage .fp-head .fp-route')?.textContent]).toEqual([false, route]);
  });

  it('tells its screens to the guard: the grid, the page opened, and the elements of its tab', async () => {
    const page = await pages();
    const grid = Object.keys((page.document.getElementById('fpGrid') as HTMLElement & { shownView?: object }).shownView ?? {});
    await click(page, cardOf(page.document, '/cart'));
    const told = (selector: string) => Object.keys((page.document.querySelector(selector) as HTMLElement & { shownView?: object }).shownView ?? {});

    expect(grid).toEqual(['title', 'lede', 'reserve', 'sections']);
    expect(told('#fpPage')).toEqual(['crumb', 'title', 'badge', 'route', 'open', 'captureShown', 'noCapture', 'caption', 'tabs', 'scenarios']);
    expect(told('#fpPage .fp-body')).toEqual(['empty', 'groups']);
  });
  it("leads from a capture's caption to its scenario on the Scenarios tab, the address naming it", async () => {
    const page = await pages();
    const caption = page.document.querySelector<HTMLElement>('#fpGrid .fp-origin')!;
    const route = caption.closest('.fp-card')!.querySelector('.fp-route')!.textContent;
    const captured = (shownPages.find((shown) => shown.route === route) as unknown as { capture: { scenario: string } }).capture.scenario;

    await click(page, caption);

    expect(page.document.querySelector('.tab.active')?.getAttribute('data-panel')).toBe('p-front-scn');
    expect(new URLSearchParams(page.document.location.hash.slice(1)).get('scenario')).toBe(captured.split('|')[0]);
  });
});
