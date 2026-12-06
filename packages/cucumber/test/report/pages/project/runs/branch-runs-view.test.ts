import { describe, expect, it } from 'vitest';
import { runsSectionOf, type BranchRunGlimpse, type ProjectBranchRuns, type RunsSection } from '../../../../../src/report/pages/project/runs/branch-runs-view';
import { inEnglish } from '../../run-report/back/home/in-english';

const dates = { ago: (at: Date) => `ago ${at.toISOString().slice(0, 10)}`, exact: (at: Date) => `exact ${at.toISOString()}` };
const at = new Date('2026-11-04T10:00:00Z');
const ran = (track: string, more: Partial<NonNullable<BranchRunGlimpse['run']>> = {}, current = false): BranchRunGlimpse => ({
  track,
  current,
  run: { at, tally: { passed: 207, failingTheRun: 0, failingByStatus: [], total: 212 }, href: `/projects/orders/execution/${track}/mysql`, ...more },
});
const none = (track: string, current = false, ranOnOtherStacks = !current): BranchRunGlimpse => ({ track, current, ranOnOtherStacks });
const section = (runs: ProjectBranchRuns) => inEnglish(runsSectionOf(runs, dates)) as RunsSection;

describe('the section of the runs of each branch', () => {
  it('shows a tile per branch: its name, when it ran, its verdict and its failures, and where its report opens', () => {
    const shown = section({ shownStack: 'mysql', stacks: [{ stack: 'mysql', leading: [ran('feat-158', { tally: { passed: 207, failingTheRun: 5, failingByStatus: [{ status: 'failed' as const, count: 1 }, { status: 'undefined' as const, count: 4 }], total: 212 } }, true), ran('main')], others: [] }] });

    expect(shown.title).toBe('Execution reports');
    expect(shown.stacks[0]!.leading).toEqual([
      { track: 'feat-158', current: 'current branch', when: 'ago 2026-11-04', exact: 'exact 2026-11-04T10:00:00.000Z', verdict: '207/212', failed: '1 failing, 4 undefined', byTheCi: null, none: null, go: 'Open the report', href: '/projects/orders/execution/feat-158/mysql' },
      { track: 'main', current: null, when: 'ago 2026-11-04', exact: 'exact 2026-11-04T10:00:00.000Z', verdict: '207/212', failed: null, byTheCi: null, none: null, go: 'Open the report', href: '/projects/orders/execution/main/mysql' },
    ]);
  });

  it('says a branch has no run: anywhere for one that never ran, on the stack chosen for one that ran on another', () => {
    const shown = section({ shownStack: 'mysql', stacks: [{ stack: 'mysql', leading: [none('feat-new', true), ran('main'), none('dev'), none('feat-158', true, true)], others: [] }] });

    expect(shown.stacks[0]!.leading.map((tile) => tile.none)).toEqual(['No run on this branch', null, 'No run on mysql', 'No run on mysql']);
    expect(shown.stacks[0]!.leading[0]).toMatchObject({ when: null, verdict: null, go: null, href: null });
  });

  it('tells a run the CI played', () => {
    const shown = section({ shownStack: 'mysql', stacks: [{ stack: 'mysql', leading: [ran('main', { byTheCi: 'nightly' }), ran('dev')], others: [] }] });

    expect(shown.stacks[0]!.leading.map((tile) => tile.byTheCi)).toEqual(['Played by the CI · nightly', null]);
  });

  it('shows the run of a model that tells no tally, without a verdict', () => {
    const { tally: _, ...untold } = ran('main').run!;
    const shown = section({ shownStack: 'mysql', stacks: [{ stack: 'mysql', leading: [{ track: 'main', current: false, run: untold }], others: [] }] });

    expect(shown.stacks[0]!.leading[0]).toMatchObject({ verdict: null, failed: null, href: '/projects/orders/execution/main/mysql' });
  });

  it('folds the other branches under their count', () => {
    const shown = section({ shownStack: 'mysql', stacks: [{ stack: 'mysql', leading: [ran('main')], others: [ran('feat-a'), ran('feat-b')] }] });

    expect(shown.stacks[0]!.othersToggle).toBe('2 other branches');
    expect(shown.stacks[0]!.others.map((tile) => tile.track)).toEqual(['feat-a', 'feat-b']);
  });

  it('names the run of all stacks by words, a stack by its name', () => {
    const shown = section({ shownStack: 'all', stacks: [{ stack: 'all', leading: [ran('main')], others: [] }, { stack: 'mysql', leading: [ran('main')], others: [] }] });

    expect(shown.stacks.map((stack) => stack.label)).toEqual(['All stacks', 'mysql']);
  });

  it('offers to choose the stack, the one shown selected, only when runs are kept on several', () => {
    const several = section({ shownStack: 'postgres', stacks: [{ stack: 'mysql', leading: [ran('main')], others: [] }, { stack: 'postgres', leading: [ran('main')], others: [] }] });
    const one = section({ shownStack: 'mysql', stacks: [{ stack: 'mysql', leading: [ran('main')], others: [] }] });

    expect({ label: several.stackLabel, stacks: several.stacks.map(({ stack, selected }) => ({ stack, selected })) }).toEqual({
      label: 'Stack',
      stacks: [
        { stack: 'mysql', selected: false },
        { stack: 'postgres', selected: true },
      ],
    });
    expect([one.stackLabel, one.stacks[0]!.othersToggle]).toEqual([null, null]);
  });
});
