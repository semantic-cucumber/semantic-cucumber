import { describe, expect, it } from 'vitest';
import { homeDomainsOf, type HomeDomainsFacts } from '../../../../../../../src/report/pages/run-report/back/home/domains/home-domains';
import type { CaseEntry, EventCaseEntry } from '../../../../../../../src/model/judgements/project/model';
import type { DomainCoverage } from '../../../../../../../src/model/judgements/project/synthesis';
import { inEnglish } from '../in-english';
import { reportModelOf } from '../../../../../../../src/model/facts/run/frozen-model';
import type { ReportModel } from '../../../../../../../src/model/judgements/project/model';
import { frozenFactsNamed } from '../../../../../invariants/bench-models';

const depth = (domain: string, coveredCases: number, totalCases: number): DomainCoverage =>
  ({
    domain,
    actions: 1,
    events: 0,
    coveredCases,
    totalCases,
    percent: Math.round((100 * coveredCases) / totalCases),
  }) as DomainCoverage;

const breadth = (domain: string, covered: number, total: number, tags: string[] = [domain]) => ({
  domain,
  tags,
  covered,
  total,
  percent: total === 0 ? 0 : Math.round((100 * covered) / total),
});

const httpCase = (kind: string, over: Partial<CaseEntry> = {}): CaseEntry =>
  ({
    kind,
    expected: true,
    covered: false,
    applies: true,
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: 0,
    ...over,
  }) as CaseEntry;
const eventCase = (kind: string, covered: boolean): EventCaseEntry =>
  ({
    kind,
    expected: true,
    covered,
    scenarios: covered ? 1 : 0,
  }) as EventCaseEntry;

const facts = (over: Partial<HomeDomainsFacts> = {}): HomeDomainsFacts => ({
  synthesis: {
    domains: [depth('order', 9, 10), depth('billing', 2, 10), depth('shipping', 6, 10)],
  },
  featureDomains: {
    flat: false,
    names: ['order', 'billing', 'shipping', 'reviews'],
    orphans: [],
  },
  domainCoverage: {
    perDomain: [breadth('order', 4, 4), breadth('billing', 1, 3)],
    suggestions: [],
    unclaimedTags: [],
  },
  actions: [],
  ...over,
});

const domains = (over: Partial<HomeDomainsFacts> = {}) =>
  inEnglish(homeDomainsOf(facts(over))) as {
    orphans: unknown;
    flat: unknown;
    rows: {
      domain: string;
      cases: unknown;
      routes: unknown;
      matrix: unknown;
    }[];
  };
const row = (domain: string, over: Partial<HomeDomainsFacts> = {}) => domains(over).rows.find((each) => each.domain === domain);
const judged = (withoutUseCase: NonNullable<NonNullable<HomeDomainsFacts['featureDomains']>['withoutUseCase']>, flat = false): Partial<HomeDomainsFacts> => ({
  featureDomains: { flat, names: flat ? withoutUseCase.map((each) => each.domain) : ['order', 'billing', 'shipping', 'reviews'], orphans: [], withoutUseCase },
  ...(flat ? { synthesis: { domains: [] } } : {}),
});

describe('the rows of the domains (home.domain.row)', () => {
  it('lists the domains from the worst covered to the best, then those without a use case in the order of features/', () => {
    expect(
      domains().rows.map((each) => ({
        domain: each.domain,
        cases: each.cases,
      })),
    ).toEqual([
      {
        domain: 'billing',
        cases: { text: '2 / 10', percent: 20, tier: 'low' },
      },
      {
        domain: 'shipping',
        cases: { text: '6 / 10', percent: 60, tier: 'mid' },
      },
      { domain: 'order', cases: { text: '9 / 10', percent: 90, tier: 'high' } },
      { domain: 'reviews', cases: null },
    ]);
  });

  it('keeps the order of the synthesis between domains covered alike', () => {
    const tied = facts({
      synthesis: { domains: [depth('shipping', 5, 10), depth('order', 5, 10)] },
      featureDomains: {
        flat: false,
        names: ['order', 'shipping'],
        orphans: [],
      },
    });

    expect((inEnglish(homeDomainsOf(tied)) as { rows: { domain: string }[] }).rows.map((each) => each.domain)).toEqual(['shipping', 'order']);
  });

  it('has no row when there is no domain', () => {
    expect(
      domains({
        synthesis: { domains: [] },
        featureDomains: { flat: false, names: [], orphans: [] },
      }).rows,
    ).toEqual([]);
  });
});

describe('the routes of a domain (home.domain.routes)', () => {
  it('tells the routes of its tags covered over all, full when every one is', () => {
    expect({
      order: row('order')?.routes,
      billing: row('billing')?.routes,
    }).toEqual({
      order: { state: 'measured', text: '4 / 4', full: true },
      billing: { state: 'measured', text: '1 / 3', full: false },
    });
  });

  it('tells nothing for the domain of no domain', () => {
    expect(row('—', { synthesis: { domains: [depth('—', 1, 2)] } })?.routes).toEqual({ state: 'none' });
  });

  it('says the routes are not measured without an inventory', () => {
    expect(row('order', { domainCoverage: null })?.routes).toEqual({
      state: 'unmeasured',
      hint: 'Routes not measured: no inventory',
    });
  });

  it('tells a domain without tag how to declare one, the tags its use cases call suggested and offered first', () => {
    const coverage = {
      perDomain: [breadth('order', 4, 4)],
      suggestions: [{ domain: 'shipping', tags: ['parcel', 'carrier'] }],
      unclaimedTags: ['zeta', 'carrier', 'alpha', 'parcel'],
    };

    expect(row('shipping', { domainCoverage: coverage })?.routes).toEqual({
      state: 'noTag',
      hint: [
        'No API tag is associated with this domain.',
        'Its use cases call routes tagged: parcel, carrier.',
        'Declare it in semantic-cucumber.json:',
        '"domainTags": { "shipping": ["parcel", "carrier"] }',
      ],
      choices: ['parcel', 'carrier', 'alpha', 'zeta'],
    });
  });

  // The routes of a domain are those of its tags: what its use cases call under the tag of another is said, not counted.
  it('tells a domain without tag that the routes its use cases call are counted in the domain their tag attaches them to', () => {
    const coverage = {
      perDomain: [breadth('order', 4, 4)],
      suggestions: [],
      unclaimedTags: ['carrier', 'user'],
      taggedElsewhere: [{ domain: 'shipping', tags: ['order'], owners: ['order'], routes: [{ method: 'POST', path: '/orders/:id/ship', useCase: 'Ship an order' }, { method: 'GET', path: '/orders/:id/parcel', useCase: 'Track a parcel' }] }],
    };

    expect(row('shipping', { domainCoverage: coverage })?.routes).toEqual({
      state: 'noTag',
      hint: ['The use cases of this domain call 2 routes, but these have a tag (order) that attaches them to the domain order. They are therefore not counted in this domain.'],
      choices: [],
    });
  });

  it('notes beside the routes of a domain those its use cases also call under the tag of another', () => {
    const coverage = {
      perDomain: [breadth('order', 4, 4), breadth('billing', 3, 3)],
      suggestions: [],
      unclaimedTags: [],
      taggedElsewhere: [{ domain: 'billing', tags: ['order'], owners: ['order'], routes: [{ method: 'GET', path: '/orders/:id/invoice', useCase: 'Bill an order' }] }],
    };

    expect(row('billing', { domainCoverage: coverage })?.routes).toEqual({
      state: 'measured',
      text: '3 / 3',
      full: true,
      note: 'The use cases of this domain also call 1 route, but this one has a tag (order) that attaches it to the domain order. It is therefore not counted in this domain.',
    });
  });

  it('tells, beside its suggestion, a domain without tag that some routes its use cases call are counted elsewhere', () => {
    const coverage = {
      perDomain: [breadth('order', 4, 4)],
      suggestions: [{ domain: 'shipping', tags: ['carrier'] }],
      unclaimedTags: ['carrier'],
      taggedElsewhere: [{ domain: 'shipping', tags: ['order'], owners: ['order', 'billing'], routes: [{ method: 'POST', path: '/orders/:id/ship', useCase: 'Ship an order' }] }],
    };

    expect(row('shipping', { domainCoverage: coverage })?.routes).toEqual({
      state: 'noTag',
      hint: [
        'The use cases of this domain call 1 route, but this one has a tag (order) that attaches it to the domains order, billing. It is therefore not counted in this domain.',
        'No API tag is associated with this domain.',
        'Its use cases call routes tagged: carrier.',
        'Declare it in semantic-cucumber.json:',
        '"domainTags": { "shipping": ["carrier"] }',
      ],
      choices: ['carrier'],
    });
  });

  it('notes, beside the tags of a domain that carry no route, the routes its use cases call under the tag of another', () => {
    const coverage = {
      perDomain: [breadth('shipping', 0, 0, ['parcel'])],
      suggestions: [],
      unclaimedTags: [],
      taggedElsewhere: [{ domain: 'shipping', tags: ['order'], owners: ['order'], routes: [{ method: 'POST', path: '/orders/:id/ship', useCase: 'Ship an order' }] }],
    };

    expect(row('shipping', { domainCoverage: coverage })?.routes).toEqual({
      state: 'tagWithoutRoute',
      hint: 'The tag parcel has no route in the inventory.',
      note: 'The use cases of this domain also call 1 route, but this one has a tag (order) that attaches it to the domain order. It is therefore not counted in this domain.',
    });
  });

  it('tells a domain without tag nor suggestion to declare one', () => {
    expect(row('shipping')?.routes).toEqual({
      state: 'noTag',
      hint: ['No API tag is associated with this domain.', 'Declare it in semantic-cucumber.json:', '"domainTags": { "shipping": ["<tag>"] }'],
      choices: [],
    });
  });

  it('names the declared tags that carry no route', () => {
    const coverage = {
      perDomain: [breadth('order', 0, 0, ['orders', 'order-admin'])],
      suggestions: [],
      unclaimedTags: [],
    };

    expect(row('order', { domainCoverage: coverage })?.routes).toEqual({
      state: 'tagWithoutRoute',
      hint: 'The tags orders, order-admin have no route in the inventory.',
    });
  });
});

describe('the matrix of a domain (home.domain.matrix)', () => {
  // Out of the template as a 409 is: never counted, told in the state the sheet of the use case tells.
  it('shows a case the access does not owe in the state its sheet tells, never as covered', () => {
    const cellOf = (forbidden: Partial<CaseEntry>) => {
      const actions = [{ name: 'Read an order', constant: 'readOrder', domain: 'order', cases: [httpCase('nominal', { covered: true }), httpCase('forbidden', { applies: false, ...forbidden })] }];
      const matrix = row('order', { actions })?.matrix as { readonly tables: readonly { readonly rows: readonly { readonly cells: readonly unknown[] }[] }[] } | undefined;
      return matrix?.tables[0]?.rows[0]?.cells[1];
    };

    expect(cellOf({ covered: true })).toEqual({ state: 'notOwed', text: 'observed', hint: 'observed by a scenario, though its access does not owe it' });
    expect(cellOf({ written: true, proof: 'notPlayed' })).toEqual({ state: 'notOwed', text: 'not played', hint: 'written by a scenario, though its access does not owe it' });
    expect(cellOf({ written: true, proof: 'failed' })).toEqual({ state: 'notOwed', text: 'failed', hint: 'written by a scenario, though its access does not owe it' });
    expect(cellOf({})).toEqual({ state: 'notApplicable', hint: 'The access this use case declares does not owe this case, which stays out of the score.' });
  });

  it('shows a case owed, written but not proven, apart from a case never written, with the text of its sheet', () => {
    const cellOf = (forbidden: Partial<CaseEntry>, over: Partial<HomeDomainsFacts> = {}) => {
      const actions = [{ name: 'Place an order', constant: 'placeOrder', domain: 'order', cases: [httpCase('nominal', { covered: true }), httpCase('forbidden', forbidden)] }];
      const matrix = row('order', { actions, ...over })?.matrix as { readonly tables: readonly { readonly rows: readonly { readonly cells: readonly unknown[] }[] }[] } | undefined;
      return matrix?.tables[0]?.rows[0]?.cells[1];
    };

    expect(cellOf({ written: true, proof: 'notPlayed', notPlayedThrough: ['the legacy route'] })).toEqual({ state: 'unproven', text: 'not played', hint: 'Written, not played through the legacy route' });
    expect(cellOf({ written: true, proof: 'failed' })).toEqual({ state: 'unproven', text: 'failed', hint: 'Written, failed' });
    expect(cellOf({ written: true, proof: 'notPlayed' }, { execution: { stacks: ['postgres,mongo'] } })).toEqual({ state: 'unproven', text: 'not played', hint: 'Written, not played on postgres + mongo' });
    expect(cellOf({ written: true, proof: 'notPlayed' })).toEqual({ state: 'unproven', text: 'not played', hint: 'Written, not played by this run' });
    expect(cellOf({})).toEqual({ state: 'uncovered' });
  });

  it('shows a case of an event written but not proven apart from a case of an event never written', () => {
    const actions = [
      { name: 'Ship an order', constant: 'shipOrder', domain: 'order', cases: [], eventCases: [eventCase('nominal', true), { ...eventCase('ignored', false), written: true, proof: 'failed' } as EventCaseEntry, eventCase('inputDown', false)] },
    ];
    const matrix = row('order', { actions })?.matrix as { readonly tables: readonly { readonly rows: readonly { readonly cells: readonly unknown[] }[] }[] } | undefined;

    expect(matrix?.tables[0]?.rows[0]?.cells).toEqual([{ state: 'covered' }, { state: 'unproven', text: 'failed', hint: 'Written, failed' }, { state: 'uncovered' }]);
  });

  it('has a table of the use cases a request plays, a row per trigger, its cases as columns', () => {
    const actions = [
      {
        name: 'Read an order',
        constant: 'readOrder',
        domain: 'order',
        cases: [httpCase('nominal', { covered: true }), httpCase('notFound', { applies: false }), httpCase('unauthenticated'), httpCase('forbidden', { applies: false, covered: true })],
      },
      {
        name: 'Cancel an order',
        constant: 'cancelOrder',
        domain: 'order',
        cases: [
          httpCase('nominal', { trigger: 'by the customer', covered: true }),
          httpCase('forbidden', { trigger: 'by the customer' }),
          httpCase('nominal', { trigger: 'by the back office' }),
        ],
      },
    ];

    expect(row('order', { actions })?.matrix).toEqual({
      state: 'tables',
      tables: [
        {
          head: 'Use case',
          columns: ['nominal', 'resource not found', 'unauthenticated', 'forbidden'],
          rows: [
            {
              name: 'Read an order',
              cells: [
                { state: 'covered' },
                { state: 'notApplicable', hint: 'not applicable' },
                { state: 'uncovered' },
                { state: 'notOwed', text: 'observed', hint: 'observed by a scenario, though its access does not owe it' },
              ],
            },
            {
              name: 'Cancel an order · by the customer',
              cells: [{ state: 'covered' }, { state: 'notApplicable', hint: null }, { state: 'notApplicable', hint: null }, { state: 'uncovered' }],
            },
            {
              name: 'Cancel an order · by the back office',
              cells: [
                { state: 'uncovered' },
                { state: 'notApplicable', hint: null },
                { state: 'notApplicable', hint: null },
                { state: 'notApplicable', hint: null },
              ],
            },
          ],
        },
      ],
    });
  });

  it('sets the use cases an event triggers in a table of their own, after the requests', () => {
    const actions = [
      {
        name: 'Read an order',
        constant: 'readOrder',
        domain: 'order',
        cases: [httpCase('nominal', { covered: true })],
      },
      {
        name: 'Mail the receipt',
        constant: 'mailReceipt',
        domain: 'order',
        cases: [],
        eventCases: [eventCase('nominal', true), eventCase('inputDown', false)],
      },
    ];

    expect(row('order', { actions })?.matrix).toEqual({
      state: 'tables',
      tables: [
        {
          head: 'Use case',
          columns: ['nominal'],
          rows: [{ name: 'Read an order', cells: [{ state: 'covered' }] }],
        },
        {
          head: 'Use case triggered by an event',
          columns: ['nominal', 'dependency down'],
          rows: [
            {
              name: 'Mail the receipt',
              cells: [{ state: 'covered' }, { state: 'uncovered' }],
            },
          ],
        },
      ],
    });
  });

  it('says where the scenarios of a domain without use case are counted, and how to fill it', () => {
    const domainsWithoutUseCase = [
      {
        domain: 'reviews',
        playedFrom: [
          { domain: 'order', scenarios: 2 },
          { domain: 'shipping', scenarios: 1 },
        ],
        playingTransverse: 0,
        playingUndeclared: 2,
      },
    ];

    expect(row('reviews', judged(domainsWithoutUseCase))?.matrix).toEqual({
      state: 'noUseCase',
      facts: [
        'No use case is declared in this domain.',
        '2 of its scenarios (features/reviews/) play use cases declared in semantics/domains/order/.',
        '1 of its scenarios (features/reviews/) plays use cases declared in semantics/domains/shipping/.',
        '2 of its scenarios play a request without a use case.',
      ],
      remedies: [
        {
          text: 'Move these use cases to semantics/domains/reviews/, or these scenarios to features/order/ if they belong to that domain.',
          link: { kind: 'domainRule', label: 'Learn more' },
        },
        {
          text: 'Move these use cases to semantics/domains/reviews/, or these scenarios to features/shipping/ if they belong to that domain.',
          link: { kind: 'domainRule', label: 'Learn more' },
        },
        {
          text: "Declare a use case with UseCases.create for each feature these requests test, then play it in the scenario's When.",
          link: { kind: 'example', label: 'See an example' },
        },
      ],
    });
  });

  it('says of scenarios playing use cases declared outside semantics/domains/ where they are listed, and how to give them the domain', () => {
    const domainsWithoutUseCase = [{ domain: 'reviews', playedFrom: [], playingTransverse: 2, playingUndeclared: 0 }];

    expect(row('reviews', judged(domainsWithoutUseCase))?.matrix).toEqual({
      state: 'noUseCase',
      facts: [
        'No use case is declared in this domain.',
        '2 of its scenarios play use cases declared outside semantics/domains/, listed under “Outside a domain”.',
      ],
      remedies: [{ text: 'To give them this domain, declare these use cases in semantics/domains/reviews/.', link: { kind: 'domainRule', label: 'Learn more' } }],
    });
  });

  it('offers no folder to a flat features/, where no use case can take the domain', () => {
    const domainsWithoutUseCase = [{ domain: 'get-started', playedFrom: [], playingTransverse: 2, playingUndeclared: 0 }];

    expect(row('get-started', judged(domainsWithoutUseCase, true))?.matrix).toEqual({
      state: 'noUseCase',
      facts: [
        'No use case is declared in this domain.',
        '2 of its scenarios play use cases declared outside semantics/domains/, listed under “Outside a domain”.',
      ],
      remedies: [],
    });
  });

  it('names, for the bench of the tutorial, no folder that does not exist', () => {
    const model = reportModelOf(frozenFactsNamed('demo-shop-get-started.model.json')) as ReportModel;
    const said = JSON.stringify(inEnglish(homeDomainsOf(model)));

    expect(said).toContain('declared outside semantics/domains/');
    expect([said.includes('—/'), said.includes('get-started/')]).toEqual([false, false]);
  });
});

describe('the domains of semantics/ without a folder of features/ (home.domains.orphans), and where the domains come from', () => {
  it('names the orphans, and tells the domains come from the folders of features/', () => {
    const view = domains({
      featureDomains: {
        flat: false,
        names: ['order'],
        orphans: [
          { domain: 'legacy', directory: 'legacy' },
          { domain: 'admin', directory: 'admin' },
        ],
      },
    });

    expect({ orphans: view.orphans, flat: view.flat }).toEqual({
      orphans: ['legacy', 'admin'],
      flat: false,
    });
  });

  it('tells a flat folder of features/', () => {
    expect(domains({ featureDomains: { flat: true, names: [], orphans: [] } }).flat).toEqual(true);
  });
});
