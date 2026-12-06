import { describe, expect, it } from 'vitest';
import { orderBranches } from '../../../../src/workspace/history/branches/branch-order';

const ran = (track: string, at: string) => ({ track, at });

describe('the order of the branches a project shows its runs of', () => {
  it('leads with the branch checked out, even without a run, then main, dev and test, then the others', () => {
    const order = orderBranches({
      current: 'feat/refund',
      ran: [ran('test', '2026-11-01'), ran('feat/ship', '2026-11-02'), ran('dev', '2026-11-03'), ran('main', '2026-11-04')],
    });

    expect(order).toEqual({ leading: ['feat/refund', 'main', 'dev', 'test'], others: ['feat/ship'] });
  });

  it('takes master, develop, rec and recette for the lasting branches they stand for', () => {
    const order = orderBranches({ ran: [ran('recette', '2026-11-01'), ran('develop', '2026-11-02'), ran('master', '2026-11-03')] });

    expect(order.leading).toEqual(['master', 'develop', 'recette']);
  });

  it('shows the branch checked out once, when it is main', () => {
    const order = orderBranches({ current: 'main', ran: [ran('main', '2026-11-04'), ran('dev', '2026-11-03')] });

    expect(order).toEqual({ leading: ['main', 'dev'], others: [] });
  });

  it('lists the other branches from the last played to the oldest', () => {
    const order = orderBranches({ ran: [ran('feat/a', '2026-11-01'), ran('feat/c', '2026-11-03'), ran('feat/b', '2026-11-02')] });

    expect(order).toEqual({ leading: [], others: ['feat/c', 'feat/b', 'feat/a'] });
  });

  it('leaves out a branch git no longer knows, though its run is kept, but never the one checked out', () => {
    const order = orderBranches({
      current: 'feat/new',
      ran: [ran('main', '2026-11-04'), ran('feat/merged', '2026-11-03'), ran('feat/open', '2026-11-02')],
      known: new Set(['main', 'feat/open']),
    });

    expect(order).toEqual({ leading: ['feat/new', 'main'], others: ['feat/open'] });
  });

  it('starts at main for a project known from the store only, which has no branch checked out', () => {
    const order = orderBranches({ ran: [ran('feat/x', '2026-11-05'), ran('main', '2026-11-04')] });

    expect(order.leading[0]).toBe('main');
  });
});
