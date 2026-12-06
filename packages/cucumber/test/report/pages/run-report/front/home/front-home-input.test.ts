import { describe, expect, it } from 'vitest';
import { frontHomeInputOf, frontHomeLabelsOf, frontHomePageViewOf, frontSynthesisOf } from '../../../../../../src/report/pages/run-report/front/home/front-home-input';
import { buildReportModel, type ReportModel } from '../../../../../../src/model/judgements/project/model';
import type { CheckResult } from '../../../../../../src/model/check';
import type { ScenarioModel } from '../../../../../../src/model/scenario-model';
import { scenarioKey } from '../../../../../../src/vocabulary/scenario-identity';

const scenario = {
  key: 'cart.feature:3|Buy',
  feature: 'features/cart.feature',
  scenario: 'Buy',
  label: '[cart]: buy a hat',
  domain: 'cart',
  line: 3,
  actors: ['customer'],
  actions: [],
};
const model = (more: object = {}) =>
  ({
    project: 'shop',
    pages: [{ kind: 'page', route: '/cart', description: 'the cart', scenarios: ['cart.feature:3|Buy'] }],
    scenarios: [scenario],
    execution: { summary: { scenarios: { passed: 7, total: 9 } }, byScenario: { 'cart.feature:3|Buy': { status: 'passed' } } },
    actionCoverage: { pages: [], toStrengthen: [], neverEnabled: [], scopesNotFound: [] },
    synthesis: { score: { coveredCases: 3, totalCases: 5 } },
    ...more,
  }) as unknown as ReportModel;

describe('what the front home reads in the model of the page', () => {
  it('keeps green a scenario only when every way of it passed, as the run counts it', () => {
    const withVariant = (status: string) =>
      frontSynthesisOf(
        model({ execution: { byScenario: { 'cart.feature:3|Buy': { status: 'passed' } }, variants: { 'cart.feature:3|Buy': [{ way: 'by the menu', key: 'k', status }] } } }),
      );

    expect([withVariant('passed').passed, withVariant('skipped').passed, withVariant('failed').passed]).toEqual([1, 0, 0]);
  });

  it('counts the green scenarios of the run as the run summed them', () => {
    expect(frontHomeInputOf(model()).played).toEqual({ passed: 7, total: 9 });
  });

  it('counts them from its own reading of the scenarios when the run summed none', () => {
    const input = frontHomeInputOf(model({ execution: { byScenario: { 'cart.feature:3|Buy': { status: 'passed' } } } }));

    expect([input.played.passed, input.played.total]).toEqual([1, 1]);
  });

  it('has nothing to check, no way to tell, before a run', () => {
    const input = frontHomeInputOf(model({ execution: null }));

    expect([input.checks, input.ways, input.waysScreen]).toEqual([{ todo: [], held: [] }, 0, null]);
  });

  it('passes the project, the scenarios and the action coverage on as the model holds them', () => {
    const coverage = { pages: [], toStrengthen: [], neverEnabled: [], scopesNotFound: [] };
    const input = frontHomeInputOf(model({ actionCoverage: coverage }));

    expect([input.project, input.scenarios, input.coverage]).toEqual(['shop', [scenario], coverage]);
  });

  it('counts the cases of the use cases as the score of the report does', () => {
    expect(frontHomeInputOf(model()).useCaseCases).toEqual({ covered: 3, total: 5 });
  });
});

describe('the labels the front home says its pages and scenarios with', () => {
  const labels = frontHomeLabelsOf(model());

  it('names a page by its description, capitalized, and a scenario by its label without its feature', () => {
    expect([labels.pageName('/cart'), labels.pageName('/elsewhere'), labels.scenarioName(scenario)]).toEqual(['The cart', '/elsewhere', 'Buy a hat']);
  });

  it('puts a measure in its tier, as the home of a run does', () => {
    expect([labels.tierOf(30), labels.tierOf(60), labels.tierOf(90)]).toEqual(['low', 'mid', 'high']);
  });
});

describe('the view the server writes for the front home', () => {
  it('is none for a corpus that declares no page', () => {
    expect(frontHomePageViewOf(model({ pages: [] }))).toBeNull();
  });

  it('leads its check of the pages never visited to the first of them', () => {
    const pages = [
      { kind: 'page', route: '/cart', description: 'the cart', scenarios: ['cart.feature:3|Buy'] },
      { kind: 'page', route: '/never', description: 'never seen', scenarios: [] },
      { kind: 'page', route: '/later', description: 'later', scenarios: [] },
    ];

    expect(frontHomePageViewOf(model({ pages }))?.unvisitedPage).toBe('/never');
  });

  it('knows each scenario to migrate by the key that opens it', () => {
    const drafted = {
      ...scenario,
      gherkin: [
        { role: 'action', semantic: false },
        { role: 'outcome', semantic: false },
      ],
    };

    expect(frontHomePageViewOf(model({ execution: null, scenarios: [drafted] }))?.draftKeys).toEqual(['cart.feature:3|Buy']);
  });
});

describe('a front whose suite holds a scenario with several When', () => {
  const FEATURE = 'test/integration/features/cart/buy.feature';
  const buys = (text: string, line: number) => ({ text, role: 'action', semantic: true, line, operation: 'ActorPerforms' as const, performs: 'BUY_A_HAT' });
  const shopper = (name: string, line: number, gherkin: ScenarioModel['gherkin'], actor: string): ScenarioModel =>
    ({
      feature: FEATURE,
      scenario: name,
      line,
      key: scenarioKey(FEATURE, line, name),
      actors: [actor],
      actions: ['Buy a hat'],
      outcomes: [],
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
      gherkin,
    }) as ScenarioModel;
  const once = shopper('the customer buys a hat', 1, [buys('the customer buys a hat', 2)], 'customer');
  const twice = shopper('buying twice keeps one hat', 10, [buys('the merchant buys a hat', 11), buys('the merchant buys it again', 12)], 'merchant');
  const analysis = { models: [once, twice], actions: [], featureFiles: 1, stepFiles: 0, pages: [{ kind: 'page', route: '/cart', targets: [], regions: [] }] } as unknown as CheckResult;
  const playing = (played: readonly ScenarioModel[]) =>
    buildReportModel(analysis, { runs: played.map((model) => ({ feature: model.feature, scenario: model.scenario, line: model.line, status: 'passed' as const, durationMs: 1 })) });

  it('counts it in the inventory of the suite, its actor with it', () => {
    const inventory = frontHomePageViewOf(buildReportModel(analysis))?.screen.inventory;
    const scenarios = inventory?.facts.find((fact) => fact.label.key === 'front.inventory.scenarios');

    expect([scenarios?.count, (scenarios?.detail as { list?: unknown } | null)?.list]).toEqual([2, ['Customer 1', 'Merchant 1']]);
  });

  it('tells a run that played it alone as a run', () => {
    expect(frontSynthesisOf(playing([twice])).executed).toBe(true);
  });
});
