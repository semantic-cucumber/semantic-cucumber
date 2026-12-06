import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useState } from 'preact/hooks';

import { shownViewOf, type ScenarioView } from '../screens/scenario/box/scenario-head';
import { isFrontCorpus } from '../../../../../../model/judgements/project/front-facet';
import { usePageContext } from '../../../../../shell/start/page-context';
import type { ExplorerState } from './explorer-state';
import type { ExplorerScenario, LentExplorer } from '../page-link/lent-explorer';

export interface ExplorerFollowed {
  readonly explorer: LentExplorer<ExplorerScenario>;
  readonly state: ExplorerState<ExplorerScenario>;
}

/** The explorer's state as a part of it follows it, drawn again at each transition; none on a page without explorer. */
export function useExplorer(): ExplorerFollowed | null {
  const { explorer } = usePageContext();
  const [state, setState] = useState(() => explorer?.state() ?? null);
  useLayoutEffect(() => {
    if (explorer === undefined) return undefined;
    // A transition between the first drawing and this subscription would otherwise be missed.
    setState(explorer.state());
    return explorer.subscribe(setState);
  }, [explorer]);
  return explorer === undefined || state === null ? null : { explorer, state };
}

export interface ExplorerScenarioShown {
  readonly scenario: ExplorerScenario | undefined;
  /** Whether the explorer says the scenario in its header; a Box lent elsewhere, or embedded, says it in its core. */
  readonly headed: boolean;
  readonly view: ScenarioView;
}

/** The scenario the explorer shows, the view it is shown in, and whether the explorer heads it. */
export function useExplorerScenario(model: {
  readonly pages?: readonly { readonly kind: string }[];
  readonly execution?: unknown;
}): ExplorerScenarioShown | null {
  const followed = useExplorer();
  if (followed === null) return null;
  const scenario = followed.explorer.shown();
  const runs = (model.execution as { readonly byScenario?: Readonly<Record<string, { readonly replay?: unknown } | undefined>> } | null | undefined)
    ?.byScenario;
  const view =
    scenario === undefined
      ? followed.state.viewMode
      : shownViewOf(
          {
            viewMode: followed.state.viewMode,
            boxShownFor: followed.state.boxShownFor,
            front: isFrontCorpus(model.pages ?? []),
            hasReplay: Boolean(runs?.[runKeyOf(scenario)]?.replay),
          },
          runKeyOf(scenario),
        );
  return { scenario, headed: headedByExplorer(), view };
}

/** Whether the explorer's Box is in the explorer: neither lent to another part of the page nor embedded alone. */
export function headedByExplorer(): boolean {
  if (new URLSearchParams(location.search).has('embed')) return false;
  return Boolean(document.getElementById('usecaseBox')?.closest('#exploreScenario'));
}
