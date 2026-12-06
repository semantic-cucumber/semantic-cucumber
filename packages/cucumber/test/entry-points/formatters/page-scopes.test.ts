import { beforeEach, describe, expect, it } from 'vitest';
import { loggedRunsOf } from '../../../src/entry-points/formatters/collected-runs';
import { pageScopesLog } from '../../../src/runtime/replay/page-scopes-log';
import { executionLog } from '../../../src/runtime/observation/execution-log';

const viewed = { feature: 'features/cart/view.feature', line: 3, scenario: 'The cart is viewed' };

beforeEach(() => {
  executionLog.reset();
  pageScopesLog.reset();
});

describe('the scopes of the pages, as the runs carry them', () => {
  it('gives a scenario where each page was shown while it played', () => {
    pageScopesLog.record(viewed, [{ route: '/cart', roots: ['main'] }, { route: '/login', wholeScreen: true }]);
    executionLog.recordOutcome(viewed, 'passed');

    expect(loggedRunsOf(executionLog).at(-1)?.pageScopes).toEqual([{ route: '/cart', roots: ['main'] }, { route: '/login', wholeScreen: true }]);
  });
});
