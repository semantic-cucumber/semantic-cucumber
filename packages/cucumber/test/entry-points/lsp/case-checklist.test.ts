import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator, type Translator } from '../../../src/i18n';
import { caseChecklistLens } from '../../../src/entry-points/lsp/language-features/case-checklist';
import type { EditorProject } from '../../../src/entry-points/lsp/workspace/editor-project';
import type { RunAction, RunCase, RunModels, RunScenario } from '../../../src/entry-points/lsp/runs/run-models';

const translate = createTranslator(CATALOGS.en, 'en');
const ROOT = '/project/test/integration';
const RUN_AT = new Date(2026, 10, 14, 12, 26).getTime();

const expected = (kind: string, covered: boolean, scenarios: number, through?: { trigger: string; route: string }): RunCase =>
  ({ kind, expected: true, covered, applies: true, scenarios, ...(through === undefined ? {} : { trigger: through.trigger, triggerRoutes: [through.route] }) }) as RunCase;
const shown = (kind: string, scenarios: number, through: { trigger: string; route: string }): RunCase =>
  ({ ...expected(kind, true, scenarios, through), expected: false }) as RunCase;

const CURRENT = { trigger: 'current', route: 'POST /orders' };
const LEGACY = { trigger: 'legacy', route: 'POST /api/orders' };

const PLACE_ORDER: RunAction = {
  name: 'Place an order',
  constant: 'placeOrder',
  cases: [
    expected('nominal', true, 2, CURRENT),
    expected('unauthenticated', true, 1, CURRENT),
    shown('serverError', 1, CURRENT),
    expected('nominal', true, 1, LEGACY),
    expected('unauthenticated', false, 0, LEGACY),
  ],
};

const scenario = (line: number, name: string, cases: string[], triggers: string[]): RunScenario =>
  ({
    key: `features/ordering/place-order.feature:${line}|${name}`,
    scenario: name,
    feature: 'features/ordering/place-order.feature',
    line,
    actions: ['Place an order'],
    cases,
    triggerChoices: triggers.map((trigger) => ({ action: 'Place an order', trigger })),
  }) as RunScenario;

const SCENARIOS = [
  scenario(14, 'The order is confirmed', ['nominal'], ['current', 'legacy']),
  scenario(25, 'A gift wrapped order is recorded', ['nominal'], ['current']),
  scenario(77, 'A customer not signed in cannot order', ['unauthenticated'], ['current']),
  scenario(46, 'Inventory is unavailable', ['serverError'], ['current']),
];

const USE_CASES = [
  "import { UseCases } from '@semantic-cucumber/cucumber';",
  '',
  'export const placeOrder = UseCases.create({',
  "  description: 'Place an order',",
  '  http: {',
  '    current: {',
  "      route: { method: 'POST', path: '/orders' },",
  "      access: 'authenticated',",
  '      exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }),',
  '    },',
  '    legacy: {',
  "      route: { method: 'POST', path: '/api/orders' },",
  "      access: 'authenticated',",
  '      exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }),',
  '    },',
  '  },',
  '});',
].join('\n');
const DECLARED_AT = 2;

function lensesOverIn(action: RunAction, scenarios: readonly RunScenario[], language: Translator, source = USE_CASES) {
  const project = { root: ROOT, action: () => ({ description: action.name }), textOf: () => source } as unknown as EditorProject;
  const runs = { checklistOf: () => ({ action, scenarios, modified: RUN_AT }) } as unknown as RunModels;
  return caseChecklistLens(project, { name: action.constant!, file: `${ROOT}/semantics/use-cases.ts`, line: DECLARED_AT }, runs, language);
}

const lensesOver = (action: RunAction, scenarios: readonly RunScenario[], source = USE_CASES) => lensesOverIn(action, scenarios, translate, source);

type Picked = { title: string; items: { label: string; description: string; then?: { arguments: [{ locations: { range: { start: { line: number } } }[] }] } }[] };
const pickOf = (lens: ReturnType<typeof lensesOver>[number]) => (lens.command!.arguments as unknown as [Picked])[0];
const linesOpenedBy = (item: Picked['items'][number]) => item.then?.arguments[0].locations.map((location) => location.range.start.line + 1);

describe('a case the score does not count', () => {
  const unowed = (over: Partial<RunCase>): RunCase => ({ ...expected('forbidden', false, 1, CURRENT), applies: false, ...over }) as RunCase;
  const titleWith = (entry: RunCase, language = translate) =>
    lensesOverIn({ ...PLACE_ORDER, cases: [expected('nominal', true, 2, CURRENT), entry] }, SCENARIOS, language).map((lens) => lens.command?.title);

  it('is named apart with what the run saw of it, neither ticked nor crossed, when a scenario proves it', () => {
    expect(titleWith(unowed({ covered: true }))).toEqual(['cases 1/1: ✓ nominal  (forbidden observed) · run of 2026-11-14 12:26']);
  });

  it('is said not played when a scenario writes it and the run did not play it', () => {
    expect(titleWith(unowed({ written: true, proof: 'notPlayed' }))).toEqual(['cases 1/1: ✓ nominal  (forbidden not played) · run of 2026-11-14 12:26']);
  });

  it('is said not played when its scenario ran through other ways of doing', () => {
    expect(titleWith(unowed({ written: true, proof: 'notPlayed', notPlayedThrough: ['the legacy route'] }))).toEqual(['cases 1/1: ✓ nominal  (forbidden not played) · run of 2026-11-14 12:26']);
  });

  it('is said failed when its scenario failed', () => {
    expect(titleWith(unowed({ written: true, proof: 'failed' }))).toEqual(['cases 1/1: ✓ nominal  (forbidden failed) · run of 2026-11-14 12:26']);
  });

  it('is shown once a scenario writes it when it is out of the cases every endpoint should cover, as the report shows it', () => {
    expect(titleWith({ ...expected('conflict', false, 1, CURRENT), expected: false, written: true, proof: 'failed' } as RunCase)).toEqual([
      'cases 1/1: ✓ nominal  (conflict failed) · run of 2026-11-14 12:26',
    ]);
  });

  it('is told in French with the case it names', () => {
    expect(titleWith(unowed({ covered: true }), createTranslator(CATALOGS.fr, 'fr'))).toEqual(['cas 1/1 : ✓ nominal  (cas interdit observé) · run du 2026-11-14 12:26']);
  });

  it('opens the scenarios that write it, though the run did not play them', () => {
    const refusing = [...SCENARIOS, scenario(58, 'A customer cannot order for another one', ['forbidden'], ['current'])];
    const [current] = lensesOver({ ...PLACE_ORDER, cases: [expected('nominal', true, 2, CURRENT), unowed({ written: true, proof: 'notPlayed' })] }, refusing).map(pickOf);

    expect(current!.items.map((item) => [item.label, item.description, linesOpenedBy(item)])).toEqual([
      ['✓ nominal', '2 scenarios', [14, 25]],
      ['(forbidden not played)', 'Written in 1 scenario, not played by this run', [58]],
    ]);
  });

  it('keeps its mark in the list a click opens', () => {
    const [current] = lensesOver({ ...PLACE_ORDER, cases: [expected('nominal', true, 2, CURRENT), unowed({ covered: true })] }, SCENARIOS).map(pickOf);

    expect(current!.items.map((item) => item.label)).toEqual(['✓ nominal', '(forbidden observed)']);
  });
});

describe('the cases of a use case several routes serve', () => {
  const lenses = lensesOver(PLACE_ORDER, SCENARIOS);

  it('are counted in a lens above the entry of each route, each with its own cases', () => {
    expect(lenses.map((lens) => [lens.range.start.line, lens.command?.title])).toEqual([
      [5, 'cases 2/2: ✓ nominal  ✓ unauthenticated  (server error observed) · run of 2026-11-14 12:26'],
      [10, 'cases 1/2: ✓ nominal  ✗ unauthenticated · run of 2026-11-14 12:26'],
    ]);
  });

  it('stay above the use case, each named by its route, when the entry of a route cannot be found in its source', () => {
    const elsewhere = lensesOver(PLACE_ORDER, SCENARIOS, "export const placeOrder = UseCases.create(placeOrderDefinition);");

    expect(elsewhere.map((lens) => [lens.range.start.line, lens.command?.title])).toEqual([
      [DECLARED_AT, 'POST /orders · cases 2/2: ✓ nominal  ✓ unauthenticated  (server error observed) · run of 2026-11-14 12:26'],
      [DECLARED_AT, 'POST /api/orders · cases 1/2: ✓ nominal  ✗ unauthenticated · run of 2026-11-14 12:26'],
    ]);
  });

  it('lists under each route only its cases, a covered one opening only the scenarios played through that route', () => {
    const [current, legacy] = lenses.map(pickOf);

    expect(current!.title).toBe('Cases of “Place an order” through POST /orders');
    expect(current!.items.map((item) => [item.label, item.description, linesOpenedBy(item)])).toEqual([
      ['✓ nominal', '2 scenarios', [14, 25]],
      ['✓ unauthenticated', '1 scenario', [77]],
      ['(server error observed)', '1 scenario', [46]],
    ]);
    expect(legacy!.title).toBe('Cases of “Place an order” through POST /api/orders');
    expect(legacy!.items.map((item) => [item.label, item.description, linesOpenedBy(item)])).toEqual([
      ['✓ nominal', '1 scenario', [14]],
      ['✗ unauthenticated', 'not tested', undefined],
    ]);
  });
});

describe('a case a scenario writes and the run does not prove', () => {
  const unproven = (over: Partial<RunCase>): RunCase => ({ ...expected('unauthenticated', false, 2, LEGACY), written: true, ...over }) as RunCase;
  const descriptionOf = (entry: RunCase) => pickOf(lensesOver({ ...PLACE_ORDER, cases: [expected('nominal', true, 1, LEGACY), entry] }, SCENARIOS)[0]!).items[1]!.description;

  it('is said written in its scenarios and not played through the way of doing the run left out', () => {
    expect(descriptionOf(unproven({ proof: 'notPlayed', notPlayedThrough: ['the legacy route'] }))).toBe('Written in 2 scenarios, not played through the legacy route');
  });

  it('is said written in its scenarios and failed when its scenario failed', () => {
    expect(descriptionOf(unproven({ proof: 'failed', scenarios: 1 }))).toBe('Written in 1 scenario, failed');
  });

  it('is said written in its scenarios and not played when the run did not play them', () => {
    expect(descriptionOf(unproven({ proof: 'notPlayed' }))).toBe('Written in 2 scenarios, not played by this run');
  });

  it('opens the scenarios that write it through its route, and only those', () => {
    const written = [
      scenario(77, 'A customer who is not signed in cannot order', ['unauthenticated'], ['current', 'legacy']),
      scenario(91, 'A visitor cannot place an order', ['unauthenticated'], ['current', 'legacy']),
      scenario(95, 'A visitor cannot place an order the current way', ['unauthenticated'], ['current']),
    ];
    const notPlayedThroughLegacy = unproven({ proof: 'notPlayed', notPlayedThrough: ['the legacy route'] });

    const [legacy] = lensesOver({ ...PLACE_ORDER, cases: [expected('nominal', true, 1, LEGACY), notPlayedThroughLegacy] }, written).map(pickOf);

    expect(linesOpenedBy(legacy!.items[1]!)).toEqual([77, 91]);
  });

  it('is said not tested when no scenario writes it', () => {
    expect(descriptionOf(expected('unauthenticated', false, 0, LEGACY))).toBe('not tested');
  });
});

describe('a scenario that plays another use case through a route of the same name', () => {
  it('opens under none of the routes of this one', () => {
    const cancelThenOrder = {
      ...scenario(60, 'A cancelled order is placed again', ['nominal'], []),
      triggerChoices: [{ action: 'Cancel an order', trigger: 'legacy' }, { action: 'Place an order', trigger: 'current' }],
    } as RunScenario;

    const [, legacy] = lensesOver(PLACE_ORDER, [cancelThenOrder]).map(pickOf);

    expect(linesOpenedBy(legacy!.items[0]!)).toEqual([]);
  });
});

describe('the cases of a use case one route serves', () => {
  it('stay in one lens, its title naming no route', () => {
    const trackParcel: RunAction = { name: 'Track a parcel', constant: 'trackParcel', cases: [expected('nominal', true, 1), expected('forbidden', false, 0)] };
    const tracked = { ...scenario(9, 'A customer tracks the parcel', ['nominal'], []), actions: ['Track a parcel'] } as RunScenario;
    delete (tracked as { triggerChoices?: unknown }).triggerChoices;

    const lenses = lensesOver(trackParcel, [tracked]);

    expect(lenses.map((lens) => lens.command?.title)).toEqual(['cases 1/2: ✓ nominal  ✗ forbidden · run of 2026-11-14 12:26']);
    expect(pickOf(lenses[0]!).title).toBe('Cases of “Track a parcel”');
    expect(linesOpenedBy(pickOf(lenses[0]!).items[0]!)).toEqual([9]);
  });
});
