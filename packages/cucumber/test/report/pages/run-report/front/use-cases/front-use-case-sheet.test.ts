import { describe, expect, it } from 'vitest';
import type { ActionEntry } from '../../../../../../src/model/judgements/project/model';
import { frontUseCaseSheetOf, isOfTheScreen } from '../../../../../../src/report/pages/run-report/front/use-cases/front-use-case-sheet';
import { runKeyOf } from '../../../../../../src/vocabulary/scenario-identity';

const played = (scenario: string) => ({ feature: 'features/orders/cancel.feature', scenario, key: `orders/cancel.feature:1|${scenario}` });

const cancelOrder = {
  name: 'Cancel an order',
  constant: 'cancelOrder',
  domain: 'orders',
  branches: [
    { actor: 'customer', played: [played('A customer cancels an order'), played('orders is down')] },
    { actor: 'visitor', played: [played('A customer cancels an order')] },
  ],
  rights: [],
  contexts: [],
  effects: [],
  cases: [],
  uiCases: [{ kind: 'nominal', expected: true, covered: true, written: true, proof: 'proven', scenarios: 1 }],
  dependencies: [],
  openedPages: ['OrderPage', 'UnknownPage'],
} as unknown as ActionEntry;

const playing = (scenario: string) => ({ ...played(scenario), actions: ['Cancel an order'] });
const model = {
  actions: [cancelOrder],
  pages: [{ variable: 'OrderPage', route: '/orders/:orderId' }],
  // The reaction to an event is played by no actor, so by no branch: the sheet lists it with the others.
  scenarios: [playing('A customer cancels an order'), playing('orders is down'), playing('The order is cancelled by the shop'), { ...played('Another use case'), actions: ['Hide an order'] }],
};

describe('the sheet of a use case of the screen', () => {
  it('tells a use case of the screen from one called by a request', () => {
    expect([isOfTheScreen(cancelOrder), isOfTheScreen({ ...cancelOrder, uiCases: undefined } as ActionEntry)]).toEqual([true, false]);
  });

  it('starts on the route of each page its execs open, a page without a declaration by its name', () => {
    expect(frontUseCaseSheetOf(cancelOrder, model).startsOn).toEqual({ key: 'front.useCase.startsOn', params: { pages: { list: ['/orders/:orderId', 'UnknownPage'], as: 'comma' } } });
  });

  it('names each scenario that plays it once, to open it among the scenarios', () => {
    expect(frontUseCaseSheetOf(cancelOrder, model).played).toEqual([
      { key: runKeyOf(played('A customer cancels an order')), scenario: 'A customer cancels an order' },
      { key: runKeyOf(played('orders is down')), scenario: 'orders is down' },
      { key: runKeyOf(played('The order is cancelled by the shop')), scenario: 'The order is cancelled by the shop' },
    ]);
  });

  it('keeps the cases and figures of the common sheet, without its constant nor its contexts', () => {
    const sheet = frontUseCaseSheetOf(cancelOrder, model);

    expect(sheet.cases.map((row) => row.label)).toEqual([{ key: 'case.nominal' }]);
    expect(sheet).not.toHaveProperty('meta');
    expect(sheet).not.toHaveProperty('contexts');
  });
});
