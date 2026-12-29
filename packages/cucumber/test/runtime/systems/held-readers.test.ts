import { describe, expect, it } from 'vitest';
import { offeredHeldSystems, offerHeldSystemsReader } from '../../../src/runtime/systems/held-readers';

describe('what the copies of the library that loaded the steps hold', () => {
  it('unites what each one reads of its own views, those with none saying nothing', () => {
    offerHeldSystemsReader(() => ({ views: [{ system: 'db:orders' }], phrases: [] }));
    offerHeldSystemsReader(() => undefined);
    offerHeldSystemsReader(() => ({ views: [{ system: 'db:invoices' }], phrases: [] }));

    expect(offeredHeldSystems()?.views.map((view) => view.system)).toEqual(['db:orders', 'db:invoices']);
  });
});
