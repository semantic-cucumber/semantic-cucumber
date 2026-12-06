import { describe, expect, it } from 'vitest';
import { observationsOf } from '../../../src/model/scenario-building/observation-recording';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';

const fact = (checks: StepDeclaration['checks']): StepDeclaration => ({ checks }) as unknown as StepDeclaration;

describe('how a check of the screen is read by the report', () => {
  it('reads what appears or disappears as a change, and their absence as an absence', () => {
    expect(
      observationsOf(
        fact([
          { verb: 'appears', observes: 'Layout.toasts' },
          { verb: 'notAppears', observes: 'PaymentPage.confirm' },
          { verb: 'disappears', observes: 'PaymentPage.confirm' },
          { verb: 'notDisappears', observes: 'Layout.banner' },
        ]),
        () => false,
      ),
    ).toEqual([
      { observes: 'Layout.toasts', reading: 'change' },
      { observes: 'PaymentPage.confirm', reading: 'absence' },
      { observes: 'PaymentPage.confirm', reading: 'change' },
      { observes: 'Layout.banner', reading: 'absence' },
    ]);
  });
});

describe('how a check whose callback asserts an absence is read', () => {
  const emptied = fact([{ verb: 'changedIn', observes: 'shopStorage.keys.cart', absent: true }]);

  it('is a change of what a browser keeps: the callback runs once the key changed, on what it keeps now', () => {
    expect(observationsOf(emptied, () => true)).toEqual([{ observes: 'shopStorage.keys.cart', reading: 'change' }]);
  });

  it('stays an absence on a table, whose callback runs on a delta that may be empty', () => {
    expect(observationsOf(fact([{ verb: 'changedIn', observes: 'ordersDb.tables.orders', absent: true }]), () => false)).toEqual([{ observes: 'ordersDb.tables.orders', reading: 'absence' }]);
  });

  it('stays an absence under another verb, on what a browser keeps too', () => {
    expect(observationsOf(fact([{ verb: 'holdsIn', observes: 'shopStorage.keys.cart', absent: true }]), () => true)).toEqual([{ observes: 'shopStorage.keys.cart', reading: 'absence' }]);
  });
});
