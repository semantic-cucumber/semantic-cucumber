import { describe, expect, it } from 'vitest';
import {
  captureCaptionOf,
  captureLegendOf,
  elementUseOf,
  emptyTabOf,
  employedCardsOf,
  frontPageCardOf,
  frontPageGridSectionsOf,
  frontPagesLedeOf,
  pageTabsOf,
} from '../../../../../../src/report/pages/run-report/front/pages/front-pages-view';
import { inEnglish } from '../../back/home/in-english';

const pages = [
  { route: '/cart', description: 'the cart', role: 'page', scenarios: ['a', 'b'], regions: [{}], targets: [{}, {}] },
  { route: '/login', role: 'UNAUTHENTICATED', scenarios: [] },
  { route: '/orders', description: 'orders', scenarios: ['c'] },
];

describe('the grid of the pages', () => {
  it('counts the pages declared, and those crossed once a run measured them', () => {
    expect(inEnglish([frontPagesLedeOf(pages, true), frontPagesLedeOf(pages, false), frontPagesLedeOf([pages[1]!], true)])).toEqual([
      ['3 pages declared', '2 crossed by at least one scenario'],
      ['3 pages declared'],
      ['1 page declared', '0 crossed by at least one scenario'],
    ]);
  });

  // Declared, run or not: a model before the declaration is the only one with pages that say nothing.
  it('keeps every section, the pages that declare nothing only when there are some', () => {
    const sections = [
      { kind: 'public' as const, routes: ['/cart'] },
      { kind: 'protected' as const, routes: [] },
      { kind: 'outcome' as const, routes: ['/login'] },
      { kind: 'unestablished' as const, routes: ['/orders'] },
    ];
    expect([frontPageGridSectionsOf(sections), frontPageGridSectionsOf([...sections.slice(0, 3), { kind: 'unestablished', routes: [] }])]).toEqual([
      [
        { kind: 'public', routes: ['/cart'] },
        { kind: 'protected', routes: [] },
        { kind: 'outcome', routes: ['/login'] },
        { kind: 'unestablished', routes: ['/orders'] },
      ],
      [
        { kind: 'public', routes: ['/cart'] },
        { kind: 'protected', routes: [] },
        { kind: 'outcome', routes: ['/login'] },
      ],
    ]);
  });
});

describe('a card of a page', () => {
  it('says who crossed the page, what they called, and what the page holds', () => {
    const crossing = [
      {
        actors: ['customer'],
        inputs: [
          { family: 'partner', system: 'carrier:api' },
          { family: 'database', system: 'db:orders' },
        ],
        effects: [{ family: 'partner', system: 'mail:outbox' }],
      },
      { actors: ['merchant', 'customer'], inputs: [{ family: 'partner', system: 'carrier:api' }], effects: [] },
    ];
    expect([
      frontPageCardOf(pages[0]!, crossing, { declared: { touched: 2, total: 2 }, undeclared: { touched: 1, total: 3 } }, ['FORBIDDEN']),
      frontPageCardOf(pages[1]!, [], undefined, []),
      frontPageCardOf(pages[2]!, crossing.slice(1), undefined, ['UNAUTHENTICATED', 'FORBIDDEN']),
    ]).toEqual([
      { title: 'the cart', declaredElements: 3, refusals: ['FORBIDDEN'], actors: ['customer', 'merchant'], scenarios: 2, apis: 2, actions: { declared: { touched: 2, total: 2 }, undeclared: { touched: 1, total: 3 } } },
      { title: '/login', badge: '🔑 401', declaredElements: 0, refusals: [], actors: [], scenarios: 0, apis: 0 },
      { title: 'orders', declaredElements: 0, refusals: ['UNAUTHENTICATED', 'FORBIDDEN'], actors: ['merchant', 'customer'], scenarios: 1, apis: 1 },
    ]);
  });
});

describe('the caption of a capture', () => {
  const scenario = { gherkin: [{ text: 'Given Alice is on the cart' }, { text: 'When she pays' }, { text: 'Then the order is placed' }] };
  it('tells the scenario, the moment, and a failed run', () => {
    const at = { scenario: 'checkout.feature|pays', frame: 4 };
    expect(
      inEnglish([
        captureCaptionOf(at, { step: 1, moment: 'gesture' }, scenario, 'passed'),
        captureCaptionOf(at, { step: 2, moment: 'outcome' }, scenario, 'failed'),
        captureCaptionOf(at, {}, scenario, undefined),
        captureCaptionOf(at, { step: 9, moment: 'gesture' }, scenario, 'passed'),
        captureCaptionOf(at, undefined, scenario, 'passed'),
        captureCaptionOf(at, { step: 1 }, undefined, 'passed'),
        captureCaptionOf(undefined, { step: 1 }, scenario, 'passed'),
      ]),
    ).toEqual([
      { scenario: 'checkout.feature|pays', frame: 4, when: 'before “When she pays”', failed: false },
      { scenario: 'checkout.feature|pays', frame: 4, when: 'after “Then the order is placed”', failed: true },
      { scenario: 'checkout.feature|pays', frame: 4, when: 'on arriving at the page', failed: false },
      { scenario: 'checkout.feature|pays', frame: 4, when: 'on arriving at the page', failed: false },
      null,
      null,
      null,
    ]);
  });
});

describe('the tabs of a page and its elements', () => {
  it('says a target only waited for used as a landmark, and keeps it among the elements the tests use', () => {
    const landmark = { family: 'touch', scenarios: [], landmarkFor: ['s1', 's2'] };
    expect(inEnglish([elementUseOf(landmark as never, { executed: true, ofAPart: false })])).toEqual(['used as a landmark by 2 scenarios']);
    expect(pageTabsOf([landmark] as never, { executed: true, ofAPart: false }, 'elements', false, 0)).toMatchObject({ ignored: [], used: [landmark] });
  });

  it('says of a declared action no screen showed that the tests never saw it, unless the run played a part of the suite', () => {
    const neverShown = { family: 'touch', scenarios: [], neverShown: true as const };

    expect(inEnglish([elementUseOf(neverShown, { executed: true, ofAPart: false }), elementUseOf(neverShown, { executed: true, ofAPart: true }), elementUseOf({ ...neverShown, scenarios: ['s1'] }, { executed: true, ofAPart: false })])).toEqual([
      'never seen on screen during the tests',
      'not acted on by this run',
      'used by 1 scenario',
    ]);
  });

  const cards = [
    { name: 'Pay', family: 'touch', scenarios: ['k1', 'k2'] },
    { name: 'Total', family: 'read', scenarios: [] },
    { name: 'Back', family: 'touch', scenarios: [] },
    { name: 'Toast', family: 'read', scenarios: ['k2'] },
  ];

  it('splits the elements into ignored and used, and opens the tab asked for', () => {
    const tabs = (all: typeof cards, executed: boolean, view: string, scenariosTab: boolean) => {
      const found = pageTabsOf(all, { executed, ofAPart: false }, view, scenariosTab, 3);
      return [found.first, found.tabs, found.ignored.map((card) => card.name), found.used.map((card) => card.name)];
    };
    expect([
      tabs(cards, true, 'elements', true),
      tabs(cards, false, 'elements', true),
      tabs(
        cards.filter((card) => card.scenarios.length),
        true,
        'elements',
        false,
      ),
      tabs(cards, true, 'scenarios', true),
    ]).toEqual([
      [
        'ignored',
        [
          { view: 'ignored', count: 2, warn: true },
          { view: 'used', count: 2, warn: false },
          { view: 'scenarios', count: 3, warn: false },
        ],
        ['Total', 'Back'],
        ['Pay', 'Toast'],
      ],
      ['all', [{ view: 'all', count: 4, warn: false }], ['Total', 'Back'], ['Pay', 'Toast']],
      [
        'used',
        [
          { view: 'ignored', count: 0, warn: false },
          { view: 'used', count: 2, warn: false },
        ],
        [],
        ['Pay', 'Toast'],
      ],
      [
        'scenarios',
        [
          { view: 'ignored', count: 2, warn: true },
          { view: 'used', count: 2, warn: false },
          { view: 'scenarios', count: 3, warn: false },
        ],
        ['Total', 'Back'],
        ['Pay', 'Toast'],
      ],
    ]);
  });

  it('says of an element read only absent that no read saw it present', () => {
    expect(inEnglish([elementUseOf({ family: 'read', scenarios: ['s1', 's2'], onlyAbsent: true } as never, { executed: true, ofAPart: false })])).toEqual(['read by 2 scenarios, never seen present']);
  });

  it('says how much each element is employed, and what an empty tab means', () => {
    expect(inEnglish([...cards.map((card) => elementUseOf(card, { executed: true, ofAPart: false })), elementUseOf(cards[0]!, { executed: false, ofAPart: false }), emptyTabOf('ignored'), emptyTabOf('used'), emptyTabOf('all')])).toEqual([
      'used by 2 scenarios',
      'never read',
      'never acted on',
      'used by 1 scenario',
      'no run',
      'No ignored element: every element of the page is read or acted on by a test.',
      'No test reads or acts on an element of this page.',
      'No element.',
    ]);
  });

  it('says, after a part of the suite, of an element no scenario played employs that this run did not, never that no test does', () => {
    const ofAPart = { executed: true, ofAPart: true };

    expect(inEnglish(cards.map((card) => elementUseOf(card, ofAPart)))).toEqual(['used by 2 scenarios', 'not read by this run', 'not acted on by this run', 'used by 1 scenario']);
  });

  it('keeps every element of a page in one tab after a part of the suite: the scenarios that employ one may be those the run left out', () => {
    const tabs = pageTabsOf(cards, { executed: true, ofAPart: true }, 'elements', true, 3);

    expect([tabs.first, tabs.tabs.map((tab) => [tab.view, tab.count, tab.warn])]).toEqual(['all', [['all', cards.length, false], ['scenarios', 3, false]]]);
  });

  it('frames what a tab or a scenario employs, and says what the capture lacks', () => {
    expect([
      employedCardsOf(cards, 'k2').map((card) => card.name),
      inEnglish([
        captureLegendOf('ignored', 2, 1),
        captureLegendOf('used', 2, 2),
        captureLegendOf('all', 4, 1),
        captureLegendOf('scenario', 2, 1),
        captureLegendOf('scenario', 0, 0),
        captureLegendOf('scenario', 1, 1),
      ]),
    ]).toEqual([
      ['Pay', 'Toast'],
      [
        { framed: '<b>1</b> ignored element outlined in dashes on the real capture', absent: ' · 1 other absent from this screen: it is shown below, where the run met it' },
        { framed: '<b>2</b> used elements framed on the real capture' },
        { framed: '<b>1</b> element framed on the real capture', absent: ' · 3 others absent from this screen: each is shown below, where the run met it' },
        { framed: '<b>1</b> element used by this scenario framed on the real capture', absent: ' · 1 other absent from this screen' },
        { nothing: 'This scenario crosses the page without reading or acting on any element.' },
        { framed: '<b>1</b> element used by this scenario framed on the real capture' },
      ],
    ]);
  });
});
