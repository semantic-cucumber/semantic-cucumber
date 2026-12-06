import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';

import { statusSaidOf } from '../../../../../../../ui/text/case-labels';
import { readableLabel } from '../../../../../../../ui/text/labels';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { declaredUseCasesOf, scenarioTreeScreenOf, withTreeGroups } from './scenario-tree';
import { ScenarioTree, TreeFilterBar } from './ScenarioTree';
import type { ExplorerScenario } from '../../../page-link/lent-explorer';
import { useExplorer } from '../../../store/use-explorer';
import { pinnedNameOf } from '../../../store/explorer-state';
import { scenarioStatusOf } from '../../../../../../../../model/judgements/project/run/scenario-status';

/**
 * The tree of the domains beside the explorer's scenario: domains, then use cases, then scenarios, opened by the reader
 * or down to the scenario reached from elsewhere. A scenario picked in it is the explorer's.
 */
export function ScenarioTreeScreen({ view: model }: { readonly view: ReportModel }) {
  const { navigation } = usePageContext();
  const tree = useExplorerTree(model);
  if (tree === null) return null;
  const { explorer, screen, scenarios } = tree;
  const pick = (key: string) => {
    const scenario = scenarios.find((candidate) => runKeyOf(candidate) === key);
    if (scenario === undefined) return;
    explorer.pickInTree({ kind: 'pinned', scenario, name: pinnedNameOf(scenario) });
    navigation.record(true);
  };
  return <ScenarioTree screen={screen} idPrefix="scnTree" onToggle={explorer.toggleNode} onPick={pick} />;
}

/** The bar above the explorer's tree and scenario: what narrows the tree. */
export function ScenarioTreeFiltersScreen({ view: model }: { readonly view: ReportModel }) {
  const tree = useExplorerTree(model);
  if (tree === null) return null;
  return <TreeFilterBar screen={tree.screen} idPrefix="scnTree" onFilter={tree.explorer.filterTree} />;
}

function useExplorerTree(model: ReportModel) {
  const { translate } = usePageContext();
  const followed = useExplorer();
  if (followed === null) return null;
  const scenarios = (model.scenarios ?? []) as unknown as readonly ExplorerScenario[];
  const screen = scenarioTreeScreenOf(
    withTreeGroups(scenarios.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })), model),
    declaredUseCasesOf(model.actions ?? []),
    followed.state.tree,
    { readableLabel, statusOf: (scenario) => scenarioStatusOf(scenario.key, model.execution), statusSaid: statusSaidOf, say: translate },
  );
  return { explorer: followed.explorer, screen, scenarios };
}
