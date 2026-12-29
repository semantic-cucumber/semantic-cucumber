import { describe, expect, it } from 'vitest';

import { unmockedQueriesOwedBy } from '../../../../../../src/model/judgements/project/run/gaps/unmocked-gap';

const readProduct = { operation: 'catalog:products:readProduct' };

describe('the queries a scenario is reproached with calling without a mock', () => {
  it('are those its act called and no mock answered, whether it passed or failed', () => {
    expect(unmockedQueriesOwedBy({ unmockedQueries: [readProduct] })).toEqual(['catalog:products:readProduct']);
  });

  it('are none for a scenario an event triggers, another handler may have made the call', () => {
    expect(unmockedQueriesOwedBy({ unmockedQueries: [readProduct], receivedEvents: [{ id: 'order.confirmed' }] })).toEqual([]);
  });

  it('are none without a run, nor for a run that saw no such call', () => {
    expect(unmockedQueriesOwedBy(undefined)).toEqual([]);
    expect(unmockedQueriesOwedBy({})).toEqual([]);
  });
});
