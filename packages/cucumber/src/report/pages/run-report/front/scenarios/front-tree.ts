import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import type { ViewText } from '../../../../../support/view-text';
import { statusSaidOf } from '../../../../ui/text/case-labels';
import { readableLabel } from '../../../../ui/text/labels';
import {
  declaredUseCasesOf,
  pathToScenario,
  scenarioTree,
  scenarioTreeScreenOf,
  treeReadingOf,
  withTreeGroups,
  type TreeScreen,
} from '../../back/explorer/screens/scenario/tree/scenario-tree';
import { CLOSED_TREE, NO_TREE_FILTER, treeFiltered, treeFollowing, treePickedIn, type TreeState } from '../../back/explorer/screens/scenario/tree/tree-state';
import { hasReplay, runStatusOf, type RunReading } from '../front-runs';

/** The tree of a front's scenarios, the explorer's own: what it shows for a state, and how a scenario opened or picked changes that state. */
export interface FrontTree {
  /** The run keys of the scenarios, in the order of the model. */
  readonly keys: readonly string[];
  readonly screenOf: (state: TreeState, say: (text: ViewText) => string) => TreeScreen;
  readonly opening: () => TreeState;
  readonly openedOn: (state: TreeState, key: string | undefined) => TreeState;
  readonly pickedIn: (state: TreeState, key: string) => TreeState;
}

export function frontTreeOf(model: ReportModel): FrontTree {
  const execution = model.execution as unknown as RunReading | null;
  const scenarios = withTreeGroups((model.scenarios ?? []).map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })), model);
  const keys = scenarios.map((scenario) => scenario.key);
  const declared = declaredUseCasesOf(model.actions ?? []);
  const tree = scenarioTree(scenarios.map(treeReadingOf), declared);
  const following = (state: TreeState, key: string) => treeFollowing(state, key, pathToScenario(tree, key));
  // A scenario not migrated yet plays without a replay: opened first, it showed an empty screen.
  const byDefault = keys.find((key) => hasReplay(key, execution)) ?? keys[0];
  const openedOn = (state: TreeState, key: string | undefined) => {
    const known = key !== undefined && keys.includes(key) ? key : byDefault;
    const cleared = { ...treeFiltered(state, NO_TREE_FILTER), pickedInTree: false };
    return known === undefined ? cleared : following(cleared, known);
  };
  return {
    keys,
    screenOf: (state, say) =>
      scenarioTreeScreenOf(scenarios, declared, state, {
        readableLabel,
        statusOf: (scenario) => runStatusOf(scenario, execution),
        statusSaid: statusSaidOf,
        say,
      }),
    opening: () => openedOn(CLOSED_TREE, undefined),
    openedOn,
    pickedIn: (state, key) => following(treePickedIn(state), key),
  };
}
