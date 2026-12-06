import { describe, expect, it } from 'vitest';
import { KeptNow } from '@semantic-cucumber/system/internal';
import { changeOf } from '../../../src/runtime/observation/effect-change';
import { departuresOf } from '../../../src/runtime/fact-checks/screen-occurrences';

describe('what changed, said of an effect', () => {
  it('counts the entries a journal or a state received', () => {
    expect(changeOf(['a', 'b'])).toEqual({ kind: 'entries', count: 2 });
  });

  // history.feature: hiding an order takes its line off the list. Counted as an entry, the line gone read as a line come.
  it('counts the occurrences gone from the screen as removals, not as entries', async () => {
    let shown: readonly unknown[] = [{ id: 'o-1002' }, { id: 'o-1001' }];
    const orders = { name: 'OrdersPage.orders', readsPresent: true, mark: async () => shown, since: async () => shown };
    const gone = departuresOf(orders as never) as unknown as { mark(): Promise<readonly unknown[]>; since(start: readonly unknown[]): Promise<readonly unknown[]> };
    const start = await gone.mark();
    shown = [{ id: 'o-1002' }];

    expect(changeOf(await gone.since(start))).toEqual({ kind: 'state', created: 0, updated: 0, removed: 1 });
  });

  it('says the net count of a fingerprint that moved, or that its content changed at a constant count', () => {
    expect(changeOf({ countChange: -1, rows: [] })).toEqual({ kind: 'countChange', delta: -1 });
    expect(changeOf({ countChange: 0, rows: [] })).toEqual({ kind: 'contentChanged' });
  });

  // A key of the browser read at present gives its value, not a change: an emptied cart is no « 0 entries ».
  it('says what a storage read at present keeps now, an emptied list included', () => {
    expect(changeOf(new KeptNow([]))).toEqual({ kind: 'keptNow', count: 0 });
    expect(changeOf(new KeptNow([{ sku: 'desk-lamp' }]))).toEqual({ kind: 'keptNow', count: 1 });
    expect(changeOf(new KeptNow('dark'))).toEqual({ kind: 'keptNow' });
  });

  it('says a key the browser no longer keeps', () => {
    expect(changeOf(new KeptNow(undefined))).toEqual({ kind: 'noLongerKept' });
  });
});
