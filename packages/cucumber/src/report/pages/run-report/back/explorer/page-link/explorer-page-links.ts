import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import { isFrontCorpus } from '../../../../../../model/judgements/project/front-facet';
import { startFrontDetail } from './front-detail';
import type { PageBridge } from '../../../../../shell/navigation/page-bridge';
import type { PageCommands } from '../../../../../shell/navigation/page-link';
import type { ExploreView } from '../store/explorer-state';
import type { ExplorerModel, ExplorerScenario, LentExplorer } from './lent-explorer';
import { lendScenarioBox } from './scenario-lending';

interface ScenarioOpening {
  readonly way?: string;
  readonly stack?: string;
}

/**
 * What the page reaches of the explorer once its store exists, before the screens are taken over: the actions of the
 * bridge that open a scenario, the holes or the incomplete scenarios, that lend the Box or a front's detail, and the
 * functions on `window` the report's checks call.
 */
export function linkExplorerToPage(bridge: PageBridge, explorer: LentExplorer<ExplorerScenario>, page: Window): void {
  const commands: PageCommands = (bridge.commands ??= {});
  const model = (bridge.model ?? {}) as ExplorerModel<ExplorerScenario> & { readonly scenarios?: readonly ExplorerScenario[] };
  const record = (push: boolean) => bridge.navigation?.record(push);
  const openScenario = (key: string, opening?: ScenarioOpening) =>
    opening === undefined ? commands['openScenario']?.(key) : commands['openScenario']?.(key, opening);
  const wayReport = {
    open: (key: string, way: string) => openScenario(key, { way }),
    // A scenario as it went on one stack of a `--stack all` run.
    openOnStack: (key: string, stack: string) => openScenario(key, { stack }),
  };
  const openHoles = () => commands['openHoles']?.();
  Object.assign(page, {
    openScenarioByKey: (key: string) => openScenario(key),
    showScenarioBoxIn: (key: string, container: Element) => lendScenarioBox(page.document, explorer, model, key, container),
    wayReport,
    openHoles,
  });
  Object.assign(bridge.actions as Record<string, unknown>, {
    openScenarioByKey: (key: string) => openScenario(key),
    showScenarioBoxIn: (key: string, container: Element) => lendScenarioBox(page.document, explorer, model, key, container),
    reopenScenario: (reference: ExplorerScenario, choice: ScenarioOpening) =>
      openScenario(runKeyOf(reference), choice.stack !== undefined ? { stack: choice.stack } : { way: choice.way }),
    wayReport,
    openHoles,
    openIncomplete: (kind?: string) => commands['openIncomplete']?.(kind),
    showExplore: (view: ExploreView) => {
      explorer.explore(view);
      record(true);
    },
  });
  followTreeField(page.document, explorer);
  if (isFrontCorpus((model as { readonly pages?: readonly { readonly kind: string }[] }).pages ?? [])) lendFrontDetail(bridge, explorer, page);
}

/** A text the browser put back in the tree's field, on a reload, filters the tree as one typed. */
function followTreeField(document: Document, explorer: LentExplorer<ExplorerScenario>): void {
  const field = document.getElementById('scnTreeFilter') as HTMLInputElement | null;
  if (field !== null) explorer.filterTree({ text: field.value });
}

function lendFrontDetail(bridge: PageBridge, explorer: LentExplorer<ExplorerScenario>, page: Window): void {
  const detail = startFrontDetail(page.document, explorer, (bridge.model ?? {}) as never, (bridge.commands ??= {}), {
    record: (push) => bridge.navigation?.record(push),
  });
  Object.assign(bridge.actions as Record<string, unknown>, {
    showFrontScenario: detail.showScenario,
    showScenarioIn: detail.showScenarioIn,
    openCaptureReplay: detail.openCaptureReplay,
    currentFrontScenario: detail.currentScenario,
    lendFrontScenario: detail.lendScenario,
    showFrontScenarioWay: detail.showScenarioWay,
  });
}
