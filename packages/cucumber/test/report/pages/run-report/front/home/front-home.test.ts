import { describe, expect, it } from 'vitest';
import type { FrontSynthesis, PageSection } from '../../../../../../src/model/judgements/project/front-facet';
import {
  frontActionsOf,
  frontHomeHeadOf,
  frontInventoryOf,
  frontTodoCardsOf,
  rightsMatrixOf,
  type HomeActionCoverage,
} from '../../../../../../src/report/pages/run-report/front/home/front-home-view';
import { frontHealthOf } from '../../../../../../src/report/pages/run-report/front/home/front-health';
import { inEnglish } from '../../back/home/in-english';

describe('the head and the health of a front', () => {
  it('names the project, and counts its pages and elements once a run measured them', () => {
    expect(
      inEnglish([
        frontHomeHeadOf('storefront', { executed: true, pages: 6, elements: { total: 14, shared: 3 } }),
        frontHomeHeadOf('storefront', { executed: true, pages: 1, elements: { total: 1, shared: 0 } }),
        frontHomeHeadOf(undefined, { executed: false, pages: 6, elements: { total: 14, shared: 3 } }),
      ]),
    ).toEqual([
      { title: 'storefront', inventory: ['6 pages', '14 elements declared', '3 of them in the layout'] },
      { title: 'storefront', inventory: ['1 page', '1 element declared'] },
      { inventory: [] },
    ]);
  });

  it('measures the green scenarios, the actions touched when there are any, the cases of the use cases beside them, and the rights tested', () => {
    const coverage = {
      pages: [
        { route: '/cart', touched: 3, total: 8, declared: { touched: 2, total: 2 }, undeclared: { touched: 1, total: 6 }, actions: [] },
        { route: '/checkout', touched: 2, total: 3, declared: { touched: 2, total: 3 }, undeclared: { touched: 0, total: 0 }, actions: [] },
      ],
    };
    expect(
      inEnglish(
        [
          frontHealthOf({ passed: 41, total: 51 }, coverage, { covered: 26, total: 70 }, { done: 5, total: 12 }),
          frontHealthOf({ passed: 0, total: 0 }, { pages: [{ route: '/cart', touched: 0, total: 0, declared: { touched: 0, total: 0 }, undeclared: { touched: 0, total: 0 }, actions: [] }] }, { covered: 0, total: 0 }, { done: 0, total: 0 }),
          frontHealthOf({ passed: 2, total: 3 }, null, { covered: 1, total: 4 }, { done: 2, total: 3 }),
        ].map((gauges) => gauges.map(({ explanation: _explanation, counted: _counted, ...measure }) => measure)),
      ),
    ).toEqual([
      [
        { label: 'green scenarios', done: 41, total: 51, percent: 80.4 },
        { label: 'observed actions touched', done: 5, total: 11, percent: 45.5, section: 'fhActions', breakdown: 'Declared actions: 4 / 5 touched · Undeclared actions: 1 / 6 touched, estimated figure' },
        { label: 'use case cases', done: 26, total: 70, percent: 37.1 },
        { label: 'rights tested', done: 5, total: 12, percent: 41.7, section: 'fhRights' },
      ],
      [
        { label: 'green scenarios', done: 0, total: 0, percent: 0 },
        { label: 'use case cases', done: 0, total: 0, percent: 0, none: 'No use case declared.' },
        { label: 'rights tested', done: 0, total: 0, percent: 0, section: 'fhRights' },
      ],
      [
        { label: 'green scenarios', done: 2, total: 3, percent: 66.7 },
        { label: 'use case cases', done: 1, total: 4, percent: 25 },
        { label: 'rights tested', done: 2, total: 3, percent: 66.7, section: 'fhRights' },
      ],
    ]);
  });
});

describe('what is left to do', () => {
  it('turns each check into a card, then says the guarantees held', () => {
    expect(
      inEnglish(
        frontTodoCardsOf({
          todo: [
            { key: 'access-pages', missing: 1, codes: ['403'] },
            { key: 'access-outcomes', missing: 2, codes: ['401', '404'] },
            { key: 'failing-ways', missing: 1 },
            { key: 'unvisited-pages', missing: 3 },
          ],
          held: ['reserved-rights', 'unproven-ways'],
        }),
      ),
    ).toEqual({
      todo: [
        {
          key: 'access-pages',
          missing: 1,
          title: 'Declare the refusal pages',
          unit: 'refusal page',
          sentence: 'not declared (403): the report does not recognise the refusals leading to it',
          defect: false,
        },
        {
          key: 'access-outcomes',
          missing: 2,
          title: 'Reach the refusal pages',
          unit: 'refusal pages',
          sentence: '(401, 404) never reached',
          defect: false,
        },
        {
          key: 'failing-ways',
          missing: 1,
          title: 'Repair the ways of doing',
          unit: 'way of doing',
          sentence: 'failing: this path does not reach the same result',
          defect: true,
        },
        {
          key: 'unvisited-pages',
          missing: 3,
          title: 'Cover the unvisited pages',
          unit: 'declared pages',
          sentence: 'that no scenario goes through',
          defect: false,
        },
      ],
      held: ['Signed-in cases proven on protected pages', 'Every way of doing played'],
    });
  });
});

describe('the actions of a front', () => {
  const coverage = (strengthen: number): HomeActionCoverage => ({
    pages: [
      { route: '*', touched: 1, total: 4, declared: { touched: 1, total: 1 }, undeclared: { touched: 0, total: 3 }, actions: [{ touched: true }, { touched: false }, { touched: false }, { touched: false }] },
      ...Array.from({ length: strengthen }, (_, index) => ({
        route: `/page-${index}`,
        touched: index,
        total: index === 0 ? 0 : 7,
        declared: { touched: index, total: index === 0 ? 0 : 7 },
        undeclared: { touched: 0, total: 0 },
        actions: Array.from({ length: index === 1 ? 7 : 2 }, (__, at) => ({ touched: at < index })),
      })),
    ],
    toStrengthen: ['*', ...Array.from({ length: strengthen }, (_, index) => `/page-${index}`)],
    unmeasuredScenarios: 2,
    untracedGestures: 0,
  });
  const nameOf = (route: string) => (route === '*' ? 'Layout' : `Page ${route.slice(6)}`);
  const labelOf = (action: { touched: boolean }) => (action.touched ? 'button « Pay »' : 'link « Back »');

  it('lists the pages to strengthen, eight in view, each unfolding on its actions', () => {
    const actions = frontActionsOf(coverage(8), nameOf, labelOf)!;
    expect(
      inEnglish({
        ...actions,
        cards: actions.cards.map((card) => [card.route, card.name, card.untouched, card.touched, card.total, card.percent, card.hidden, card.narrow, card.toPage]),
      }),
    ).toEqual({
      count: 8,
      notes: ['No interaction with the interface was recorded for <b>2</b> of your scenarios. These scenarios therefore feed none of the pages listed here.'],
      cards: [
        ['*', 'Layout', 3, 1, 4, 25, false, true, false],
        ['/page-0', 'Page 0', 0, 0, 0, 0, false, true, true],
        ['/page-1', 'Page 1', 6, 1, 7, 14.3, false, false, true],
        ['/page-2', 'Page 2', 5, 2, 7, 28.6, false, true, true],
        ['/page-3', 'Page 3', 4, 3, 7, 42.9, false, true, true],
        ['/page-4', 'Page 4', 3, 4, 7, 57.1, false, true, true],
        ['/page-5', 'Page 5', 2, 5, 7, 71.4, false, true, true],
        ['/page-6', 'Page 6', 1, 6, 7, 85.7, false, true, true],
        ['/page-7', 'Page 7', 0, 7, 7, 100, true, true, true],
      ],
      seeAll: 'See all →',
    });
    expect([actions.cards[0]!.actions, actions.cards[2]!.actions]).toEqual([
      [
        { label: 'button « Pay »', touched: true },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
      ],
      [
        { label: 'button « Pay »', touched: true },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
        { label: 'link « Back »', touched: false },
      ],
    ]);
  });

  it('says on each card, on hover, the declared actions apart from the others, whose count is an estimate', () => {
    const actions = frontActionsOf(coverage(2), nameOf, labelOf)!;

    expect(inEnglish(actions.cards.map((card) => card.breakdown))).toEqual(['Declared actions: 1 / 1 touched · Undeclared actions: 0 / 3 touched, estimated figure', null, 'Declared actions: 1 / 7 touched']);
  });

  it('lists on the card of the layout its actions seen only disabled, which no count holds', () => {
    const actions = frontActionsOf({ ...coverage(1), seenOnlyDisabled: [{ route: '*', role: 'button', name: 'Switch the shop' }, { route: '/page-0', role: 'button', name: 'Archive' }] }, nameOf, labelOf)!;

    expect(inEnglish(actions.cards.map((card) => card.seenOnlyDisabled))).toEqual([
      {
        label: '1 <strong>undeclared</strong> action, always disabled during the tests (outside the report\'s tracking)',
        hint: 'These actions are declared in no page. The report therefore cannot tell which action it is from one screen or one run to the next. They do not enter the action coverage of the page, and no lead flags that their activation is never tested. A button that is enabled in no test can thus go unnoticed. Declare them in a page so that they are tracked like the others.',
        actions: ['link « Back »'],
      },
      null,
    ]);
  });

  it('says on how many pages actions stand in web components, and the most one screen showed, which no count holds', () => {
    const actions = frontActionsOf({ ...coverage(0), inShadow: [{ route: '/cart', count: 2 }, { route: '/orders', count: 1 }] }, nameOf, labelOf)!;

    expect(inEnglish(actions.notes)).toContain('Web components (shadow DOM) show actions on <b>2</b> pages, up to <b>2</b> on one screen. These actions were not recorded, and the figures of the actions do not count them.');
  });

  it('keeps the card of the actions of the layout when no page is left to strengthen', () => {
    const actions = frontActionsOf({ ...coverage(0), toStrengthen: ['*'] }, nameOf, labelOf)!;
    expect([actions.count, actions.cards.map((card) => card.route)]).toEqual([0, ['*']]);
  });

  it('offers no list beyond eight pages, and nothing without the coverage', () => {
    expect([
      inEnglish(frontActionsOf(coverage(2), nameOf, labelOf)!.seeAll),
      frontActionsOf(coverage(2), nameOf, labelOf)!.notes.length,
      frontActionsOf(null, nameOf, labelOf),
      frontActionsOf(undefined, nameOf, labelOf),
    ]).toEqual([undefined, 1, null, null]);
  });
});

describe('the inventory of a front without a run', () => {
  it('counts the pages, the elements by type, the scenarios by actor, and lists those to migrate', () => {
    expect(
      frontInventoryOf(
        { pages: 4, elements: { total: 9, shared: 2 } },
        [
          { type: 'TOASTER', elements: [{}, {}] },
          { type: 'button', elements: [{}, {}, {}] },
        ],
        [
          {
            actors: ['customer'],
            gherkin: [
              { role: 'context', semantic: false },
              { role: 'action', semantic: true },
            ],
          },
          { actors: ['merchant', 'customer'], gherkin: [{ role: 'action', semantic: false }, { role: 'outcome', semantic: false }, { role: 'outcome' }] },
          { actors: [] },
          { actors: ['customer'], gherkin: [{ role: 'outcome', semantic: true }] },
        ],
        3,
      ),
    ).toEqual({
      pages: 4,
      elements: 9,
      shared: 2,
      types: [
        { type: 'TOASTER', count: 2 },
        { type: 'button', count: 3 },
      ],
      scenarios: 4,
      actors: [
        { actor: 'customer', count: 3 },
        { actor: 'merchant', count: 1 },
      ],
      ways: 3,
      drafts: [{ index: 1, rawAssertions: 3 }],
    });
  });
});

describe('the rights matrix of a front', () => {
  const synthesis: Pick<FrontSynthesis, 'matrix' | 'untestedOnReserved'> = {
    matrix: {
      contexts: [
        { actor: 'Anonymous', roles: [], anonymous: true },
        { actor: 'customer', roles: [] },
        { actor: 'merchant', roles: ['admin'] },
        { actor: 'merchant', roles: ['viewer', 'auditor'] },
        { actor: 'merchant', roles: [], invalid: 'expired' },
        { actor: 'auditor', roles: [] },
      ],
      rows: [
        {
          route: '/catalog',
          role: 'page',
          access: 'public',
          cases: [{ kind: 'nominal', proven: true }],
          signedOut: { kind: 'nominal', proven: true },
          cells: [
            { reached: 2, refused: [] },
            { reached: 4, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
          ],
        },
        {
          route: '/orders',
          role: 'page',
          access: 'authenticated',
          cases: [{ kind: 'nominal', proven: true }, { kind: 'unauthenticated', proven: true }, { kind: 'forbidden', proven: true }],
          signedOut: { kind: 'unauthenticated', proven: true },
          cells: [
            { reached: 0, refused: ['UNAUTHENTICATED'] },
            { reached: 3, refused: [] },
            { reached: 1, refused: ['FORBIDDEN', 'NOT_FOUND'] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
          ],
        },
        {
          route: '/denied',
          role: 'FORBIDDEN',
          cases: [],
          cells: [
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 1, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
          ],
        },
        {
          route: '/drafts',
          role: 'page',
          cases: [],
          cells: [
            { reached: 0, refused: [] },
            { reached: 1, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
            { reached: 0, refused: [] },
          ],
        },
      ],
      tested: [2, 3, 3, 0, 0, 0],
      holes: 0,
    },
    untestedOnReserved: [],
  };
  const sections: PageSection[] = [
    { kind: 'public', routes: ['/catalog'] },
    { kind: 'protected', routes: ['/orders'] },
    { kind: 'outcome', routes: ['/denied'] },
    { kind: 'unestablished', routes: ['/drafts'] },
  ];
  const nameOf = (route: string) => `Page ${route.slice(1)}`;

  it('groups the columns by actor, and splits a group by its roles', () => {
    expect(rightsMatrixOf(synthesis, sections, nameOf).groups).toEqual([
      { actor: 'Anonymous', anonymous: true, split: false, columns: [{ roles: '' }] },
      { actor: 'customer', anonymous: false, split: false, columns: [{ roles: '' }] },
      { actor: 'merchant', anonymous: false, split: true, columns: [{ roles: 'admin' }, { roles: 'viewer, auditor' }, { roles: '', invalid: 'expired' }] },
      { actor: 'auditor', anonymous: false, split: false, columns: [{ roles: '' }] },
    ]);
  });

  // The 403 a reserved page expects names no role: an empty signed-in cell is a blank, not a gap. A page that declares
  // nothing expects nothing of anyone.
  it('fills each cell with what was reached and refused, and marks the gaps to test', () => {
    const view = rightsMatrixOf(synthesis, sections, nameOf);
    expect([
      view.sections.map((section) => [section.kind, section.rows.map((row) => [row.route, row.name, row.badge])]),
      view.sections[1]!.rows[0]!.cells,
      view.sections[2]!.rows[0]!.cells,
      view.footer,
    ]).toEqual([
      [
        ['public', [['/catalog', 'Page catalog', undefined]]],
        ['protected', [['/orders', 'Page orders', undefined]]],
        ['unestablished', [['/drafts', 'Page drafts', undefined]]],
      ],
      [
        { reached: 0, refusals: ['🔑 401'], kind: 'refused' },
        { reached: 3, refusals: [], kind: 'yes' },
        { reached: 1, refusals: ['🔒 403', 'NOT_FOUND'], kind: 'refused' },
        { reached: 0, refusals: [], kind: 'no' },
        { reached: 0, refusals: [], kind: 'no' },
        { reached: 0, refusals: [], kind: 'no' },
      ],
      [
        { reached: 0, refusals: [], kind: 'no' },
        { reached: 1, refusals: [], kind: 'yes' },
        { reached: 0, refusals: [], kind: 'no' },
        { reached: 0, refusals: [], kind: 'no' },
        { reached: 0, refusals: [], kind: 'no' },
        { reached: 0, refusals: [], kind: 'no' },
      ],
      ['2/4', '3/4', '3/4', '0/4', '0/4', '0/4'],
    ]);
  });

  it('leaves out the empty sections', () => {
    expect(rightsMatrixOf(synthesis, [{ kind: 'public', routes: [] }, ...sections.slice(1)], nameOf).sections.map((section) => section.kind)).toEqual([
      'protected',
      'unestablished',
    ]);
  });

  it('marks to test the signed-out case the access of a page expects and nothing proves, even past an arrival', () => {
    const owed = (access: 'public' | 'authenticated', anonymous: { reached: number; refused: string[] }) => ({
      matrix: {
        contexts: [{ actor: '', roles: [], anonymous: true as const }],
        rows: [{
          route: '/albums',
          role: 'page',
          access,
          cases: [{ kind: access === 'public' ? ('nominal' as const) : ('unauthenticated' as const), proven: false }],
          signedOut: { kind: access === 'public' ? ('nominal' as const) : ('unauthenticated' as const), proven: false },
          cells: [anonymous],
        }],
        tested: [0],
        holes: 0,
      },
      untestedOnReserved: [],
    });
    const cellOn = (access: 'public' | 'authenticated', anonymous: { reached: number; refused: string[] }) =>
      rightsMatrixOf(owed(access, anonymous), [{ kind: access === 'public' ? 'public' : 'protected', routes: ['/albums'] }], nameOf).sections[0]!.rows[0]!.cells[0];

    expect(cellOn('authenticated', { reached: 1, refused: [] })).toEqual({ reached: 1, refusals: [], kind: 'gap', gap: 'reserved' });
    expect(cellOn('public', { reached: 0, refused: [] })).toEqual({ reached: 0, refusals: [], kind: 'gap', gap: 'anonymous' });
  });

  it('marks the refusals that contradict a page declared public, where the judgement found them', () => {
    const contradicted = {
      matrix: {
        contexts: [{ actor: '', roles: [], anonymous: true as const }, { actor: 'member', roles: [] }],
        rows: [{
          route: '/albums',
          role: 'page',
          access: 'public' as const,
          cases: [{ kind: 'nominal' as const, proven: false }],
          signedOut: { kind: 'nominal' as const, proven: false },
          contradiction: { refusals: ['UNAUTHENTICATED'], contexts: [0] },
          cells: [{ reached: 0, refused: ['UNAUTHENTICATED'] }, { reached: 2, refused: [] }],
        }],
        tested: [1, 1],
        holes: 0,
      },
      untestedOnReserved: [],
    };

    expect(rightsMatrixOf(contradicted, [{ kind: 'public', routes: ['/albums'] }], nameOf).sections[0]!.rows[0]!.cells).toEqual([
      { reached: 0, refusals: ['🔑 401'], kind: 'contradiction' },
      { reached: 2, refusals: [], kind: 'yes' },
    ]);
  });
});
