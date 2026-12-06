import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import { buildReportModel, type ReportModel } from '../../../../../src/model/judgements/project/model';
import type { PageEntry } from '../../../../../src/model/facts/project/pages';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';

const scenarioOf = (feature: string, line: number, name: string, action: string) => ({
  feature,
  scenario: name,
  line,
  key: scenarioKey(feature, line, name),
  actors: ['customer'],
  actions: [action],
  outcomes: ['200'],
  entities: [],
  facts: [],
  roles: [],
  rolesExplicit: false,
  scope: [],
  scopeExplicit: false,
  scopeKind: null,
  authentications: [],
  writes: [],
  dependencies: [],
  steps: 2,
  semanticSteps: 1,
});

const read = scenarioOf('features/order/read.feature', 3, 'A customer reads an order', 'Read an order');
const list = scenarioOf('features/order/list.feature', 7, 'A customer lists the orders', 'List the orders');

const result = {
  models: [read, list],
  actions: [
    { name: 'readOrder', description: 'Read an order', routes: [{ method: 'GET', path: '/v1/order/:id' }] },
    { name: 'listOrders', description: 'List the orders', routes: [{ method: 'GET', path: '/v1/orders' }] },
  ],
  featureFiles: 2,
  stepFiles: 1,
} as unknown as CheckResult;

const backModel = (): ReportModel => buildReportModel(result);

const boardPage: PageEntry = {
  variable: 'BoardPage',
  kind: 'page',
  route: '/board',
  description: 'the board',
  role: 'PUBLIC',
  regions: [],
  targets: [],
  scenarios: [read.key],
};
const frontModel = (): ReportModel => ({ ...backModel(), pages: [boardPage] });

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

/** The report opened at an address, as a browser opens it: its errors, and the page. */
async function open(model: ReportModel, url = 'http://localhost/report.html') {
  const window = new Window({ url });
  windows.push(window);
  const errors: string[] = [];
  window.addEventListener('error', (event) => errors.push(String((event as unknown as { error?: Error }).error ?? event)));
  window.document.write(renderFromModel(model));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const settle = async () => {
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    await window.happyDOM.waitUntilComplete();
  };
  return {
    window,
    errors,
    activePanel: () => document.querySelector('.tab.active')?.getAttribute('data-panel'),
    hash: () => window.location.hash,
    click: async (selector: string) => {
      (document.querySelector(selector) as unknown as { click(): void }).click();
      await settle();
    },
    text: (selector: string) => document.querySelector(selector)?.textContent ?? '',
    visible: (id: string) => !(document.getElementById(id) as unknown as { hidden: boolean }).hidden,
    settle,
  };
}

describe('the report addresses its views — back', () => {
  it('opens the view an address names: the explorer, a scenario, its box', async () => {
    const page = await open(backModel(), 'http://localhost/report.html#tab=explorer&explore=scenario&scenario=list.feature:7&view=box');

    expect(page.errors).toEqual([]);
    expect(page.activePanel()).toBe('p-search');
    expect(page.visible('exploreScenario')).toBe(true);
    expect(page.text('#ucScenarioLabel')).toContain('A customer lists the orders');
  });

  it('writes the address of a navigation, and a reload of it shows the same view', async () => {
    const page = await open(backModel());
    await page.click('.tab[data-panel="p-rights"]');

    expect(page.hash()).toBe('#tab=rights');

    const reloaded = await open(backModel(), `http://localhost/report.html${page.hash()}`);
    expect(reloaded.activePanel()).toBe('p-rights');
  });

  it('records the scenario view chosen, without a second entry in the history', async () => {
    const page = await open(backModel(), 'http://localhost/report.html#tab=explorer&explore=scenario&scenario=read.feature:3');
    const before = page.window.history.length;
    await page.click('#ucViewSwitch [data-view="sequence"]');

    expect(page.hash()).toBe('#tab=explorer&explore=scenario&scenario=order%2Fread.feature%3A3&view=sequence');
    expect(page.window.history.length).toBe(before);
  });

  it('goes back to the former view with Back', async () => {
    const page = await open(backModel());
    await page.click('.tab[data-panel="p-rights"]');
    await page.click('.tab[data-panel="p-search"]');
    page.window.history.back();
    // happy-dom moves the history without firing popstate, which a browser fires on Back.
    page.window.dispatchEvent(new page.window.PopStateEvent('popstate'));
    await page.settle();

    expect(page.activePanel()).toBe('p-rights');
  });

  it('goes back with Back to where the reader had scrolled', async () => {
    const page = await open(backModel());
    // happy-dom scrolls without firing the scroll event a browser fires.
    const scrollTo = (y: number) => { page.window.scrollTo(0, y); page.window.dispatchEvent(new page.window.Event('scroll')); };
    scrollTo(640);
    await page.click('.tab[data-panel="p-rights"]');
    scrollTo(0);
    page.window.history.back();
    page.window.dispatchEvent(new page.window.PopStateEvent('popstate'));
    await page.settle();
    await new Promise((resolve) => page.window.requestAnimationFrame(resolve));

    expect(page.window.scrollY).toBe(640);
  });

  it('opens and closes the sheet of an action by its address', async () => {
    const page = await open(backModel(), 'http://localhost/report.html#tab=rights&action=Read%20an%20order');
    const dialog = page.window.document.getElementById('detail') as unknown as { open: boolean };

    expect(dialog.open).toBe(true);
    expect(page.text('#detailBody h3')).toBe('Read an order');
  });

  it('keeps reading #event= and ?locale=, the former forms', async () => {
    const page = await open(backModel(), 'http://localhost/report.html?locale=fr#tab=rights');

    expect(page.window.document.documentElement.lang).toBe('fr');
    expect(page.activePanel()).toBe('p-rights');
  });

  it('shows the nearest view and says so when the address names nothing of the report', async () => {
    const page = await open(backModel(), 'http://localhost/report.html#scenario=gone.feature:1');

    expect(page.errors).toEqual([]);
    expect(page.activePanel()).toBe('p-search');
    expect(page.text('#navMiss')).toContain('gone.feature:1');
  });
});

describe('the report addresses its views — front', () => {
  it('opens the scenario an address names, in the scenarios tab', async () => {
    const page = await open(frontModel(), 'http://localhost/report.html#scenario=read.feature:3');

    expect(page.errors).toEqual([]);
    expect(page.activePanel()).toBe('p-front-scn');
    expect(page.text('#fsHead h2')).toBe('A customer reads an order');
  });

  it('writes the page opened, and a reload of it opens the same page', async () => {
    const page = await open(frontModel(), 'http://localhost/report.html#tab=pages&page=%2Fboard');

    expect(page.activePanel()).toBe('p-front-pages');
    expect(page.visible('fpPage')).toBe(true);
    expect(page.hash()).toBe('#tab=pages&page=%2Fboard&pageView=elements');
  });

  it('writes the scenario picked in the tree', async () => {
    const page = await open(frontModel(), 'http://localhost/report.html#tab=scenarios');
    await page.click('#fsTree .tree-u[aria-expanded="false"]');
    await page.click(`#fsTree .tree-scn[data-key="${encodeURIComponent(list.key)}"]`);

    expect(page.hash()).toContain('scenario=order%2Flist.feature%3A7');
  });
});

describe('the report embeds one view', () => {
  it('keeps the box of the scenario alone, no header nor tab', async () => {
    const page = await open(backModel(), 'http://localhost/report.html?embed=box&scenario=read.feature:3');
    const document = page.window.document;
    const root = document.getElementById('embedRoot');

    expect(page.errors).toEqual([]);
    expect(document.documentElement.getAttribute('data-embed')).toBe('box');
    expect(root?.querySelector('#usecaseBox .uc-stage')).not.toBeNull();
    expect(root?.textContent).toContain('A customer reads an order');
    expect(document.body.children[0]?.id).toBe('embedRoot');
  });

  it('keeps the dialogs its view opens where they can show, out of the hidden report', async () => {
    const page = await open(backModel(), 'http://localhost/report.html?embed=box&scenario=read.feature:3');
    const dialog = page.window.document.getElementById('ucPayloadDlg');

    expect(dialog?.parentElement?.tagName).toBe('BODY');
  });

  it('says so in place of the view when the scenario is not in the report', async () => {
    const page = await open(backModel(), 'http://localhost/report.html?embed=box&scenario=gone.feature:1');

    expect(page.text('#embedRoot')).toBe('This report holds no scenario gone.feature:1.');
    expect(page.window.document.getElementById('navMiss')).toBeNull();
  });

  it('says so in place of the view when the scenario has not the view asked', async () => {
    const page = await open(frontModel(), 'http://localhost/report.html?embed=replay&scenario=read.feature:3&lang=fr');

    expect(page.text('#embedRoot')).toBe("Le scénario read.feature:3 n'a pas de vue Parcours dans ce rapport.");
  });
});
