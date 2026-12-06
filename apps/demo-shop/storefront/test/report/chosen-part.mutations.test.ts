import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readReportModelFile } from '../../../../../packages/cucumber/src/model/facts/run/frozen-model';
import type { ReportModel } from '../../../../../packages/cucumber/src/model/judgements/project/model';
import { upgradedModelOf } from '../../../../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { apisInputOf, operationMocksOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/apis/api-view';
import { frontHomePageViewOf } from '../../../../../packages/cucumber/src/report/pages/run-report/front/home/front-home-input';
import { frontElementsOf } from '../../../../../packages/cucumber/src/report/pages/run-report/front/elements/front-elements-input';
import { frontPagesGridOf, openedPageOf, pagesReadingOf } from '../../../../../packages/cucumber/src/report/pages/run-report/front/pages/front-pages-input';
import { CATALOGS, createTranslator } from '../../../../../packages/cucumber/src/i18n';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

const englishTranslate = createTranslator(CATALOGS.en, 'en') as never;

// Read in the code: eight When steps of the storefront declare several ways of doing (`.via`). The features of the
// cart go through three of them: opening the cart (six scenarios), setting a line aside and putting it back. The five
// others (opening the account, the catalog or the orders, signing in, taking a product off sale) hold eleven ways,
// which no scenario of the cart plays.
const suite = reportMutations('apps/demo-shop/storefront');
let reports: string;
let model: ReportModel;
let cards: readonly { readonly step: string; readonly ways: readonly { readonly name: string; readonly count: { readonly key: string; readonly params?: Record<string, unknown> }; readonly countFails: boolean }[] }[];

beforeAll(() => {
  reports = suite.playNarrowedTo('features/cart').reports;
  const modelFile = fs.readdirSync(reports).find((name) => name.endsWith('.model.json'));
  model = readReportModelFile(path.join(reports, modelFile!)) as ReportModel;
  cards = (frontHomePageViewOf(upgradedModelOf(model))?.screen.ways?.cards ?? []) as unknown as typeof cards;
}, 20 * 60_000);
afterAll(async () => {
  await suite.cleanUp();
});

const rows = () => cards.flatMap((card) => card.ways);

describe('the ways of doing in the report of a front narrowed to the features of its cart', () => {
  it('reproaches no way of a step the run left out: it says this run did not play them', () => {
    const leftOut = rows().filter((way) => way.count.key === 'ways.notPlayedByThisRun');

    expect(leftOut).toHaveLength(11);
    expect(leftOut.filter((way) => way.countFails)).toEqual([]);
  });

  it('says of no way that it was never played: the run replayed each way of the steps it went through', () => {
    expect(rows().filter((way) => way.count.key === 'ways.neverPlayed')).toEqual([]);
  });

  it('counts, for the default way of opening the cart, the six scenarios of the run that open it', () => {
    const opening = cards.find((card) => card.step.includes('opens their cart'));

    expect(opening?.ways.find((way) => way.name === 'the address')?.count).toEqual({ key: 'ways.scenarios', params: { count: 6 } });
  });

  it('says of each mock of a scenario outside the cart that this run did not play it, never that nothing checks its call', () => {
    const input = apisInputOf(upgradedModelOf(model));
    const outsideTheCart = input.apis
      .flatMap((api) => api.endpoints)
      .flatMap((endpoint) => operationMocksOf(endpoint.key, input.scenarios, () => [], input.standingOf))
      .filter((mock) => !mock.scenario.key.startsWith('cart/'));

    expect(outsideTheCart.length).toBeGreaterThan(0);
    expect([...new Set(outsideTheCart.map((mock) => mock.evidence))]).toEqual(['leftOut']);
  });

  it('shows on the home of the front the scenarios played and the cases of the use cases played, and nothing measured across the suite', () => {
    const screen = frontHomePageViewOf(upgradedModelOf(model))!.screen;

    expect((screen.gauges ?? []).map((gauge) => (gauge as { label?: { key?: string } }).label?.key)).toEqual(['front.health.scenariosGreen', 'front.health.useCaseCases']);
    expect(screen.rights).toBeNull();
  });

  it('says of no mock of a scenario of the cart that this run left it out', () => {
    const input = apisInputOf(upgradedModelOf(model));
    const inTheCart = input.apis
      .flatMap((api) => api.endpoints)
      .flatMap((endpoint) => operationMocksOf(endpoint.key, input.scenarios, () => [], input.standingOf))
      .filter((mock) => mock.scenario.key.startsWith('cart/'));

    expect(inTheCart.length).toBeGreaterThan(0);
    expect(inTheCart.filter((mock) => mock.evidence === 'leftOut')).toEqual([]);
  });

  it('shows on the cards of its Pages the scenarios played, and neither the actions touched nor the refusals, measured across the suite', () => {
    const cards = frontPagesGridOf(pagesReadingOf(upgradedModelOf(model))).sections.flatMap((section) => section.cards);

    expect(cards.length).toBeGreaterThan(0);
    expect(cards.filter((card) => card.scenarios === null)).toEqual([]);
    expect(cards.filter((card) => card.actions.length > 0 || card.refusals !== null)).toEqual([]);
  });

  it('opens a page it crossed with its scenarios and its elements, without the elements tests leave aside nor the actions left untouched', () => {
    const reading = pagesReadingOf(upgradedModelOf(model));
    const crossed = reading.pages.find((page) => openedPageOf(reading, page.route, 'elements', true, englishTranslate, false)!.crossing.length > 0)!;
    const opened = openedPageOf(reading, crossed.route, 'elements', true, englishTranslate, false)!;

    expect(opened.screen.tabs.map((tab) => tab.view)).toEqual(['all', 'scenarios']);
    expect(opened.crossingLeads).toBeNull();
    expect(opened.cards.filter((card) => !card.declared)).toEqual([]);
    expect(opened.cards.filter((card) => card.scenarios.length > 0 && card.shot !== undefined).length).toBeGreaterThan(0);
  });

  it('says on its Elements, of a declared element the run did not use, that this run did not use it, never that no test does', () => {
    const said = JSON.stringify((['read', 'touch'] as const).map((family) => frontElementsOf(upgradedModelOf(model), { family, text: '', expanded: new Set() }, englishTranslate, false).screen));

    expect(said).toMatch(/front\.element\.not(Read|Acted)ByThisRun/);
    expect(said).not.toMatch(/front\.element\.never(Read|Acted|Shown)/);
  });

  it('lists on its Elements no action seen but undeclared, and says they are listed after a complete run', () => {
    const screen = frontElementsOf(upgradedModelOf(model), { family: 'undeclared', text: '', expanded: new Set() }, englishTranslate, false).screen;

    expect(screen.families.find((family) => family.name === 'undeclared')?.count).toBe(0);
    expect(JSON.stringify(screen.body)).toContain('front.catalog.empty.undeclaredOfAPart');
  });

  it('says above its pages what is left to a complete run on a front', () => {
    const page = fs.readFileSync(path.join(reports, 'semantic-report.html'), 'utf8');

    expect(page).toContain('"key":"report.partialRun.noteOfAPartOfAFront"');
  });
});
