// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../../../../src/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventsScreen } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/events/EventsScreen';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { NO_NAVIGATION } from '../../../../../../../../src/report/shell/navigation/page-link';
import { pageContextOf } from '../../../../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../../../../src/report/shell/start/take-over';

const translate = createTranslator(CATALOGS.en, 'en');

const model = {
  events: [
    { id: 'OrderPlaced', topic: 'orders', domain: 'ordering', producer: 'orders', scenarios: 2, useCases: ['Ship an order'], covered: true },
    { id: 'StockReserved', topic: 'stock', domain: 'inventory', producer: 'inventory', scenarios: 0, useCases: [], covered: false },
  ],
  actions: [{ name: 'Ship an order', eventCases: [{ kind: 'nominal', expected: true, covered: true }] }],
} as unknown as ReportModel;

function openEvents(given: ReportModel = model): ReturnType<typeof vi.fn> {
  const openEvent = vi.fn();
  document.body.innerHTML = '<div id="exploreEvents" data-screen="events" data-screen-model></div>';
  takeOverScreens(
    { events: EventsScreen as never },
    document,
    pageContextOf('en', translate as never, {}, undefined, { navigation: NO_NAVIGATION, commands: { openEvent } }),
    given,
  );
  return openEvent;
}

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.catalog-card')).map((card) => decodeURIComponent(card.dataset.event ?? ''));
const type = (text: string) => {
  const input = element('#eventText') as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(new Event('input'));
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the list of events in components', () => {
  it('shows every event, one group per producer in alphabetical order, with the count of the events found', () => {
    openEvents();

    expect(cards()).toEqual(['StockReserved', 'OrderPlaced']);
    expect(document.querySelectorAll('.catalog-domain')).toHaveLength(2);
    expect(element('#eventCount').textContent).toBe(translate('events.found', { count: 2 }));
  });

  it('keeps the events the typed text names, and says so when it names none', () => {
    openEvents();

    type('stock');
    expect(cards()).toEqual(['StockReserved']);
    type('nothing like it');
    expect(cards()).toEqual([]);
    expect(element('#eventsList .muted').textContent).toBe(translate('events.noMatch'));
  });

  it('greys an event no scenario receives, and only it', () => {
    openEvents();

    expect(Array.from(document.querySelectorAll<HTMLElement>('.catalog-card.event-card--never-received')).map((card) => card.dataset.event)).toEqual(['StockReserved']);
  });

  it('marks a use case whose every expected case is covered', () => {
    openEvents();

    expect(element('.catalog-card[data-event="OrderPlaced"] .event-checklist__item').classList.contains('event-checklist__item--covered')).toBe(true);
  });

  it('opens the sheet of an event on a click, on Enter and on Space, not on another key', () => {
    const openEvent = openEvents();
    const card = element('.catalog-card[data-event="OrderPlaced"]');

    card.click();
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

    expect(openEvent.mock.calls).toEqual([['OrderPlaced'], ['OrderPlaced'], ['OrderPlaced']]);
  });

  it('leaves on its container the list it shows, for the guard to read', () => {
    openEvents();
    type('stock');

    expect((element('#exploreEvents') as HTMLElement & { shownView?: { count: unknown } }).shownView?.count).toEqual({
      key: 'events.found',
      params: { count: 1 },
    });
  });
});

describe('a report without events', () => {
  it('keeps the head of the view and an empty list', () => {
    openEvents({ ...model, events: [] } as unknown as ReportModel);

    expect(element('#eventsList').children).toHaveLength(0);
    expect(element('#eventCount').textContent).toBe('');
  });
});
