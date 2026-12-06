import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../screen-guards/page-reading';

// The home of a front, as the reader uses it: its health, its pages to strengthen, its rights, its ways, its inventory.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const storefront = JSON.parse(fs.readFileSync(path.join(here, '../../../..', 'screen-guards', 'models', 'demo-shop-storefront.model.json'), 'utf8')) as ReportModel;
const withoutRun = (): ReportModel => {
  const model = structuredClone(storefront) as unknown as { execution: unknown; actionCoverage?: unknown };
  model.execution = null;
  delete model.actionCoverage;
  return model as unknown as ReportModel;
};

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

async function front(model: ReportModel = storefront): Promise<OpenPage> {
  opened = await openPage(renderFromModel(model, { locale: 'en' }));
  return opened;
}

const all = (document: Document, selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const activeTab = (document: Document) => document.querySelector<HTMLElement>('.tab.active')?.dataset.panel;

describe('the home of a front', () => {
  it('says the run’s health: each measure its capitalized name, its percent, its fraction and what it counts, and its bar', async () => {
    const { document } = await front();
    const gauges = all(document, '#fhBody .hh-stat');

    expect(gauges.map((gauge) => gauge.querySelector('.hh-frac')?.textContent?.replace(/^\d+\/\d+ /, ''))).toEqual(['scenarios', 'actions', 'cases', 'cases']);
    for (const gauge of gauges) {
      const label = gauge.querySelector('.hh-label')?.textContent ?? '';
      const percent = gauge.querySelector('.hh-pct')?.textContent ?? '';
      expect(label.charAt(0)).toBe(label.charAt(0).toUpperCase());
      expect(percent).toMatch(/^\d+(\.\d)?%$/);
      expect(gauge.querySelector<HTMLElement>('.meter-fill')?.getAttribute('style')).toBe(`width:${percent}`);
    }
  });

  it('says no use case is declared in place of a measure of their cases', async () => {
    const declaresNone = structuredClone(storefront) as unknown as { actions: unknown[]; synthesis: { score: { coveredCases: number; totalCases: number } } };
    declaresNone.synthesis.score = { ...declaresNone.synthesis.score, coveredCases: 0, totalCases: 0 };
    const { document } = await front(declaresNone as unknown as ReportModel);
    const gauge = all(document, '#fhBody .hh-stat')[2]!;

    expect([gauge.querySelector('.hh-label')?.textContent, gauge.querySelector('.hh-none')?.textContent, gauge.querySelector('.hh-pct'), gauge.querySelector('.meter')]).toEqual([
      'Use case cases',
      'No use case declared.',
      null,
      null,
    ]);
  });

  it('opens under the gauges what a measure measures, marks it, and folds it on a second click', async () => {
    const { document, settle } = await front();
    const gauges = () => all(document, '#fhBody .hh-stat');
    const explanation = () => document.querySelector<HTMLElement>('#fhBody .hh-exp')!;

    gauges()[0]!.click();
    await settle();
    expect([explanation().hidden, explanation().textContent?.startsWith('Green scenarios.'), gauges().map((gauge) => gauge.classList.contains('active'))]).toEqual([
      false,
      true,
      [true, false, false, false],
    ]);

    gauges()[0]!.click();
    await settle();
    expect([explanation().hidden, gauges().some((gauge) => gauge.classList.contains('active'))]).toEqual([true, false]);
  });

  it('opens what another measure measures in place of the one open', async () => {
    const { document, settle } = await front();
    const gauges = () => all(document, '#fhBody .hh-stat');

    gauges()[0]!.click();
    await settle();
    gauges()[3]!.click();
    await settle();

    expect([
      document.querySelector('#fhBody .hh-exp')?.textContent?.startsWith('Rights tested.'),
      gauges().map((gauge) => gauge.classList.contains('active')),
    ]).toEqual([true, [false, false, false, true]]);
  });

  it('leads from what a measure measures to the section that details it, when it has one', async () => {
    const { document, settle } = await front();
    const gauges = () => all(document, '#fhBody .hh-stat');
    const scrolledTo: string[] = [];
    const actions = document.getElementById('fhActions')!;
    actions.scrollIntoView = () => scrolledTo.push(actions.id);

    gauges()[0]!.click();
    await settle();
    expect(document.querySelector('#fhBody .hh-exp .hh-exp-go')).toBeNull();

    gauges()[1]!.click();
    await settle();
    const go = document.querySelector<HTMLElement>('#fhBody .hh-exp .hh-exp-go')!;
    expect(go.textContent).toBe('See the pages to strengthen');
    go.click();
    expect(scrolledTo).toEqual(['fhActions']);
  });

  it('unfolds a page to strengthen on its actions, folds the one open before, and folds it again on a second click', async () => {
    const { document, settle } = await front();
    const cards = () => all(document, '#fhActGrid .home-uncov-card');

    cards()[0]!.click();
    await settle();
    expect(cards()[0]!.classList.contains('expanded')).toBe(true);
    expect(cards()[0]!.querySelectorAll('.fh-act-l li').length).toBeGreaterThan(0);
    expect(document.getElementById('fhActGrid')?.classList.contains('has-expanded')).toBe(true);

    cards()[1]!.click();
    await settle();
    expect([cards()[0]!.className, cards()[0]!.querySelector('.home-uncov-head')]).toEqual(['home-uncov-card', null]);
    expect(cards()[1]!.classList.contains('expanded')).toBe(true);

    cards()[1]!.click();
    await settle();
    expect([cards()[1]!.classList.contains('expanded'), document.getElementById('fhActGrid')?.className]).toEqual([false, 'home-uncov-grid fh-pages']);
  });

  it('shows the pages past eight when all are asked for, and folds them back, its button saying which it does', async () => {
    const { document, settle } = await front();
    const more = document.getElementById('fhActMore')!;
    const hidden = () => all(document, '#fhActGrid .home-uncov-card').map((card) => card.classList.contains('home-hidden'));

    expect(hidden().slice(8).every(Boolean)).toBe(true);
    more.click();
    await settle();
    expect([hidden().some(Boolean), more.textContent, more.getAttribute('data-shown')]).toEqual([false, 'See less ↑', 'actions.seeAll.less']);
    more.click();
    await settle();
    expect([hidden().slice(8).every(Boolean), more.getAttribute('data-shown')]).toEqual([true, 'actions.seeAll.more']);
  });

  it('opens a page of the rights on the Pages tab, on its elements', async () => {
    const { document, settle } = await front();
    const page = document.querySelector<HTMLElement>('.fh-rights td.page[data-route]')!;

    page.click();
    await settle();

    expect([activeTab(document), document.getElementById('fpPage')?.hidden]).toEqual(['p-front-pages', false]);
  });

  it('opens a run of a way on the Scenarios tab, through that way', async () => {
    const { document, settle } = await front();
    const run = document.querySelector<HTMLElement>('#fhBody .run-chip')!;
    const way = run.dataset.way;

    run.click();
    await settle();

    expect([activeTab(document), document.querySelector<HTMLElement>('#fsHead .fs-way.on')?.dataset.way ?? '']).toEqual(['p-front-scn', way]);
  });

  it('without a run, says what the code declares and opens a scenario to migrate on the Scenarios tab', async () => {
    const { document, settle } = await front(withoutRun());
    const draft = document.querySelector<HTMLElement>('#fhBody .fh-draft');

    expect([
      document.querySelector('#fhBody .fh-norun') !== null,
      document.querySelectorAll('#fhBody .fh-health .fh-stat').length >= 3,
      document.querySelector('#fhBody .hh-stats'),
    ]).toEqual([true, true, null]);
    if (draft !== null) {
      const name = draft.textContent;
      draft.click();
      await settle();
      expect([activeTab(document), document.querySelector('#fsTree .tree-scn[aria-current="true"]')?.textContent]).toEqual(['p-front-scn', name]);
    }
  });

  it('unfolds narrow a page of six actions or fewer', async () => {
    const { document, settle } = await front();
    const cards = () => all(document, '#fhActGrid .home-uncov-card');

    for (let index = 0; index < cards().length; index++) {
      cards()[index]!.click();
      await settle();
      const card = cards()[index]!;
      expect([index, card.classList.contains('narrow')]).toEqual([index, card.querySelectorAll('.fh-act-l li').length <= 6]);
    }
  });

  it('heads the column of the anonymous visitor alone over both rows, saying who it is', async () => {
    const { document } = await front();
    const anonymous = document.querySelector<HTMLElement>('.fh-rights th.grp.anon')!;

    expect([anonymous.textContent, anonymous.getAttribute('rowspan'), anonymous.title !== '']).toEqual(['Anonymous', '2', true]);
  });

  // A public page no scenario opened: it is left to cover, and its anonymous case left to prove.
  const withAPageNeverOpened = (): ReportModel => {
    const model = structuredClone(storefront) as unknown as { pages: { kind: string; route?: string; description?: string; access?: string; scenarios?: string[] }[] };
    model.pages.push({ kind: 'page', route: '/never', description: 'never visited', access: 'public', scenarios: [] });
    return model as unknown as ReportModel;
  };

  it('opens the sheet of a card on its explanation and its resolution, and marks the card while it is open', async () => {
    const { document, settle } = await front(withAPageNeverOpened());
    const card = () => all(document, '#fhBody .home-cta-card').find((each) => each.querySelector('.home-cta-verb')?.textContent === 'Test the anonymous visitor')!;
    const sheet = document.getElementById('guidanceDlg') as HTMLDialogElement;

    card().click();
    await settle();
    expect([sheet.open, Array.from(sheet.querySelectorAll('.guide-h'), (heading) => heading.textContent), card().classList.contains('active')]).toEqual([true, ['Explanation', 'Resolution'], true]);

    document.getElementById('closeGuidance')!.click();
    await settle();
    expect([sheet.open, card().classList.contains('active')]).toEqual([false, false]);
  });

  it('leads from the sheet of a card to the section it is about', async () => {
    const { document, settle } = await front(withAPageNeverOpened());
    all(document, '#fhBody .home-cta-card').find((each) => each.querySelector('.home-cta-verb')?.textContent === 'Test the anonymous visitor')!.click();
    await settle();

    document.querySelector<HTMLElement>('#guidanceDlg .guide-go')!.click();
    await settle();
    expect([(document.getElementById('guidanceDlg') as HTMLDialogElement).open, document.getElementById('fhRights')?.classList.contains('flash')]).toEqual([false, true]);
  });

  it('opens a page never visited, from the sheet of the check that counts them, on the Pages tab', async () => {
    const model = structuredClone(storefront) as unknown as { pages: { kind: string; route?: string; description?: string; scenarios?: string[] }[] };
    model.pages.push({ kind: 'page', route: '/never', description: 'never visited', scenarios: [] });
    const { document, settle } = await front(model as unknown as ReportModel);
    const check = all(document, '#fhBody .home-cta-card').find((card) => card.querySelector('.home-cta-verb')?.textContent === 'Cover the unvisited pages')!;

    check.click();
    await settle();
    all(document, '#guidanceDlg .guide-item-opens').find((item) => item.textContent?.includes('/never'))!.click();
    await settle();

    expect([activeTab(document), document.querySelector('#fpPage .fp-route')?.textContent]).toEqual(['p-front-pages', '/never']);
  });

  it('opens each scenario to migrate as its own, not the first one listed', async () => {
    // Two scenarios whose first action is a step the library does not read.
    const model = withoutRun() as unknown as { scenarios: { gherkin?: { role?: string; semantic?: boolean }[] }[] };
    for (const scenario of model.scenarios.slice(0, 2)) scenario.gherkin!.find((step) => step.role === 'action')!.semantic = false;
    const { document, settle } = await front(model as unknown as ReportModel);
    const drafts = all(document, '#fhBody .fh-draft');
    expect(drafts.length).toBeGreaterThan(1);
    const name = drafts[1]!.textContent;

    drafts[1]!.click();
    await settle();

    expect(document.querySelector('#fsTree .tree-scn[aria-current="true"]')?.textContent).toBe(name);
  });

  it('tells its screen to the guard, on its body', async () => {
    const { document } = await front();

    expect(Object.keys((document.getElementById('fhBody') as HTMLElement & { shownView?: object }).shownView ?? {})).toEqual([
      'head',
      'gauges',
      'inventory',
      'todo',
      'held',
      'ways',
      'actions',
      'rights',
    ]);
  });

  it('draws nothing for a corpus that declares no page', async () => {
    const back = structuredClone(storefront) as unknown as { pages: unknown[] };
    back.pages = [];
    const { document } = await front(back as unknown as ReportModel);

    expect(document.getElementById('fhBody')?.innerHTML).toBe('');
  });
});
