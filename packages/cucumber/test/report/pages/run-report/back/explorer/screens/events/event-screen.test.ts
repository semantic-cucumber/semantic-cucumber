import { describe, expect, it } from 'vitest';
import { eventCardsOf, eventSheetOf, eventSheetScreenOf, offersEventsView, type EventReading, type NamedScenarioReading, type UseCaseOfEventReading } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/events/event-view';

const event = (over: Partial<EventReading> & Pick<EventReading, 'id'>): EventReading => ({
  topic: 'setup',
  domain: 'shipping',
  scenarios: 1,
  useCases: [],
  covered: true,
  ...over,
});

const attached = event({ id: 'CarrierAssigned', producer: 'shipping', scenarios: 3, useCases: ['Assign a carrier', 'Notify the owner'] });
const detached = event({ id: 'CarrierUnassigned', producer: 'shipping', topic: 'teardown', scenarios: 0, covered: false, useCases: ['Unassign a carrier'] });
const pinged = event({ id: 'Pinged', topic: 'health', scenarios: 1, useCases: [] });
const events = [attached, detached, pinged];

const useCases: UseCaseOfEventReading[] = [
  {
    name: 'Assign a carrier',
    eventCases: [
      { kind: 'nominal', expected: true, covered: true, scenarios: 2 },
      { kind: 'inputDown', expected: true, covered: true, scenarios: 1 },
      { kind: 'eventRejected', expected: false, covered: false, scenarios: 0 },
    ],
  },
  { name: 'Notify the owner', eventCases: [{ kind: 'nominal', expected: true, covered: false, scenarios: 0 }] },
  { name: 'Unassign a carrier', eventCases: [] },
];

const scenario = (over: Partial<NamedScenarioReading> & Pick<NamedScenarioReading, 'key'>): NamedScenarioReading => ({ events: ['CarrierAssigned'], failures: [], ...over });

const scenarios: NamedScenarioReading[] = [
  scenario({
    key: 'attach:9',
    label: 'assigns when the order api is down',
    case: 'inputDown',
    failures: [
      { system: 'orderApi', family: 'partner' },
      { system: 'mail:outbox', family: 'mail' },
    ],
  }),
  scenario({ key: 'attach:3', scenario: 'Assigns a carrier', case: 'nominal' }),
  scenario({ key: 'attach:12', label: 'Ignores a duplicate', case: 'ignored' }),
  scenario({ key: 'attach:20', events: ['CarrierAssigned'], case: null }),
  scenario({ key: 'detach:1', events: ['CarrierUnassigned'], case: 'nominal' }),
];

describe('the Events view is offered', () => {
  it('is offered as soon as the project declares an event', () => {
    expect([offersEventsView(events), offersEventsView([]), offersEventsView(undefined)]).toEqual([true, false, false]);
  });
});

describe('the cards of the Events view', () => {
  it('counts the events the filter keeps', () => {
    expect([eventCardsOf(events, useCases, '').found, eventCardsOf(events, useCases, 'teardown').found, eventCardsOf(events, useCases, 'nothing').found]).toEqual([3, 1, 0]);
  });

  it('draws each event with its figure, its badges and its use cases, grouped by producer', () => {
    expect(eventCardsOf(events, useCases, '').groups).toEqual([
      {
        events: [
          {
            id: 'CarrierAssigned',
            neverReceived: false,
            noUseCase: false,
            scenarios: 3,
            topic: 'setup',
            useCases: [
              { complete: true, covered: 2, expected: 2, name: 'Assign a carrier' },
              { complete: false, covered: 0, expected: 1, name: 'Notify the owner' },
            ],
          },
          {
            id: 'CarrierUnassigned',
            neverReceived: true,
            noUseCase: false,
            topic: 'teardown',
            useCases: [{ complete: false, covered: 0, expected: 0, name: 'Unassign a carrier' }],
          },
        ],
        producer: 'shipping',
      },
      { events: [{ id: 'Pinged', neverReceived: false, noUseCase: true, scenarios: 1, topic: 'health', useCases: [] }] },
    ]);
  });
});

describe('the sheet of an event', () => {
  it('sums the expected cases its use cases cover', () => {
    const sheet = eventSheetOf(attached, useCases, scenarios);
    expect({ coveredCases: sheet.coveredCases, expectedCases: sheet.expectedCases, useCases: sheet.useCases }).toEqual({
      coveredCases: 2,
      expectedCases: 3,
      useCases: [
        { complete: true, covered: 2, expected: 2, name: 'Assign a carrier' },
        { complete: false, covered: 0, expected: 1, name: 'Notify the owner' },
      ],
    });
  });

  it('names each scenario receiving it, with what it puts down, else its case', () => {
    expect(eventSheetOf(attached, useCases, scenarios).receivers).toEqual([
      { key: 'attach:3', name: 'Assigns a carrier', trial: { case: 'nominal' } },
      { key: 'attach:9', name: 'assigns when the order api is down', trial: { down: ['orderApi', 'mail:outbox'] } },
      { key: 'attach:12', name: 'Ignores a duplicate', trial: { case: 'ignored' } },
      { key: 'attach:20' },
    ]);
  });

  it('names by its key a receiver the model lacks', () => {
    const lacking = [{ key: 'gone:4', events: ['CarrierUnassigned'], case: 'nominal', failures: [] }];
    expect(eventSheetOf(detached, useCases, lacking).receivers).toEqual([{ key: 'gone:4', trial: { case: 'nominal' } }]);
  });
});

describe('an event of a model from before the use cases of events', () => {
  const older = { id: 'StockLevelsUpdated', topic: 'stock', domain: 'inventory', scenarios: 8, covered: true } as unknown as EventReading;

  it('draws its card as triggering no use case', () => {
    expect(eventCardsOf([older], useCases, '').groups).toEqual([
      { events: [{ id: 'StockLevelsUpdated', topic: 'stock', neverReceived: false, scenarios: 8, noUseCase: true, useCases: [] }] },
    ]);
  });

  it('opens its sheet with no use case and no case', () => {
    const sheet = eventSheetOf(older, useCases, []);
    expect({ coveredCases: sheet.coveredCases, expectedCases: sheet.expectedCases, useCases: sheet.useCases }).toEqual({ coveredCases: 0, expectedCases: 0, useCases: [] });
  });
});

describe('an event that goes out on a named bus', () => {
  const audited = event({ id: 'AuditRequested', topic: 'audits', bus: 'audit' });

  it('says its bus with its topic, on its card and on its sheet', () => {
    const [card] = eventCardsOf([audited], [], '').groups[0]!.events;
    const sheet = eventSheetScreenOf(audited, [], [], () => '');

    expect(card).toMatchObject({ topic: 'audits', bus: 'audit' });
    expect(sheet.meta).toEqual({ key: 'events.busTopic', params: { bus: 'audit', topic: 'audits' } });
  });

  it('is found by the name of its bus', () => {
    expect(eventCardsOf([...events, audited], [], 'audit').found).toBe(1);
  });
});
