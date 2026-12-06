import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import { pinnedNameOf } from '../store/explorer-state';
import type { ExplorerScenario, LentExplorer } from './lent-explorer';

/**
 * Shows a scenario's Box in another part of the page: the explorer's switch, bars, Box and script move there,
 * the explorer showing the scenario lent; the function returned brings them back before the warnings' dialog, and the
 * explorer back to its own choice. The one detail moves rather than being drawn twice: its parts are named by their ids.
 */
export function lendScenarioBox(
  document: Document,
  explorer: LentExplorer<ExplorerScenario>,
  model: { readonly scenarios?: readonly ExplorerScenario[] },
  key: string,
  container: Element,
): () => void {
  const scenario = (model.scenarios ?? []).find((one) => runKeyOf(one) === key);
  if (scenario === undefined) return () => undefined;
  const byId = (id: string) => document.getElementById(id);
  const nodes = [byId('ucViewSwitch')?.parentElement, byId('ucStacks'), byId('ucWays'), byId('usecaseBox'), byId('ucScript')].filter(
    (node): node is HTMLElement => node !== null && node !== undefined,
  );
  const home = byId('ucWarnDlg');
  const kept = explorer.state();
  nodes.forEach((node) => container.appendChild(node));
  explorer.lend({ kind: 'pinned', scenario, name: pinnedNameOf(scenario as never) });
  return () => {
    nodes.forEach((node) => home?.before(node));
    explorer.restore(kept);
  };
}
