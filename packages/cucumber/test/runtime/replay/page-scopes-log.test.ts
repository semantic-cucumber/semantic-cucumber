import { afterEach, describe, expect, it } from 'vitest';
import { pageScopesLog } from '../../../src/runtime/replay/page-scopes-log';

const scenario = (line: number) => ({ feature: 'cart.feature', line, scenario: `Scenario ${line}` });
const shown = (root: string) => [{ route: '/cart', roots: [root] }];

afterEach(() => pageScopesLog.reset());

describe('the scopes of the pages a run records', () => {
  it('are kept once, beside the first scenario replayed, and not again for the scenarios that find them unchanged', () => {
    pageScopesLog.record(scenario(3), shown('main'));
    pageScopesLog.record(scenario(9), shown('main'));

    expect(pageScopesLog.snapshot().map((record) => record.line)).toEqual([3]);
  });

  it('are kept again when they changed', () => {
    pageScopesLog.record(scenario(3), shown('main'));
    pageScopesLog.record(scenario(9), shown('.cart'));

    expect(pageScopesLog.snapshot().map((record) => record.line)).toEqual([3, 9]);
  });
});
