import { describe, expect, it } from 'vitest';
import { actsOf, gesturesBesideAUseCase } from '../../src/model/acts';

const performs = (text: string, useCase: string) => ({ text, role: 'action', operation: 'ActorPerforms', performs: useCase });
const gestures = (text: string) => ({ text, role: 'action', operation: 'ActorPerforms' });
const event = (text: string) => ({ text, role: 'action', operation: 'MessageReceived' });
const front = { front: true };
const textsOf = (gherkin: object[]) => actsOf({ gherkin: gherkin as never }, front).map((step) => (step as { text: string }).text);

describe('the acts of a front scenario', () => {
  it('counts the gestures a When plays beside a use case, after it or before it', () => {
    expect([
      textsOf([performs('browses the orders', 'browse'), gestures('removes a wishlist item')]),
      textsOf([gestures('opens the menu'), performs('adds a wishlist item', 'add')]),
    ]).toEqual([
      ['browses the orders', 'removes a wishlist item'],
      ['opens the menu', 'adds a wishlist item'],
    ]);
  });

  it('counts no act in gestures alone, an interaction limited to the screen', () => {
    expect(textsOf([gestures('opens the catalog'), gestures('switches to the grid')])).toEqual([]);
  });

  it('counts no act in the gestures that open the page an event then reaches', () => {
    expect(textsOf([gestures('opens the order'), event('the parcel ships')])).toEqual(['the parcel ships']);
  });

  it('counts on a back every actor that performs, a use case or a raw request', () => {
    expect(actsOf({ gherkin: [performs('orders', 'order'), gestures('calls the route')] as never }).length).toBe(2);
  });
});

describe('the steps written as gestures', () => {
  const interaction = (text: string) => ({ text, role: 'action', operation: 'ActorInteractsWithUI' });

  it('counts no act alone on a front, and one beside a use case', () => {
    expect([textsOf([interaction('opens the catalog')]), textsOf([interaction('opens the menu'), performs('adds a wishlist item', 'add')])]).toEqual([
      [],
      ['opens the menu', 'adds a wishlist item'],
    ]);
  });

  it('is the step to rewrite beside a use case', () => {
    const gherkin = [performs('browses the orders', 'browse'), interaction('removes a wishlist item')];

    expect(gesturesBesideAUseCase({ gherkin }, front)?.text).toBe('removes a wishlist item');
  });
});
