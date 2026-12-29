import { describe, expect, it } from 'vitest';
import { systemCardsOf, systemSheetOf, type SystemDetail, type SystemEntry, type SystemSheetContext } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/systems/system-view';

const entry = (over: Partial<SystemEntry> & Pick<SystemEntry, 'name' | 'family' | 'group'>): SystemEntry => ({
  scenarioKeys: [],
  preparedKeys: [],
  verifiedKeys: [],
  failingKeys: [],
  simulatesFailure: false,
  neverObserved: false,
  ...over,
});

const shippingDb = entry({ name: 'db:shipping', family: 'database', group: 'data', scenarioKeys: ['a', 'b', 'c'], preparedKeys: ['a'], verifiedKeys: ['a', 'c'] });
const sessions = entry({ name: 'cache:sessions', family: 'cache', group: 'data', scenarioKeys: ['b'] });
const customers = entry({
  name: 'customers:profiles',
  family: 'partner',
  group: 'partners',
  scenarioKeys: ['a', 'b'],
  preparedKeys: ['a', 'b'],
  failingKeys: ['a'],
  failure: 'met',
  simulatesFailure: true,
});
const carrier = entry({ name: 'carrier:tracking-api', family: 'partner', group: 'partners', neverObserved: true });
const billing = entry({ name: 'billing:api', family: 'partner', group: 'partners', scenarioKeys: ['c'], failure: 'missed' });
const ledger = entry({ name: 'ledger:api', family: 'partner', group: 'partners', scenarioKeys: ['c'], failure: 'unverified' });
const outbox = entry({ name: 'mail:outbox', family: 'mail', group: 'messages', scenarioKeys: ['b'], verifiedKeys: ['b'] });
const entries = [shippingDb, sessions, customers, carrier, billing, ledger, outbox];
const owedFamilies = ['partner', 'database'];

const context: SystemSheetContext = {
  apiSystems: ['customers:profiles'],
  declaresEvents: true,
  scenarios: [
    { key: 'a', label: 'Ships an order' },
    { key: 'b', scenario: 'Reads an order' },
  ],
};

describe('the cards of the Systems view', () => {
  it('counts the systems the filter keeps, by text and by nature', () => {
    expect([
      systemCardsOf(entries, { text: '', family: '' }, owedFamilies).found,
      systemCardsOf(entries, { text: 'API', family: '' }, owedFamilies).found,
      systemCardsOf(entries, { text: '', family: 'cache' }, owedFamilies).found,
      systemCardsOf(entries, { text: 'nothing', family: '' }, owedFamilies).found,
    ]).toEqual([7, 3, 1, 0]);
  });

  it('draws each system with its figures and its badges, grouped', () => {
    expect(systemCardsOf(entries, { text: '', family: '' }, owedFamilies).groups).toEqual([
      {
        cards: [
          { failureBadge: 'never', family: 'database', name: 'db:shipping', neverObserved: false, prepared: 1, scenarios: 3, verified: 2, down: 0 },
          { family: 'cache', name: 'cache:sessions', neverObserved: false, prepared: 0, scenarios: 1, verified: 0, down: 0 },
        ],
        group: 'data',
      },
      {
        cards: [
          { failureBadge: 'met', family: 'partner', name: 'customers:profiles', neverObserved: false, prepared: 2, scenarios: 2, verified: 0, down: 1 },
          { failureBadge: 'never', family: 'partner', name: 'carrier:tracking-api', neverObserved: true, prepared: 0, scenarios: 0, verified: 0, down: 0 },
          { failureBadge: 'missed', family: 'partner', name: 'billing:api', neverObserved: false, prepared: 0, scenarios: 1, verified: 0, down: 0 },
          { failureBadge: 'unverified', family: 'partner', name: 'ledger:api', neverObserved: false, prepared: 0, scenarios: 1, verified: 0, down: 0 },
        ],
        group: 'partners',
      },
      { cards: [{ family: 'mail', name: 'mail:outbox', neverObserved: false, prepared: 0, scenarios: 1, verified: 1, down: 0 }], group: 'messages' },
    ]);
  });
});

describe('the sheet of a system', () => {
  it('lists the tables of a database, each with who prepares and who verifies it', () => {
    const detail: SystemDetail = {
      scenarios: [
        { key: 'a', roles: ['prepared', 'verified'] },
        { key: 'c', roles: ['verified'] },
      ],
      slices: [{ name: 'shipment', preparedBy: ['a'], verifiedBy: ['a', 'c'] }],
      messages: [],
    };
    expect(systemSheetOf(shippingDb, detail, context)).toEqual({
      scenarios: [
        { key: 'a', name: 'Ships an order', roles: ['prepared', 'verified'] },
        { key: 'c', roles: ['verified'] },
      ],
      sections: [
        {
          slices: [{ name: 'shipment', preparedBy: [{ key: 'a', name: 'Ships an order' }], verifiedBy: [{ key: 'a', name: 'Ships an order' }, { key: 'c' }] }],
          title: 'systems.slice.tables',
        },
      ],
      seeApis: false,
      seeEvents: false,
    });
  });

  it('leaves out the section of a cache that has no key', () => {
    const detail: SystemDetail = { scenarios: [{ key: 'b', roles: ['prepared'] }], slices: [], messages: [] };
    expect(systemSheetOf(sessions, detail, context).sections).toEqual([]);
  });

  it('splits the operations of a partner into reads, writes and the others, and leads to its API', () => {
    const detail: SystemDetail = {
      scenarios: [{ key: 'a', roles: ['prepared', 'failure'] }],
      slices: [],
      operations: { reads: [{ name: 'Read an order', scenarioKeys: ['a', 'b'] }], writes: [], other: [{ name: 'Mystery', scenarioKeys: ['a'] }] },
      messages: [],
    };
    const sheet = systemSheetOf(customers, detail, context);
    expect({ sections: sheet.sections, seeApis: sheet.seeApis, seeEvents: sheet.seeEvents }).toEqual({
      sections: [
        {
          title: 'systems.slice.reads',
          usages: [
            {
              name: 'Read an order',
              usedBy: [
                { key: 'a', name: 'Ships an order' },
                { key: 'b', name: 'Reads an order' },
              ],
            },
          ],
        },
        { title: 'systems.slice.other', usages: [{ name: 'Mystery', usedBy: [{ key: 'a', name: 'Ships an order' }] }] },
      ],
      seeApis: true,
      seeEvents: false,
    });
  });

  it('lists the messages of a message system', () => {
    const detail: SystemDetail = { scenarios: [{ key: 'b', roles: ['verified'] }], slices: [], messages: [{ name: 'Send a report', scenarioKeys: ['b'] }] };
    expect(systemSheetOf(outbox, detail, context).sections).toEqual([
      { title: 'systems.slice.messages', usages: [{ name: 'Send a report', usedBy: [{ key: 'b', name: 'Reads an order' }] }] },
    ]);
  });

  it('leads from a system of events to the events only when the project declares some', () => {
    const bus = entry({ name: 'event:orders', family: 'event', group: 'messages' });
    const detail: SystemDetail = { scenarios: [], slices: [], messages: [] };
    expect([systemSheetOf(bus, detail, context).seeEvents, systemSheetOf(bus, detail, { ...context, declaresEvents: false }).seeEvents]).toEqual([true, false]);
  });
});
