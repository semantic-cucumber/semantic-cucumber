import { describe, expect, it } from 'vitest';
import type { HoleRunReading, UseCaseHoles } from '../../../../../../../src/model/judgements/project/migration/use-case-holes';
import { assertedStripOf, holeScenariosScreenOf, holesScreenOf, openableGapOf } from '../../../../../../../src/report/pages/run-report/back/explorer/holes/use-case-holes';
import { statusSaidOf } from '../../../../../../../src/report/ui/text/case-labels';

describe('the strip of a scenario in a hole', () => {
  it('groups its asserted effects by family, each with its count and its names', () => {
    expect([
      assertedStripOf({
        effects: [
          { family: 'mail', system: 'mail:outbox' },
          { family: 'event', label: 'Event' },
          { family: 'mail', system: 'mail:audit', label: 'Audit mail' },
        ],
        stateChanges: [
          { family: 'database', system: 'db:orders' },
          { family: 'event', system: 'bus:orders' },
        ],
      }),
      assertedStripOf({}),
    ]).toEqual([
      [
        { family: 'mail', count: 2, names: ['mail:outbox', 'mail:audit'] },
        { family: 'event', count: 2, names: ['Event', 'bus:orders'] },
        { family: 'database', count: 1, names: ['db:orders'] },
      ],
      [],
    ]);
  });
});

describe('a gap of a hole', () => {
  it('opens a gap only when it has samples', () => {
    expect([openableGapOf({ samples: ['row'] }), openableGapOf({ samples: [] }), openableGapOf({})]).toEqual([true, false, false]);
  });
});

const placeHoles = [
  {
    action: 'Place an order',
    gaps: [
      { system: 'mail:outbox → orderShare', systemName: 'mail:outbox:orderShare', change: { kind: 'entries', count: 1 }, samples: ['{"to":"ada@example.com"}'] },
      { system: 'db:audit.created', change: { kind: 'countChange', delta: 2 } },
    ],
  },
  { action: 'Cancel an order', gaps: [{ system: 'db:ledger', change: { kind: 'contentChanged' }, samples: [] }] },
] as unknown as UseCaseHoles[];

describe('the screen of the holes', () => {
  const labels = { changeSaid: (effect: { readonly system: string }) => `change(${effect.system})`, familyOf: (system: string) => `family(${system})` };

  it('says each use case with the count of its holes and each effect, openable or not', () => {
    expect(holesScreenOf(placeHoles, labels)).toEqual({
  empty: null,
  blocks: [
    {
      action: 'Place an order',
      go: { key: 'holes.seeScenarios' },
      count: 2,
      countLabel: { key: 'holes.count', params: { count: 2 } },
      gaps: [
        {
          system: 'mail:outbox → orderShare',
          family: 'family(mail:outbox → orderShare)',
          change: 'change(mail:outbox → orderShare)',
          payload: { system: 'mail:outbox → orderShare', systemName: 'mail:outbox:orderShare', change: { kind: 'entries', count: 1 }, samples: ['{"to":"ada@example.com"}'] },
        },
        {
          system: 'db:audit.created',
          family: 'family(db:audit.created)',
          change: 'change(db:audit.created)',
          payload: null,
        },
      ],
    },
    {
      action: 'Cancel an order',
      go: { key: 'holes.seeScenarios' },
      count: 1,
      countLabel: { key: 'holes.count', params: { count: 1 } },
      gaps: [
        {
          system: 'db:ledger',
          family: 'family(db:ledger)',
          change: 'change(db:ledger)',
          payload: null,
        },
      ],
    },
  ],
});
  });

  it('says there is no hole', () => {
    expect(holesScreenOf([], labels)).toEqual({ empty: { key: 'holes.none' }, blocks: [] });
  });
});

describe('the screen of the scenarios of a hole', () => {
  const scenarios = [
    { name: 'places', actions: ['Place an order'], effects: [{ family: 'mail', system: 'mail:outbox' }, { family: 'mail', system: 'mail:audit' }], stateChanges: [{ family: 'database', label: 'Orders' }] },
    { name: 'places quietly', actions: ['Place an order'] },
    { name: 'places oddly', actions: ['Place an order'], effects: [{ family: 'queue', system: 'jobs' }] },
    { name: 'cancels', actions: ['Cancel an order'] },
  ];
  const runs: Record<string, HoleRunReading> = { places: { status: 'passed', silentEffects: [{ system: 'mail:outbox → orderShare', systemName: 'mail:outbox:orderShare' }] } };
  const statuses: Record<string, string> = { places: 'passed', 'places oddly': 'flaky' };
  const labels = {
    typeSaid: (family: string) => `type(${family})`,
    statusOf: (scenario: { name: string }) => statuses[scenario.name],
    statusSaid: statusSaidOf,
    scriptOf: (scenario: { name: string }) => `script(${scenario.name})`,
  };
  const runsOf = (scenario: { name: string }) => (runs[scenario.name] === undefined ? [] : [runs[scenario.name]!]);

  it('says each scenario of the use case: whether it produces the hole, its strip, its status and its script', () => {
    expect(holeScenariosScreenOf('Place an order', placeHoles, scenarios, runsOf, labels)).toEqual({
  title: 'Place an order',
  cards: [
    {
      produces: { label: { key: 'holes.produces' }, hint: { key: 'holes.producesHint' } },
      strip: [
        { family: 'mail', title: { key: 'holes.strip.title', params: { type: 'type(mail)', names: { list: ['mail:outbox', 'mail:audit'], as: 'comma' } } }, count: 2 },
        { family: 'database', title: { key: 'holes.strip.title', params: { type: 'type(database)', names: { list: ['Orders'], as: 'comma' } } }, count: null },
      ],
      stripEmpty: null,
      status: { status: 'passed', label: { key: 'status.passed' } },
      script: 'script(places)',
    },
    {
      produces: null,
      strip: null,
      stripEmpty: { key: 'holes.noAssertedEffect' },
      status: null,
      script: 'script(places quietly)',
    },
    {
      produces: null,
      strip: [{ family: 'queue', title: { key: 'holes.strip.title', params: { type: 'type(queue)', names: { list: ['jobs'], as: 'comma' } } }, count: null }],
      stripEmpty: null,
      status: { status: 'flaky', label: 'flaky' },
      script: 'script(places oddly)',
    },
  ],
  empty: null,
});
  });

  it('says a use case no scenario plays', () => {
    expect(holeScenariosScreenOf('Ship a parcel', placeHoles, scenarios, runsOf, labels)).toEqual({ title: 'Ship a parcel', cards: [], empty: { key: 'explore.noScenario' } });
  });
});
