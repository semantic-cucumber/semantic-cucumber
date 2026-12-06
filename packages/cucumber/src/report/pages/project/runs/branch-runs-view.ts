import { failingSaid } from '../../../ui/text/failing-said';
import { catalogText, type CatalogText, type Listed } from '../../../../support/view-text';
import type { BranchRunGlimpse, ProjectBranchRuns } from '../../../../workspace/history/branches/branch-run-glimpses';
import { ALL_STACKS } from '../../../../workspace/history/run-repository';

export type { BranchRunGlimpse, ProjectBranchRuns } from '../../../../workspace/history/branches/branch-run-glimpses';

/** How the section says a moment: how long ago, and the exact moment on hover. */
export interface BranchRunDates {
  readonly ago: (at: Date) => string;
  readonly exact: (at: Date) => string;
}

export interface BranchTile {
  readonly track: string;
  readonly current: CatalogText | null;
  readonly when: string | null;
  readonly exact: string | null;
  readonly verdict: string | null;
  readonly failed: Listed | null;
  readonly byTheCi: CatalogText | null;
  readonly none: CatalogText | null;
  readonly go: CatalogText | null;
  readonly href: string | null;
}

export interface StackRunsView {
  readonly stack: string;
  /** How the menu names it: a stack by its name, the run of every stack in words. */
  readonly label: CatalogText | string;
  readonly selected: boolean;
  readonly leading: readonly BranchTile[];
  readonly others: readonly BranchTile[];
  readonly othersToggle: CatalogText | null;
}

/** The section of a project's home that opens the report of each branch's run, stack by stack. */
export interface RunsSection {
  readonly title: CatalogText;
  /** The stack menu's label; none when runs are kept on one stack only. */
  readonly stackLabel: CatalogText | null;
  readonly stacks: readonly StackRunsView[];
}

export function runsSectionOf(runs: ProjectBranchRuns, dates: BranchRunDates): RunsSection {
  return {
    title: catalogText('splash.runs.title'),
    stackLabel: runs.stacks.length > 1 ? catalogText('splash.runs.stack') : null,
    stacks: runs.stacks.map(({ stack, leading, others }) => ({
      stack,
      label: stack === ALL_STACKS ? catalogText('splash.runs.allStacks') : stack,
      selected: stack === runs.shownStack,
      leading: leading.map((branch) => branchTileOf(branch, stack, dates)),
      others: others.map((branch) => branchTileOf(branch, stack, dates)),
      othersToggle: others.length === 0 ? null : catalogText('splash.runs.others', { count: others.length }),
    })),
  };
}

function branchTileOf({ track, current, ranOnOtherStacks, run }: BranchRunGlimpse, stack: string, dates: BranchRunDates): BranchTile {
  const said = {
    track,
    current: current ? catalogText('splash.runs.current') : null,
  };
  if (run === undefined) {
    const none = ranOnOtherStacks === true && stack !== '' ? catalogText('splash.runs.noRunOnStack', { stack }) : catalogText('splash.runs.noRunOnBranch');
    return { ...said, when: null, exact: null, verdict: null, failed: null, byTheCi: null, none, go: null, href: null };
  }
  return {
    ...said,
    when: dates.ago(run.at),
    exact: dates.exact(run.at),
    verdict: run.tally === undefined ? null : `${run.tally.passed}/${run.tally.total}`,
    failed: run.tally !== undefined && run.tally.failingTheRun > 0 ? failingSaid(run.tally.failingByStatus) : null,
    byTheCi: run.byTheCi === undefined ? null : catalogText('splash.runs.fromCi', { name: run.byTheCi }),
    none: null,
    go: catalogText('splash.executionGo'),
    href: run.href,
  };
}
