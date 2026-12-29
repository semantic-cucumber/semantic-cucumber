import { Window } from '../../../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../../../../src/model/check';
import { buildReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';

const result = { models: [], actions: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

const checklist = (nominal: number, dependencyDown: number, ignored = 0) => [
  { kind: 'nominal', expected: true, covered: nominal > 0, scenarios: nominal },
  { kind: 'inputDown', expected: true, covered: dependencyDown > 0, scenarios: dependencyDown },
  ...(ignored > 0 ? [{ kind: 'ignored', expected: false, covered: true, scenarios: ignored }] : []),
];

const events = [
  { id: 'WarehouseAttachedEvent', topic: 'setup', domain: '—', producer: 'inventory', scenarios: 3, reactions: [], useCases: ['Sync the warehouse'], covered: true },
  { id: 'WarehouseDetachedEvent', topic: 'setup', domain: '—', producer: 'inventory', scenarios: 2, reactions: [], useCases: ['Release the warehouse', 'Forget the products'], covered: true },
  { id: 'ProductChangedEvent', topic: 'setup', domain: '—', scenarios: 0, reactions: [], useCases: ['Store the stock level'], covered: false },
];

const useCase = (name: string, domain: string, eventCases: unknown[]) => ({
  name,
  constant: null,
  domain,
  branches: [],
  rights: [],
  contexts: [],
  effects: [],
  cases: [],
  eventCases,
  dependencies: [],
});

const useCases = [
  useCase('Sync the warehouse', 'warehouseSync', checklist(1, 2)),
  useCase('Release the warehouse', 'warehouseSync', checklist(1, 0, 1)),
  useCase('Forget the products', 'warehouseSync', checklist(0, 0)),
  useCase('Store the stock level', 'stockLevels', checklist(0, 0)),
];

const windows: Window[] = [];
afterEach(async () => {
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

const scenario = (line: number, name: string, parts: Record<string, unknown>) => ({
  scenario: name,
  key: `warehouse.feature:${line}|${name}`,
  label: name,
  feature: 'features/warehouse.feature',
  domain: 'warehouseSync',
  line,
  actors: [],
  roles: [],
  actions: [],
  events: ['WarehouseAttachedEvent'],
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

const bookPickup = { system: 'carrier', family: 'partner', label: 'Book a pickup at a warehouse', op: 'bookPickup' };
const scenarios = [
  scenario(1, 'Products are synchronized', { case: 'nominal', effects: [bookPickup] }),
  scenario(2, 'Nothing syncs when the order lookup fails', { case: 'inputDown', inputs: [{ system: 'orderApi', family: 'partner', ops: [], failing: true }], effects: [bookPickup] }),
];

const execution = {
  summary: { passed: 2, failed: 0, pending: 0, skipped: 0, other: 0, total: 2, variants: 0, durationMs: 1 },
  byScenario: {
    [scenarios[0]?.key as string]: {
      status: 'passed',
      receivedEvents: [{ id: 'WarehouseAttachedEvent', samples: ['{"warehouseId":"w1"}', '{"warehouseId":"w1-again"}'] }],
      observedEffects: [{ system: 'carrier:bookPickup', systemKey: 'carrier', change: { kind: 'entries', count: 1 }, samples: ['{"carrier":"c1"}'] }],
    },
  },
};

async function eventsView(declared: readonly unknown[] = events) {
  const window = new Window({ url: 'http://localhost/report.html#tab=explorer&explore=events' });
  windows.push(window);
  (window as unknown as { fetch: unknown }).fetch = () => new Promise(() => undefined);
  window.document.write(renderFromModel({ ...buildReportModel(result), actions: useCases, events: declared, scenarios, scenariosWithOneAct: scenarios, execution } as never));
  await window.happyDOM.waitUntilComplete();
  const document = window.document;
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const cardNamed = (id: string) => [...document.querySelectorAll('#eventsList .event-card')].find((card) => card.querySelector('h4')?.textContent === id);
  return { window, document, clean, cardNamed };
}

describe('the Messages view of the Explorer', () => {
  it('groups the cards by the producer that declares them, those an action declares last', async () => {
    const { document, clean } = await eventsView();

    expect([...document.querySelectorAll('#eventsList .catalog-domain h2')].map((title) => clean(title.textContent))).toEqual([
      'inventory',
      'No declared producer',
    ]);
  });

  it('counts on each card its scenarios and lists the use cases it triggers, each with its expected cases covered', async () => {
    const { cardNamed, clean } = await eventsView();

    const card = cardNamed('WarehouseDetachedEvent');
    expect(clean(card?.querySelector('.catalog-card__figure')?.textContent)).toBe('2scenarios');
    expect([...(card?.querySelectorAll('.event-checklist li') ?? [])].map((item) => clean(item.textContent))).toEqual([
      'Release the warehouse1 / 2',
      'Forget the products0 / 2',
    ]);
    expect([...(cardNamed('WarehouseAttachedEvent')?.querySelectorAll('.event-checklist__item--covered') ?? [])].map((item) => clean(item.textContent))).toEqual([
      'Sync the warehouse2 / 2',
    ]);
  });

  it('says on a card that no use case is declared for its message', async () => {
    const { cardNamed, clean } = await eventsView([{ ...events[0], useCases: [] }]);

    expect(clean(cardNamed('WarehouseAttachedEvent')?.querySelector('.badges')?.textContent)).toBe('no use case declared');
    expect(clean(cardNamed('WarehouseAttachedEvent')?.querySelector('.event-checklist')?.textContent)).toBe('');
  });

  it('dims a message no scenario receives, and says so', async () => {
    const { cardNamed, clean } = await eventsView();

    const card = cardNamed('ProductChangedEvent');
    expect(card?.classList.contains('event-card--never-received')).toBe(true);
    expect(clean(card?.querySelector('.badges')?.textContent)).toBe('never received');
  });

  it('narrows the cards to those matching the text filter', async () => {
    const { window, document } = await eventsView();

    const input = document.getElementById('eventText') as unknown as { value: string; dispatchEvent: (event: unknown) => void };
    input.value = 'detached';
    input.dispatchEvent(new window.Event('input'));

    expect([...document.querySelectorAll('#eventsList .event-card h4')].map((title) => title.textContent)).toEqual(['WarehouseDetachedEvent']);
    expect(document.getElementById('eventCount')?.textContent).toBe('1 message');
  });

  it('hides the tab when the project declares no message', async () => {
    const { document } = await eventsView([]);

    expect((document.querySelector('#exploreSwitch [data-view="events"]') as unknown as { hidden: boolean }).hidden).toBe(true);
    expect((document.getElementById('exploreEvents') as unknown as { hidden: boolean }).hidden).toBe(true);
  });

  it('opens a sheet on a click: the cases of the use cases it triggers, then its scenarios to pick, each named with its case', async () => {
    const { document, cardNamed, clean } = await eventsView();

    (cardNamed('WarehouseAttachedEvent') as unknown as { click: () => void }).click();

    const body = document.getElementById('eventDlgBody');
    expect([...(body?.querySelectorAll('.event-checklist li') ?? [])].map((item) => clean(item.textContent))).toEqual(['Sync the warehouse2 / 2']);
    expect([...(body?.querySelectorAll('#eventScenario option') ?? [])].map((option) => clean(option.textContent))).toEqual([
      'Products are synchronized — nominal',
      'Nothing syncs when the order lookup fails — orderApi down',
    ]);
  });

  it('shows the Box of the scenario picked, the first one at once', async () => {
    const { window, document, cardNamed } = await eventsView();

    (cardNamed('WarehouseAttachedEvent') as unknown as { click: () => void }).click();
    const first = document.querySelector('#eventDlgBody #usecaseBox')?.textContent ?? '';
    const picker = document.getElementById('eventScenario') as HTMLSelectElement | null;
    if (picker) picker.selectedIndex = 1;
    picker?.dispatchEvent(new window.Event('change', { bubbles: true }) as unknown as Event);
    const second = document.querySelector('#eventDlgBody #usecaseBox')?.textContent ?? '';

    expect(first).toContain('Products are synchronized');
    expect(second).toContain('Nothing syncs when the order lookup fails');
  });

  it('gives the Box back to the explorer once the sheet is closed', async () => {
    const { document, cardNamed } = await eventsView();

    (cardNamed('WarehouseAttachedEvent') as unknown as { click: () => void }).click();
    (document.getElementById('eventDlg') as unknown as { close: () => void }).close();

    expect(document.querySelector('#exploreScenario #usecaseBox')).not.toBeNull();
  });

  it('heads the sheet with the producer, the message and its topic, then its figures', async () => {
    const { document, cardNamed, clean } = await eventsView();

    (cardNamed('WarehouseAttachedEvent') as unknown as { click: () => void }).click();

    expect(clean(document.getElementById('eventDlgEyebrow')?.textContent)).toBe('Message · inventory');
    expect(clean(document.getElementById('eventDlgTitle')?.textContent)).toBe('WarehouseAttachedEvent');
    expect(clean(document.getElementById('eventDlgMeta')?.textContent)).toMatch(/^topic /);
    expect([...document.querySelectorAll('#eventDlgBody .sheet-figures > div')].map((figure) => clean(figure.textContent))).toEqual([
      '2scenarios receive it',
      '2 / 2expected cases covered',
    ]);
  });

  it('opens the sheet from the keyboard as from a click', async () => {
    const { window, document, cardNamed } = await eventsView();

    cardNamed('WarehouseAttachedEvent')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(document.getElementById('eventDlgTitle')?.textContent).toBe('WarehouseAttachedEvent');
  });
});
