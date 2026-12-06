import type { ScenarioReference } from '../../../branches';
import { runKey, type ScenarioRun } from '../../../facts/run/execution';
import { referenceRuns, stackMatrix, type StackMatrix } from './stack-matrix';

export type RunsOf = (played: readonly ScenarioReference[]) => readonly ScenarioRun[];

/** The runs a report reads: every stack's, the reference stack's that it details, and the matrix between them. */
export interface ReportRuns {
  /** Absent in pure analysis. */
  readonly everyStack: readonly ScenarioRun[] | undefined;
  readonly reference: readonly ScenarioRun[] | undefined;
  readonly stacks: StackMatrix | undefined;
  readonly runsOf: RunsOf;
}

export function reportRunsOf(runs: readonly ScenarioRun[] | undefined): ReportRuns {
  const reference = runs === undefined ? undefined : referenceRuns(runs);
  return {
    everyStack: runs,
    reference,
    stacks: runs === undefined ? undefined : stackMatrix(runs),
    runsOf: playedRuns(reference),
  };
}

/** The runs of these scenarios; none without a run, so a verdict on effects stays unmeasured. */
function playedRuns(execution: readonly ScenarioRun[] | undefined): RunsOf {
  const byKey = new Map((execution ?? []).map((run) => [runKey(run), run]));
  return (played) =>
    played.flatMap(({ key }) => {
      const run = byKey.get(key);
      return run === undefined ? [] : [run];
    });
}
