import type { ReplayAssets } from '@semantic-cucumber/system';
import type { ApiSystem } from '../../../../analysis/phrases/operations';
import type { ScenarioEntry } from '../../../facts/project/scenarios';
import { buildExecution, type Execution, type ScenarioRun } from '../../../facts/run/execution';
import { withSequenceViews } from '../../../sequence/sequence-views';
import { answeredInSequence, scenarioResponseOf } from '../scenario-response';
import { migrationProgress } from '../migration/migration';
import type { ReportRuns } from './run-reading';
import { onStack, otherStackRuns, type StackMatrix } from './stack-matrix';

export interface ExecutionReading {
  readonly runs: ReportRuns;
  readonly scenarios: readonly ScenarioEntry[];
  readonly apis: readonly ApiSystem[];
  readonly project: string | null;
  readonly replayAssets: ReplayAssets | undefined;
  /** The expected cases a stack's runs proved, counted as the score counts them. */
  readonly coverageOn: (runs: readonly ScenarioRun[]) => { covered: number; total: number };
}

/** What actually happened at run time: null in pure analysis. */
export function buildExecutionModel({ runs, scenarios, apis, project, replayAssets, coverageOn }: ExecutionReading): Execution | null {
  const { reference, stacks } = runs;
  if (!reference) return null;
  const everyStack = runs.everyStack ?? [];
  const sequenced = (built: Execution, identities: readonly ScenarioEntry[]): Execution => withResponses(withSequenceViews(built, identities, apis, project), identities);
  const coverageByStack = (matrix: StackMatrix | undefined): StackMatrix | undefined =>
    matrix === undefined
      ? undefined
      : { ...matrix, coverage: Object.fromEntries(matrix.stacks.map((stack) => [stack, coverageOn(everyStack.filter((run) => run.stack === stack))])) };
  return withOtherStacks(
    withMatrix(withMigration(sequenced(buildExecution(reference, replayAssets), scenarios), reference), coverageByStack(stacks)),
    stacks,
    (elsewhere) =>
      sequenced(
        buildExecution(elsewhere, replayAssets),
        (stacks?.stacks ?? []).flatMap((stack) => scenarios.map((scenario) => ({ ...scenario, key: onStack(scenario.key, stack), scenario: onStack(scenario.scenario, stack) }))),
      ),
    everyStack,
  );
}

function withResponses(execution: Execution, scenarios: readonly ScenarioEntry[]): Execution {
  const expectedByKey = new Map(scenarios.map((scenario) => [scenario.key, scenario.outcomes]));
  const byScenario = Object.fromEntries(
    Object.entries(execution.byScenario).map(([key, run]) => {
      const response = scenarioResponseOf(expectedByKey.get(key) ?? [], run.answeredActs, run.requests);
      return [key, response === undefined ? run : { ...run, response: answeredInSequence(response, run.sequenceView?.messages) }];
    }),
  );
  return { ...execution, byScenario };
}

/** The execution, told where a migration stands when the run played a stack without its filter. */
function withMigration(execution: Execution, runs: readonly ScenarioRun[]): Execution {
  const migration = migrationProgress(runs);
  return migration === undefined ? execution : { ...execution, migration };
}

/** The execution of a run on several stacks: the reference stack detailed, every stack in the matrix. */
function withMatrix(execution: Execution, matrix: StackMatrix | undefined): Execution {
  return matrix === undefined ? execution : { ...execution, stacks: matrix.stacks, matrix };
}

/**
 * The runs of the other stacks, detailed under their own keys beside the reference's: the scenario
 * view switches from one stack to the next. They count in neither the summary nor the coverage —
 * a scenario on two stacks is one scenario.
 */
function withOtherStacks(
  execution: Execution,
  matrix: StackMatrix | undefined,
  build: (runs: ScenarioRun[]) => Execution,
  runs: readonly ScenarioRun[],
): Execution {
  const elsewhere = matrix === undefined ? [] : otherStackRuns(runs);
  if (elsewhere.length === 0) return execution;
  // Without their replay: each build numbers its snapshot nodes from zero, and two numberings in one
  // table would point a frame at another stack's nodes. The replay stays the reference's.
  const other = build(elsewhere.map(({ replay: _replay, ...run }) => run));
  return { ...execution, byScenario: { ...other.byScenario, ...execution.byScenario } };
}
