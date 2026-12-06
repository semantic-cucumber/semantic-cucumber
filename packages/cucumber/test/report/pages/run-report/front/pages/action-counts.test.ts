import { describe, expect, it } from 'vitest';
import { actionCountLinesOf } from '../../../../../../src/report/pages/run-report/front/pages/action-counts';

describe('the two counts of the actions of a page', () => {
  const declared = { text: { key: 'front.page.declaredTouched', params: { touched: 5, total: 6 } }, hint: { key: 'front.page.declaredTouchedHint' } };
  const undeclared = { text: { key: 'front.page.undeclaredTouched', params: { touched: 3, total: 20 } }, hint: { key: 'front.page.estimatedHint' } };

  it('are the declared actions, a statement, then the others, an estimate that says so', () => {
    expect(actionCountLinesOf({ declared: { touched: 5, total: 6 }, undeclared: { touched: 3, total: 20 } })).toEqual([declared, undeclared]);
  });

  it('leave out a count of no action', () => {
    expect(actionCountLinesOf({ declared: { touched: 0, total: 0 }, undeclared: { touched: 3, total: 20 } })).toEqual([undeclared]);
    expect(actionCountLinesOf({ declared: { touched: 5, total: 6 }, undeclared: { touched: 0, total: 0 } })).toEqual([declared]);
  });

  it('are none for a page the run did not measure', () => {
    expect(actionCountLinesOf(undefined)).toEqual([]);
  });
});
