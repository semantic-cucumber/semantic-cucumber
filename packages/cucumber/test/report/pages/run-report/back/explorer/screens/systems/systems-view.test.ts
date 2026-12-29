import { Window } from '../../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const database = { system: 'db:shipping', family: 'database' };
const partner = { system: 'customers:profiles', family: 'partner' };

const scenario = (line: number, name: string, parts: Record<string, unknown>) => ({
  scenario: name,
  key: `x.feature:${line}|${name}`,
  label: name,
  feature: 'features/x.feature',
  domain: 'order',
  line,
  actors: [],
  roles: [],
  actions: [],
  events: [],
  emittedEvents: [],
  outcomes: [],
  inputs: [],
  effects: [],
  stateChanges: [],
  absences: [],
  semanticSteps: 1,
  steps: 1,
  gherkin: [],
  ...parts,
});

const scenarios = [
  scenario(1, 'Open an order', {
    inputs: [
      { ...database, ops: ['shippingDb'], failing: false },
      { ...partner, ops: ['Read an order', 'Grant an access'], kinds: { 'Read an order': 'query', 'Grant an access': 'command' }, failing: true, downOps: ['Read an order', 'Grant an access'] },
    ],
    stateChanges: [{ ...database, label: 'shipment.created', key: 'db:shipping.shipment.created' }],
  }),
  scenario(2, 'Mail a report', { effects: [{ system: 'mail:outbox', family: 'mail', label: 'Send a report' }] }),
];

const execution = {
  summary: { passed: 2, failed: 0, pending: 0, skipped: 0, other: 0, total: 2, variants: 0, durationMs: 1 },
  byScenario: {
    [scenarios[1]?.key as string]: {
      status: 'passed',
      seededStates: [{ system: 'db:order_events.source / x', systemKey: 'db:order_events.source', change: { kind: 'moved' }, samples: [] }],
    },
  },
};

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

async function systemsView(overrides: Record<string, unknown> = {}) {
  const window = new Window({ url: 'http://localhost/report.html#tab=explorer&explore=systems' });
  windows.push(window);
  (window as unknown as { fetch: unknown }).fetch = () => new Promise(() => undefined);
  const model = {
    ...buildReportModel(result),
    scenarios,
    systems: [
      { name: 'customers:profiles', family: 'partner', observed: true },
      { name: 'carrier:tracking-api', family: 'partner', observed: false },
    ],
    apis: [{ system: 'customers:profiles', backend: 'customers', view: 'profiles', variable: 'profiles', family: 'partner', endpoints: [] }],
    execution,
    ...overrides,
  };
  window.document.write(renderFromModel({ ...model, scenariosWithOneAct: model.scenarios } as never));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const cards = () => [...document.querySelectorAll('#systemCards .system-card')];
  const cardNamed = (name: string) => cards().find((card) => card.querySelector('h4')?.textContent === name);
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  return { window, document, cards, cardNamed, clean };
}

describe('the Systems view of the Explorer', () => {
  it('groups the cards as Data, External APIs, Messages', async () => {
    const { document } = await systemsView();

    expect([...document.querySelectorAll('#systemCards .catalog-domain h2')].map((title) => title.textContent)).toEqual(['Data', 'External APIs', 'Messages']);
  });

  it('gives each card its figures: scenarios, prepared, verified, down', async () => {
    const { cardNamed, clean } = await systemsView();

    expect(clean(cardNamed('db:shipping')?.querySelector('.system-card__stats')?.textContent)).toBe('1scenario1prepared1verified0down');
    expect(clean(cardNamed('customers:profiles')?.querySelector('.system-card__stats')?.textContent)).toBe('1scenario0prepared0verified1down');
  });

  it('says a partner whose failure is simulated, and one whose failure never is; nothing for a database', async () => {
    const { cardNamed } = await systemsView();

    expect(cardNamed('customers:profiles')?.querySelector('.system-card__badge--failure-met')?.textContent).toBe('failure simulated');
    expect(cardNamed('db:shipping')?.querySelector('.system-card__badge--failure-met, .system-card__badge--failure-never')).toBeNull();
  });

  it('owes a mail box a failure as a partner, and tells apart a failure posed the act never met (d27)', async () => {
    const posed = scenario(3, 'Pay while the carrier is down', { inputs: [{ system: 'carrier:labels', family: 'partner', ops: ['Print a label'], failing: true }], failures: [{ system: 'carrier:labels', family: 'partner', outage: 'missed' }] });
    const { cardNamed } = await systemsView({ scenarios: [...scenarios, posed] });

    expect(cardNamed('mail:outbox')?.querySelector('.system-card__badge--failure-never')?.textContent).toBe('failure never simulated');
    expect(cardNamed('carrier:labels')?.querySelector('.system-card__badge--failure-missed')?.textContent).toBe('failure posed, never met');
  });

  it('shows a database only the run knows, and an icon on every card', async () => {
    const { cardNamed, cards } = await systemsView();

    expect(cardNamed('db:order_events')?.querySelector('.system-card__stats')?.textContent?.replace(/\s+/g, '')).toContain('1prepared');
    expect(cards().every((card) => card.querySelector('.system-card__icon svg') !== null)).toBe(true);
  });

  it('warns on a third party written to by no scenario, and on that one only', async () => {
    const { cards } = await systemsView();

    expect(cards().filter((card) => card.querySelector('.system-card__badge--never-observed') !== null).map((card) => card.querySelector('h4')?.textContent)).toEqual(['carrier:tracking-api']);
  });

  it('filters by free text and by nature', async () => {
    const { window, document, cards } = await systemsView();
    const text = document.getElementById('systemText') as unknown as HTMLInputElement;
    text.value = 'shipping';
    text.dispatchEvent(new window.Event('input') as unknown as Event);
    expect(cards().map((card) => card.querySelector('h4')?.textContent)).toEqual(['db:shipping']);

    text.value = '';
    const nature = document.getElementById('systemNature') as unknown as HTMLSelectElement;
    nature.value = 'mail';
    nature.dispatchEvent(new window.Event('change') as unknown as Event);
    expect(cards().map((card) => card.querySelector('h4')?.textContent)).toEqual(['mail:outbox']);
  });

  it('is hidden on a front corpus: no tab, no panel', async () => {
    const { document } = await systemsView({ pages: [{ kind: 'page', route: '/home', name: 'Home' }] });

    expect(document.querySelector('#exploreSwitch [data-view="systems"]')?.hasAttribute('hidden')).toBe(true);
    expect(document.getElementById('exploreSystems')?.hasAttribute('hidden')).toBe(true);
    expect(document.getElementById('systemCards')?.children.length).toBe(0);
  });
});

describe('the dialog of a system', () => {
  const open = async (name: string) => {
    const view = await systemsView();
    (view.cardNamed(name) as unknown as HTMLElement).click();
    const dialog = view.document.getElementById('systemDlg') as unknown as HTMLDialogElement;
    return { ...view, dialog, body: view.clean(view.document.getElementById('systemDlgBody')?.textContent) };
  };

  it('lists the scenarios touching the system with their roles', async () => {
    const { body, dialog } = await open('customers:profiles');

    expect(dialog.hasAttribute('open')).toBe(true);
    expect(body).toContain('1 scenario touches it');
    expect(body).toContain('Open an ordersimulated failure');
  });

  it('splits a partner into reads, writes and other operations', async () => {
    const { body } = await open('customers:profiles');

    expect(body).toMatch(/Reads.*Read an order.*Writes.*Grant an access/);
  });

  it('lists the tables of a database with who prepares and verifies them', async () => {
    const { body } = await open('db:shipping');

    expect(body).toContain('Tables');
    expect(body).toContain('shipment');
    expect(body).toContain('verified by 1 scenario');
  });

  it('puts the slices before the scenarios: a few tables sum up a system, its scenarios can be dozens', async () => {
    const { document } = await open('db:shipping');

    expect([...document.querySelectorAll('#systemDlgBody .system-sheet__heading')].map((heading) => heading.textContent)).toEqual(['Tables', '1 scenario touches it']);
  });

  it('lists the tables a run reveals on a database the analysis does not link', async () => {
    const { body } = await open('db:order_events');

    expect(body).toContain('source');
    expect(body).toContain('prepared by 1 scenario');
  });

  it('lists the messages a mail system sends', async () => {
    const { body } = await open('mail:outbox');

    expect(body).toContain('Send a report');
  });

  it('offers a link to the APIs when that tab covers the system, and not otherwise', async () => {
    expect((await open('customers:profiles')).document.querySelector('#systemDlgBody [data-see="apis"]')).not.toBeNull();
    expect((await open('mail:outbox')).document.querySelector('#systemDlgBody [data-see]')).toBeNull();
  });

  it('opens the scenario view from a scenario, once asked from the trail', async () => {
    const { document, window } = await open('customers:profiles');
    (document.querySelector('#systemDlgBody .system-sheet__scenario') as unknown as HTMLElement).click();
    (document.querySelector('#systemDlg .trail-leave') as unknown as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect(window.location.hash).toContain('explore=scenario');
    expect(decodeURIComponent(window.location.hash)).toContain('scenario=x.feature:1');
  });
});
