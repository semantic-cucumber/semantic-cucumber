import { describe, expect, it } from 'vitest';
import type { ViewText } from '../../../../../../../../src/support/view-text';
import { systemSheetScreenOf, systemSourceOf, systemsScreenOf, type SystemDetail, type SystemEntry, type SystemModelScenario, type SystemSheetContext } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/systems/system-view';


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
const customers = entry({ name: 'customers:profiles', family: 'partner', group: 'partners', scenarioKeys: ['a', 'b'], preparedKeys: ['a', 'b'], failingKeys: ['a'], failure: 'met', simulatesFailure: true });
const carrier = entry({ name: 'carrier:tracking-api', family: 'partner', group: 'partners', neverObserved: true });
const outbox = entry({ name: 'mail:outbox', family: 'mail', group: 'messages', scenarioKeys: ['b'], verifiedKeys: ['b'] });
const queue = entry({ name: 'jobs', family: 'queue', group: 'messages', scenarioKeys: ['c'] });
const entries = [shippingDb, sessions, customers, carrier, outbox, queue];
const owedFamilies = ['partner', 'database'];
const familySaid = (family: string): ViewText => `family(${family})`;
const context: SystemSheetContext = {
  apiSystems: ['customers:profiles'],
  declaresEvents: true,
  scenarios: [
    { key: 'a', label: 'Ships an order' },
    { key: 'b', scenario: 'Reads an order' },
  ],
};

describe('the data of the systems view', () => {
  it('keys the scenarios of the model, reads what a run seeded for each, the third parties and the declared systems', () => {
    const scenario = (more: object) => ({ inputs: [], failures: [], effects: [], absences: [], ...more }) as unknown as SystemModelScenario;
    const source = systemSourceOf(
      [scenario({ key: 'orders.feature|Place', feature: 'features/orders.feature', scenario: 'Place' }), scenario({ feature: 'features/stock.feature', scenario: 'Reserve' })],
      { byScenario: { 'orders.feature|Place': { seededStates: [{ system: 'db', systemKey: 'db.orders' }] } } },
      [{ name: 'carrier', family: 'partner', observed: false }],
      [{ name: 'db', family: 'database' }],
    );
    expect({ keys: source.scenarios.map((each) => each.key), seeded: source.scenarios.map((each) => source.seededOf(each)), thirdParties: source.thirdParties, declaredSystems: source.declaredSystems }).toEqual({
  keys: ['orders.feature|Place', 'stock.feature|Reserve'],
  seeded: [[{ system: 'db', systemKey: 'db.orders' }], []],
  thirdParties: [{ name: 'carrier', family: 'partner', observed: false }],
  declaredSystems: [{ name: 'db', family: 'database' }],
});
  });

  it('reads no seeded state without a run, and no third party when the model has none', () => {
    const scenario = { key: 'k', feature: 'f', scenario: 's', inputs: [], failures: [], effects: [], absences: [] } as unknown as SystemModelScenario;
    const source = systemSourceOf([scenario], null, undefined, []);
    expect({ seeded: source.seededOf(source.scenarios[0]!), thirdParties: source.thirdParties }).toEqual({ seeded: [], thirdParties: [] });
  });
});

describe('the list of systems', () => {
  it('offers every nature, counts the systems kept, and draws each card with its nature, figures and badges', () => {
    expect(systemsScreenOf(entries, { text: '', family: '' }, owedFamilies, familySaid)).toEqual({
  natures: [
    { value: '', label: { key: 'explore.facet.all' } },
    { value: 'cache', label: 'family(cache)' },
    { value: 'database', label: 'family(database)' },
    { value: 'mail', label: 'family(mail)' },
    { value: 'partner', label: 'family(partner)' },
    { value: 'queue', label: 'family(queue)' },
  ],
  count: { key: 'systems.found', params: { count: 6 } },
  empty: null,
  groups: [
    {
      title: { key: 'systems.group.data' },
      count: { key: 'systems.count', params: { count: 2 } },
      cards: [
        {
          name: 'db:shipping', family: 'database', nature: 'family(database)',
          figures: [
            { value: 3, label: { key: 'systems.stat.scenarios', params: { count: 3 } }, zero: false },
            { value: 1, label: { key: 'systems.stat.prepared', params: { count: 1 } }, zero: false },
            { value: 2, label: { key: 'systems.stat.verified', params: { count: 2 } }, zero: false },
            { value: 0, label: { key: 'systems.stat.down', params: { count: 0 } }, zero: true },
          ],
          badges: [{ kind: 'never', text: { key: 'systems.failure.never' } }],
        },
        {
          name: 'cache:sessions', family: 'cache', nature: 'family(cache)',
          figures: [
            { value: 1, label: { key: 'systems.stat.scenarios', params: { count: 1 } }, zero: false },
            { value: 0, label: { key: 'systems.stat.prepared', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.verified', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.down', params: { count: 0 } }, zero: true },
          ],
          badges: [],
        },
      ],
    },
    {
      title: { key: 'systems.group.partners' },
      count: { key: 'systems.count', params: { count: 2 } },
      cards: [
        {
          name: 'customers:profiles', family: 'partner', nature: 'family(partner)',
          figures: [
            { value: 2, label: { key: 'systems.stat.scenarios', params: { count: 2 } }, zero: false },
            { value: 2, label: { key: 'systems.stat.prepared', params: { count: 2 } }, zero: false },
            { value: 0, label: { key: 'systems.stat.verified', params: { count: 0 } }, zero: true },
            { value: 1, label: { key: 'systems.stat.down', params: { count: 1 } }, zero: false },
          ],
          badges: [{ kind: 'met', text: { key: 'systems.failure.simulated' } }],
        },
        {
          name: 'carrier:tracking-api', family: 'partner', nature: 'family(partner)',
          figures: [
            { value: 0, label: { key: 'systems.stat.scenarios', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.prepared', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.verified', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.down', params: { count: 0 } }, zero: true },
          ],
          badges: [
            { kind: 'never', text: { key: 'systems.failure.never' } },
            { kind: 'neverObserved', text: { key: 'systems.neverObserved' } },
          ],
        },
      ],
    },
    {
      title: { key: 'systems.group.messages' },
      count: { key: 'systems.count', params: { count: 2 } },
      cards: [
        {
          name: 'mail:outbox', family: 'mail', nature: 'family(mail)',
          figures: [
            { value: 1, label: { key: 'systems.stat.scenarios', params: { count: 1 } }, zero: false },
            { value: 0, label: { key: 'systems.stat.prepared', params: { count: 0 } }, zero: true },
            { value: 1, label: { key: 'systems.stat.verified', params: { count: 1 } }, zero: false },
            { value: 0, label: { key: 'systems.stat.down', params: { count: 0 } }, zero: true },
          ],
          badges: [],
        },
        {
          name: 'jobs', family: 'queue', nature: 'family(queue)',
          figures: [
            { value: 1, label: { key: 'systems.stat.scenarios', params: { count: 1 } }, zero: false },
            { value: 0, label: { key: 'systems.stat.prepared', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.verified', params: { count: 0 } }, zero: true },
            { value: 0, label: { key: 'systems.stat.down', params: { count: 0 } }, zero: true },
          ],
          badges: [],
        },
      ],
    },
  ],
});
  });

  it('says that no system matches the filter', () => {
    const screen = systemsScreenOf(entries, { text: 'nothing like it', family: '' }, owedFamilies, familySaid);
    expect({ count: screen.count, empty: screen.empty, groups: screen.groups }).toEqual({ count: { key: 'systems.found', params: { count: 0 } }, empty: { key: 'systems.none' }, groups: [] });
  });
});

describe('the sheet of a system', () => {
  it('says a database: its nature, figures, tables with who prepares and verifies them, and its scenarios with their roles', () => {
    const detail: SystemDetail = {
      scenarios: [
        { key: 'a', roles: ['prepared', 'verified'] },
        { key: 'c', roles: ['verified'] },
      ],
      slices: [
        { name: 'shipment', preparedBy: ['a'], verifiedBy: ['a', 'c'] },
        { name: 'parcel', preparedBy: [], verifiedBy: ['c'] },
      ],
      messages: [],
    };
    expect(systemSheetScreenOf(shippingDb, detail, context, owedFamilies, familySaid)).toEqual({
  eyebrow: { key: 'systems.dialog.eyebrow', params: { family: 'family(database)' } },
  title: 'db:shipping',
  figures: [
    { value: 3, label: { key: 'systems.stat.scenarios', params: { count: 3 } }, zero: false },
    { value: 1, label: { key: 'systems.stat.prepared', params: { count: 1 } }, zero: false },
    { value: 2, label: { key: 'systems.stat.verified', params: { count: 2 } }, zero: false },
    { value: 0, label: { key: 'systems.stat.down', params: { count: 0 } }, zero: true },
  ],
  sections: [
    {
      title: { key: 'systems.slice.tables' },
      slices: [
        {
          name: 'shipment',
          folds: [
            { summary: { key: 'systems.preparedBy', params: { count: 1 } }, scenarios: [{ key: 'a', name: 'Ships an order' }] },
            { summary: { key: 'systems.verifiedBy', params: { count: 2 } }, scenarios: [{ key: 'a', name: 'Ships an order' }, { key: 'c', name: 'c' }] },
          ],
        },
        {
          name: 'parcel',
          folds: [
            { summary: { key: 'systems.verifiedBy', params: { count: 1 } }, scenarios: [{ key: 'c', name: 'c' }] },
          ],
        },
      ],
    },
  ],
  links: [],
  scenariosTitle: { key: 'systems.dialog.scenarios', params: { count: 2 } },
  scenarios: [
    {
      key: 'a', name: 'Ships an order',
      roles: [
        { role: 'prepared', text: { key: 'systems.role.prepared' } },
        { role: 'verified', text: { key: 'systems.role.verified' } },
      ],
    },
    { key: 'c', name: 'c', roles: [{ role: 'verified', text: { key: 'systems.role.verified' } }] },
  ],
  empty: null,
});
  });

  it('says a partner: its operations by reads, writes and others, and leads to its API', () => {
    const detail: SystemDetail = {
      scenarios: [{ key: 'a', roles: ['prepared', 'failure'] }],
      slices: [],
      operations: { reads: [{ name: 'Read an order', scenarioKeys: ['a', 'b'] }], writes: [], other: [{ name: 'Mystery', scenarioKeys: [] }] },
      messages: [],
    };
    const sheet = systemSheetScreenOf(customers, detail, context, owedFamilies, familySaid);
    expect({ sections: sheet.sections, links: sheet.links, scenarios: sheet.scenarios }).toEqual({
  sections: [
    {
      title: { key: 'systems.slice.reads' },
      slices: [
        {
          name: 'Read an order',
          folds: [
            { summary: { key: 'systems.usedBy', params: { count: 2 } }, scenarios: [{ key: 'a', name: 'Ships an order' }, { key: 'b', name: 'Reads an order' }] },
          ],
        },
      ],
    },
    {
      title: { key: 'systems.slice.other' },
      slices: [{ name: 'Mystery', folds: [] }],
    },
  ],
  links: [{ see: 'apis', text: { key: 'systems.seeApis' } }],
  scenarios: [
    {
      key: 'a', name: 'Ships an order',
      roles: [
        { role: 'prepared', text: { key: 'systems.role.prepared' } },
        { role: 'failure', text: { key: 'systems.role.failure' } },
      ],
    },
  ],
});
  });

  it('says a system no scenario touches', () => {
    const sheet = systemSheetScreenOf(carrier, { scenarios: [], slices: [], operations: { reads: [], writes: [], other: [] }, messages: [] }, context, owedFamilies, familySaid);
    expect({ scenariosTitle: sheet.scenariosTitle, scenarios: sheet.scenarios, empty: sheet.empty }).toEqual({
  scenariosTitle: { key: 'systems.dialog.scenarios', params: { count: 0 } },
  scenarios: [],
  empty: { key: 'systems.dialog.noScenario' },
});
  });
});
