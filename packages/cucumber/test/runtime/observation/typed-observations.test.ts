import { describe, expectTypeOf, it } from 'vitest';
import type { JournalObservable } from '@semantic-cucumber/system';
import { UI, type ElementHandle, type ShownObservable } from '../../../src/runtime/front/pages';
import type { CollectionVocabulary } from '../../../src/runtime/observed-values/vocabulary';

// Type-level only: the pages are declared, never resolved on a driver.
const TasksPage = UI.page({
  route: '/tasks',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Tasks',
  elements: {
    taskList: UI.components.list(UI.by.css('li'), { fields: { title: '.title', status: '.status' } }),
    loadError: UI.components.alert(UI.by.testId('load-error')),
    rows: UI.components.list(UI.by.css('tr'), { data: (element: Element) => ({ id: element.id, done: element.classList.contains('done') }) }),
    toasts: UI.components.toaster(UI.by.css('.toast'), { data: (element: Element) => ({ status: element.className }) }),
    plainToasts: UI.components.toaster(UI.by.css('.notice')),
    notice: UI.components.section(UI.by.testId('notice'), { fields: { heading: 'h2' } }),
  },
});

describe('the type of a page observations', () => {
  // Read again at each look, a state: what an element shows is never a change.
  it('gives each observable the fact its element reads', () => {
    expectTypeOf<typeof TasksPage.loadError>().toEqualTypeOf<ShownObservable<{ text: string }> & ElementHandle>();
    expectTypeOf<typeof TasksPage.rows>().toMatchTypeOf<ShownObservable<{ id: string; done: boolean }>>();
  });

  it('reads the `fields` as texts, under their keys', () => {
    expectTypeOf<typeof TasksPage.taskList>().toEqualTypeOf<ShownObservable<{ readonly title: string; readonly status: string }> & ElementHandle>();
    expectTypeOf<typeof TasksPage.notice>().toEqualTypeOf<ShownObservable<{ readonly heading: string }> & ElementHandle>();
  });

  it('also types a toaster journal and what it shows', () => {
    expectTypeOf<typeof TasksPage.toasts>().toMatchTypeOf<JournalObservable<{ status: string }>>();
    expectTypeOf<typeof TasksPage.toasts.visible>().toEqualTypeOf<ShownObservable<{ status: string }>>();
    expectTypeOf<typeof TasksPage.plainToasts.visible>().toEqualTypeOf<ShownObservable<{ text: string }>>();
  });
});

describe('should.contain typed by the observation', () => {
  type Contain<Element> = CollectionVocabulary<Element>['contain'];

  it('accepts a subset of the observed fields', () => {
    expectTypeOf<Contain<{ title: string; status: string }>>().toBeCallableWith({ title: 'Write' });
  });

  it('refuses a field the observation does not hold', () => {
    // @ts-expect-error — `titel` is not a field of the observed rows.
    expectTypeOf<Contain<{ title: string; status: string }>>().toBeCallableWith({ titel: 'Write' });
  });

  it('refuses a value of the wrong type', () => {
    // @ts-expect-error — `status` is a string.
    expectTypeOf<Contain<{ title: string; status: string }>>().toBeCallableWith({ status: 3 });
  });

  it('accepts a phrase string for a field with literal values', () => {
    const fromPhrase: string = 'PLACED';
    expectTypeOf<Contain<{ status: 'PLACED' | 'CONFIRMED' }>>().toBeCallableWith({ status: fromPhrase });
  });

  it('lets an untyped field expect any value', () => {
    type Event = { type: string; payload: Record<string, unknown> };
    const payload: Record<string, unknown> = { sku: 'SKU-1', quantities: [1] };
    expectTypeOf<Contain<Event>>().toBeCallableWith({ type: 'StockUpdated', payload });
  });

  it('lets an untyped observation expect any field', () => {
    expectTypeOf<Contain<unknown>>().toBeCallableWith({ anything: 1 });
  });
});
