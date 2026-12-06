import type { PageBridge } from '../../../../../shell/navigation/page-bridge';
import { linkExplorerToPage } from './explorer-page-links';
import { startExplorerOf, type ExplorerModel, type ExplorerScenario } from './lent-explorer';
import { headedByExplorer } from '../store/use-explorer';

/** The explorer's store, created from the page's model and lent to the page before the screens are taken over. */
export function lendExplorerToPage(bridge: PageBridge): void {
  if (bridge.model === undefined || document.getElementById('exploreScenario') === null) return;
  const crossLinks = (bridge.actions?.['crossLinks'] as readonly { readonly eventId: string }[] | undefined) ?? [];
  const explorer = startExplorerOf(bridge.model as ExplorerModel<ExplorerScenario>, crossLinks, headedByExplorer);
  bridge.explorer = explorer;
  try {
    linkExplorerToPage(bridge, explorer, window);
  } catch (failure) {
    // The explorer failing leaves the other screens drawn: one view's defect must not take the whole report down.
    console.error(failure);
  }
}
