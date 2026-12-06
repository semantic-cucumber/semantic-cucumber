import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The Scenarios of a front, as the reader uses them: its filters, its search, its tree, the scenario chosen.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

const runKeyOf = (scenario: { key?: string; feature: string; scenario: string }) =>
  scenario.key || `${scenario.feature.split('/').pop() || scenario.feature}|${scenario.scenario}`;
const variants = ((storefront.execution as unknown as { variants?: Record<string, { way: string }[]> }).variants ?? {}) as Record<string, { way: string }[]>;
const withWays = storefront.scenarios.find((scenario) => (variants[runKeyOf(scenario)] ?? []).length > 0)!;
const addressOf = (scenario: { key?: string; feature: string; scenario: string }) => encodeURIComponent(runKeyOf(scenario).split('|')[0]!);

async function reportAt(address: string): Promise<OpenPage> {
  opened = await openPage(renderFromModel(storefront, { locale: 'en' }), `http://localhost/${address}`);
  return opened;
}

async function scenarios(): Promise<OpenPage> {
  opened = await openPage(renderFromModel(storefront, { locale: 'en' }));
  const tab = opened.document.querySelector<HTMLElement>('.tab[data-panel="p-front-scn"]')!;
  tab.click();
  await opened.settle();
  return opened;
}

const all = (document: Document, selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const leaves = (document: Document) => all(document, '#fsTree .tree-scn');
const keysShown = (document: Document) => [...new Set(leaves(document).map((leaf) => decodeURIComponent(leaf.dataset['key']!)))];
const chosen = (document: Document) => document.querySelector('#fsTree .tree-scn[aria-current="true"]')?.textContent ?? null;
const unfoldAll = async (page: OpenPage) => {
  for (let closed = page.document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]'); closed !== null; closed = page.document.querySelector<HTMLElement>('#fsTree .tree-node[aria-expanded="false"]')) {
    closed.click();
    await page.settle();
  }
};
const choose = async (page: OpenPage, id: string, value: string) => {
  const select = page.document.getElementById(id) as HTMLSelectElement;
  select.value = value;
  select.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('change'));
  await page.settle();
};
const type = async (page: OpenPage, text: string) => {
  const field = page.document.getElementById('fsTreeFilter') as HTMLInputElement;
  field.value = text;
  field.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('input'));
  await page.settle();
};

describe('the Scenarios of a front', () => {
  it('ranges the scenarios by domain then use case, unfolded down to the first one, chosen and shown beside the tree', async () => {
    const page = await scenarios();
    const first = chosen(page.document);
    const openDomains = all(page.document, '#fsTree .tree-d[aria-expanded="true"]').length;
    await unfoldAll(page);

    expect([openDomains, first, page.document.querySelector('#fsHead h2')?.textContent]).toEqual([1, storefront.scenarios[0]!.scenario, first]);
    expect(keysShown(page.document).length).toBe(storefront.scenarios.length);
  });

  it('keeps only the scenarios the actor chosen plays, every node opened', async () => {
    const page = await scenarios();
    const actor = (page.document.getElementById('fsTreeActor') as HTMLSelectElement).options[1]!.value;
    const played = storefront.scenarios.filter((scenario) => scenario.actors.includes(actor)).length;

    await choose(page, 'fsTreeActor', actor);

    expect([keysShown(page.document).length, all(page.document, '#fsTree .tree-node[aria-expanded="false"]').length]).toEqual([played, 0]);
  });

  it('searches as the reader types, keeps the scenario shown when nothing is found, and clears on Escape', async () => {
    const page = await scenarios();
    const shown = page.document.querySelector('#fsHead h2')?.textContent;

    await type(page, 'zzzz-nothing');
    expect([leaves(page.document).length, page.document.querySelector('#fsHead h2')?.textContent]).toEqual([0, shown]);

    const field = page.document.getElementById('fsTreeFilter') as HTMLInputElement;
    field.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'Escape' }));
    await page.settle();
    await unfoldAll(page);
    expect([field.value, keysShown(page.document).length]).toEqual(['', storefront.scenarios.length]);
  });

  it('shows the scenario clicked beside the tree, and names it in the address', async () => {
    const page = await scenarios();
    await unfoldAll(page);
    const clicked = storefront.scenarios[2]!;
    const leaf = leaves(page.document).find((candidate) => decodeURIComponent(candidate.dataset['key']!) === runKeyOf(clicked))!;

    leaf.click();
    await page.settle();

    expect([chosen(page.document), page.document.querySelector('#fsHead h2')?.textContent]).toEqual([leaf.textContent, leaf.textContent]);
    expect(decodeURIComponent(page.document.location.hash)).toContain(`scenario=${clicked.feature.replace(/^features\//, '')}:${clicked.line}`);
  });

  it('keeps the scenario shown beside the tree while a filter hides it', async () => {
    const page = await scenarios();
    const shown = page.document.querySelector('#fsHead h2')?.textContent;
    const other = Array.from((page.document.getElementById('fsTreeActor') as HTMLSelectElement).options)
      .map((option) => option.value)
      .find((actor) => actor !== '' && !storefront.scenarios[0]!.actors.includes(actor))!;

    await choose(page, 'fsTreeActor', other);

    expect([chosen(page.document), page.document.querySelector('#fsHead h2')?.textContent]).toEqual([null, shown]);
  });

  it('opens a scenario from the home with every filter and the search cleared, the tree unfolded down to it', async () => {
    const page = await scenarios();
    await choose(page, 'fsTreeActor', (page.document.getElementById('fsTreeActor') as HTMLSelectElement).options[1]!.value);
    await type(page, 'zzzz-nothing');
    (page.document.querySelector('.tab[data-panel="p-front-home"]') as HTMLElement).click();
    await page.settle();
    const run = page.document.querySelector<HTMLElement>('#fhBody .run-chip')!;

    run.click();
    await page.settle();

    expect([(page.document.getElementById('fsTreeActor') as HTMLSelectElement).value, (page.document.getElementById('fsTreeFilter') as HTMLInputElement).value]).toEqual([
      '',
      '',
    ]);
    expect([chosen(page.document), all(page.document, '#fsTree .tree-d[aria-expanded="true"]').length]).toEqual([page.document.querySelector('#fsHead h2')?.textContent, 1]);
  });

  it('opens the scenario its address names through the way it names, and plainly through a way it does not have', async () => {
    const way = variants[runKeyOf(withWays)]![0]!.way;
    const through = await reportAt(`#scenario=${addressOf(withWays)}&way=${encodeURIComponent(way)}`);
    const wayShown = Array.from(through.document.querySelectorAll<HTMLElement>('#fsHead .fs-way.on')).map((chip) => chip.dataset['way']);
    await through.close();
    const plainly = await reportAt(`#scenario=${addressOf(withWays)}&way=nowhere`);

    expect(wayShown).toEqual([way]);
    expect(Array.from(plainly.document.querySelectorAll<HTMLElement>('#fsHead .fs-way.on')).map((chip) => chip.dataset['way'])).toEqual(['']);
    expect(chosen(plainly.document)).toBe(withWays.scenario);
  });

  it('shows the scenario its address names in the view it names', async () => {
    const page = await reportAt(`#scenario=${addressOf(withWays)}&view=box`);

    expect(page.document.querySelector<HTMLElement>('#ucViewSwitch [data-view].on')?.dataset['view']).toBe('box');
  });

  it('says so when its address names a scenario the front does not hold', async () => {
    const page = await reportAt('#scenario=nowhere%2Fgone.feature%3A1');

    expect(page.document.getElementById('navMiss')?.textContent).toContain('nowhere/gone.feature:1');
  });

  it('takes the scenario back beside the tree when its tab is shown again, after a page showed it beside its own', async () => {
    const page = await scenarios();
    const name = chosen(page.document);
    (page.document.querySelector('.tab[data-panel="p-front-pages"]') as HTMLElement).click();
    await page.settle();
    page.document.querySelector<HTMLElement>('#fpGrid .fp-card')!.click();
    await page.settle();
    page.document.querySelector<HTMLElement>('#fpPage .fp-tabs button[data-v="scenarios"]')!.click();
    await page.settle();
    const besidePage = page.document.querySelector('#fpScnDetail #fsHead') !== null;

    (page.document.querySelector('.tab[data-panel="p-front-scn"]') as HTMLElement).click();
    await page.settle();

    expect([besidePage, page.document.querySelector('#fsDetail #fsHead h2')?.textContent]).toEqual([true, name]);
  });

  it('names in its address the scenario shown beside the tree as soon as its tab is shown', async () => {
    const page = await scenarios();

    expect(new URLSearchParams(page.document.location.hash.slice(1)).get('scenario')).toBe(runKeyOf(storefront.scenarios[0]!).split('|')[0]);
  });

  // A reader's click writes the address between two listeners of the tab: the Scenarios know their scenario before.
  it('knows the scenario shown beside the tree from the start, before its tab is ever shown', async () => {
    opened = await openPage(renderFromModel(storefront, { locale: 'en' }));
    const { document } = opened;
    document.querySelector('.tab.active')!.classList.remove('active');
    document.querySelector('.tab[data-panel="p-front-scn"]')!.classList.add('active');

    (document.defaultView as unknown as { __reportPage: { navigation: { record: (push: boolean) => void } } }).__reportPage.navigation.record(true);
    await opened.settle();

    expect(new URLSearchParams(document.location.hash.slice(1)).get('scenario')).toBe(runKeyOf(storefront.scenarios[0]!).split('|')[0]);
  });

  it('names in its address the scenario shown beside the tree, with its way, while its tab is shown only', async () => {
    const page = await reportAt(`#scenario=${addressOf(withWays)}`);
    const way = variants[runKeyOf(withWays)]![0]!.way;
    page.document.querySelector<HTMLElement>(`#fsHead .fs-way[data-way="${way}"]`)!.click();
    await page.settle();
    const onScenarios = new URLSearchParams(page.document.location.hash.slice(1));

    (page.document.querySelector('.tab[data-panel="p-front-home"]') as HTMLElement).click();
    await page.settle();

    expect([onScenarios.get('scenario'), onScenarios.get('way')]).toEqual([decodeURIComponent(addressOf(withWays)), way]);
    expect(new URLSearchParams(page.document.location.hash.slice(1)).has('scenario')).toBe(false);
  });

  it('tells its screen to the guard, on its filters and its tree', async () => {
    const { document } = await scenarios();
    const told = (id: string) => Object.keys((document.getElementById(id) as HTMLElement & { shownView?: object }).shownView ?? {});

    expect([told('fsTreeFilters'), told('fsTree')]).toEqual([
      ['filters', 'domains'],
      ['filters', 'domains'],
    ]);
  });
});
