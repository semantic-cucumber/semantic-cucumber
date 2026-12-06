import { describe, expect, it } from 'vitest';
import { scenarioColumns } from '../../../../src/entry-points/cli/run/scenario-columns';

describe('scenarios listed in columns', () => {
  it('puts each scenario’s place, then its name, aligned, without the library’s key', () => {
    expect(
      scenarioColumns(['cancel-order.feature:10|The customer cancels their order', 'refund-order.feature:7|Support refunds an order'], '    '),
    ).toEqual(['    cancel-order.feature:10   The customer cancels their order', '    refund-order.feature:7    Support refunds an order']);
  });

  it('keeps a name that holds a vertical bar whole', () => {
    expect(scenarioColumns(['a.feature:1|Read a | b'], '')).toEqual(['a.feature:1   Read a | b']);
  });
});
