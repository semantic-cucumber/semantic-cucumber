import type { FailingStatus } from '../../../model/judgements/project/run/run-failure';
import { readGlance } from '../../../model/judgements/project/project-glance';
import { branchRunAddressOf } from './run-address';
import { ALL_STACKS, type BranchRun, type RunRepository } from '../run-repository';

/** A run a branch keeps on a stack, as a project's home tells it. */
export interface BranchRunGlimpse {
  readonly track: string;
  /** Checked out in the project's repository. */
  readonly current: boolean;
  /** Keeps a run on another stack than this one. */
  readonly ranOnOtherStacks?: boolean;
  readonly run?: {
    readonly at: Date;
    readonly href: string;
    /** Its scenarios, as its model froze them; none when the model tells no run. */
    readonly tally?: { readonly passed: number; readonly failingTheRun: number; readonly failingByStatus: readonly FailingStatus[]; readonly total: number };
    /** The job of the CI that played it; none for a local run. */
    readonly byTheCi?: string;
  };
}

export interface StackBranchRuns {
  readonly stack: string;
  readonly leading: readonly BranchRunGlimpse[];
  readonly others: readonly BranchRunGlimpse[];
}

/** The runs each branch keeps, stack by stack, and the stack the home shows first. */
export interface ProjectBranchRuns {
  readonly shownStack: string;
  readonly stacks: readonly StackBranchRuns[];
}

/**
 * What a project's home tells of the run each branch keeps, stack by stack: its verdict as its model froze it, where
 * its report opens, and the job of the CI that played it. None when no branch keeps a run.
 */
export function branchRunGlimpsesOf(runs: RunRepository, executionAddress: string): ProjectBranchRuns | undefined {
  const named = runs.keptStacks();
  const stacks = (named.length > 0 ? named : ['']).map((stack) => {
    const { leading, others } = runs.branchRuns(stack);
    const glimpse = (branch: BranchRun) => branchRunGlimpseOf(branch, stack, executionAddress);
    return { stack, leading: leading.map(glimpse), others: others.map(glimpse) };
  });
  if (!stacks.some(({ leading, others }) => [...leading, ...others].some((branch) => branch.run !== undefined))) return undefined;
  const all = runs.runOfAllStacks();
  if (all !== undefined) {
    const current = branchRunGlimpseOf({ track: all.track, current: true, ranOnOtherStacks: false, run: all.files }, ALL_STACKS, executionAddress);
    return { shownStack: ALL_STACKS, stacks: [{ stack: ALL_STACKS, leading: [current], others: [] }, ...stacks] };
  }
  const shown = runs.shownStack();
  return { shownStack: stacks.some(({ stack }) => stack === shown) ? shown : stacks[0]!.stack, stacks };
}

function branchRunGlimpseOf({ track, current, ranOnOtherStacks, run, source }: BranchRun, stack: string, executionAddress: string): BranchRunGlimpse {
  if (run === undefined) return { track, current, ranOnOtherStacks };
  const read = readGlance(run)?.run;
  const tally = read === undefined ? {} : { tally: { passed: read.passed, failingTheRun: read.failingTheRun, failingByStatus: read.failingByStatus, total: read.total } };
  // A local run is never told apart by its machine: macOS names the same machine after the network it joins.
  const byTheCi = source?.kind === 'ci' ? { byTheCi: source.name } : {};
  return { track, current, run: { at: run.at, href: branchRunAddressOf(executionAddress, track, stack), ...tally, ...byTheCi } };
}
