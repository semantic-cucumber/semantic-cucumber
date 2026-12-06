import { beforeEach, describe, expect, it } from 'vitest';
import { loggedRunsOf } from '../../../src/entry-points/formatters/collected-runs';
import { unmockedQueriesLog } from '../../../src/runtime/observation/closing/unmocked-queries-log';
import { executionLog } from '../../../src/runtime/observation/execution-log';

const placed = { feature: 'features/orders/place.feature', line: 3, scenario: 'An order is placed' };
const readProduct = { operation: 'catalog:products:readProduct', method: 'GET', path: '/products/mug-old', count: 1, samples: [] };

beforeEach(() => {
  executionLog.reset();
  unmockedQueriesLog.reset();
});

describe('the queries no mock answered, as the runs carry them', () => {
  it('gives a scenario the queries its act called without a mock', () => {
    unmockedQueriesLog.record(placed, [readProduct]);
    executionLog.recordOutcome(placed, 'passed');

    expect(loggedRunsOf(executionLog).at(-1)?.unmockedQueries).toEqual([readProduct]);
  });

  it('forgets those of an attempt once a later attempt of the scenario told none', () => {
    unmockedQueriesLog.record(placed, [readProduct]);
    executionLog.recordOutcome(placed, 'failed');
    unmockedQueriesLog.record(placed, []);
    executionLog.recordOutcome(placed, 'failed');

    expect(loggedRunsOf(executionLog).at(-1)?.unmockedQueries).toBeUndefined();
  });
});
