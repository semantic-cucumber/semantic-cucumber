import { describe, expect, it } from 'vitest';
import { mergeHeldSystems, type HeldSystems } from '../../../../src/model/facts/run/held-systems';

function heldOn(system: string, extra: HeldSystems['views'] = []): HeldSystems {
  return {
    views: [{ system, family: 'database' }, ...extra],
    phrases: [{ phrase: 'the order is kept', operation: 'Fact', facets: [], checks: [{ verb: 'createdIn', targets: [{ system, slice: 'lines' }] }] }],
  };
}

describe('the systems held by the stacks of a matrix', () => {
  it('counts once what every stack holds', () => {
    expect(mergeHeldSystems([heldOn('db:orders'), heldOn('db:orders')])).toEqual(heldOn('db:orders'));
  });

  it('keeps what only one stack holds', () => {
    const merged = mergeHeldSystems([heldOn('db:orders'), heldOn('db:archive', [{ system: 'bus:orders', family: 'event' }])]);

    expect(merged?.views.map((view) => view.system)).toEqual(['db:orders', 'db:archive', 'bus:orders']);
    expect(merged?.phrases[0]?.checks[0]?.targets.map((target) => target.system)).toEqual(['db:orders', 'db:archive']);
  });

  it('leaves aside a stack whose run says nothing', () => {
    expect(mergeHeldSystems([undefined, heldOn('db:orders')])).toEqual(heldOn('db:orders'));
    expect(mergeHeldSystems([undefined])).toBeUndefined();
  });
});
