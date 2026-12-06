import { isTestGap } from '../../../../../model/judgements/project/migration/incomplete-scenarios';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

import { isFrontCorpus } from '../../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { useAddress, useCommand, type ReportAddress } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { pinnedNameOf, type ExploreView } from './store/explorer-state';
import type { ExplorerFollowed } from './store/use-explorer';
import { useExplorer } from './store/use-explorer';

/** How a scenario is opened: as written, as one of its ways of doing ran it, or on one stack of the run. */
export interface ScenarioOpening {
  readonly way?: string;
  readonly stack?: string;
}

/** The command that opens a scenario in the explorer, by its run key. */
const OPEN_SCENARIO_COMMAND = 'openScenario';
/** The command that opens the incomplete scenarios, of one kind or all. */
const OPEN_INCOMPLETE_COMMAND = 'openIncomplete';
const FILTER_INCOMPLETE_COMMAND = 'filterIncomplete';

interface ExploreChoice {
  readonly view: ExploreView;
  /** The part of the explorer that shows this view. */
  readonly part: string;
  readonly icon: ComponentChildren;
}

const CHOICES: readonly ExploreChoice[] = [
  {
    view: 'actions',
    part: 'exploreActions',
    icon: (
      <svg viewBox="0 0 16 16">
        <path d="M2 4h12M2 8h12M2 12h8" />
      </svg>
    ),
  },
  {
    view: 'scenario',
    part: 'exploreScenario',
    icon: (
      <svg viewBox="0 0 16 16">
        <rect x="2" y="3" width="5" height="4" rx="1" />
        <rect x="9" y="9" width="5" height="4" rx="1" />
        <path d="M4.5 7v2.5a1.5 1.5 0 0 0 1.5 1.5h3" />
      </svg>
    ),
  },
  {
    view: 'systems',
    part: 'exploreSystems',
    icon: (
      <svg viewBox="0 0 16 16">
        <rect x="2.5" y="2.5" width="11" height="4.2" rx="1" />
        <rect x="2.5" y="9.3" width="11" height="4.2" rx="1" />
        <circle cx="5" cy="4.6" r=".6" />
        <circle cx="5" cy="11.4" r=".6" />
      </svg>
    ),
  },
  {
    view: 'apis',
    part: 'exploreApis',
    icon: (
      <svg viewBox="0 0 16 16">
        <path d="M6 2v3M10 2v3M5 5h6v3a3 3 0 0 1-6 0z" />
        <path d="M8 11v3" />
      </svg>
    ),
  },
  {
    view: 'events',
    part: 'exploreEvents',
    icon: (
      <svg viewBox="0 0 16 16">
        <rect x="2.5" y="4" width="11" height="8" rx="1" />
        <path d="M3 5l5 3.5L13 5" />
      </svg>
    ),
  },
  {
    view: 'failures',
    part: 'exploreFailures',
    icon: (
      <svg viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.5" />
        <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" />
      </svg>
    ),
  },
  {
    view: 'incomplete',
    part: 'exploreIncomplete',
    icon: (
      <svg viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.5" />
        <path d="M8 2.5A5.5 5.5 0 0 1 13.5 8H8z" />
      </svg>
    ),
  },
];

/**
 * The switch between the views of the explorer: those the report offers, the one shown, its part of the page alone. It
 * says the explorer's address and applies it, and opens a scenario in it for the rest of the page.
 */
export function ExploreSwitchScreen({ view: model }: { readonly view: ReportModel }) {
  const { translateKey, navigation, commands } = usePageContext();
  const followed = useExplorer();
  useExplorerAddress(model, followed);
  useCommand(OPEN_SCENARIO_COMMAND, (key: string, opening: ScenarioOpening = {}) => {
    const scenario = (model.scenarios ?? []).find((one) => runKeyOf(one) === key) as Parameters<typeof pinnedNameOf>[0] | undefined;
    if (followed === null || scenario === undefined) return;
    const { explorer } = followed;
    document.querySelector<HTMLElement>('.tab[data-panel="p-search"]')?.click();
    explorer.explore('scenario');
    navigation.record(true);
    const shown = opening.stack !== undefined ? explorer.onStack(scenario as never, opening.stack) : explorer.asWay(scenario as never, opening.way ?? '');
    explorer.pick({ kind: 'pinned', scenario: shown, name: pinnedNameOf(scenario) });
    navigation.record(true);
  });
  // Asked for no kind, the home leads to the scenarios to complete, not to the gaps a run revealed in semantic ones.
  useCommand(OPEN_INCOMPLETE_COMMAND, (kind?: string) => {
    if (followed === null) return;
    document.querySelector<HTMLElement>('.tab[data-panel="p-search"]')?.click();
    followed.explorer.explore('incomplete');
    navigation.record(true);
    commands[FILTER_INCOMPLETE_COMMAND]?.(kind !== undefined && isTestGap(kind) ? 'testGaps' : 'outOfCoverage', kind ?? '');
  });
  const shown = followed?.state.explore ?? 'actions';
  useLayoutEffect(() => {
    CHOICES.forEach((choice) => {
      const part = document.getElementById(choice.part);
      if (part !== null) part.hidden = choice.view !== shown;
    });
  }, [shown]);
  if (followed === null) return null;
  const choose = (view: ExploreView) => {
    followed.explorer.explore(view);
    navigation.record(true);
  };
  return (
    <>
      {CHOICES.map((choice) => (
        <button
          data-view={choice.view}
          class={choice.view === shown ? 'on' : undefined}
          hidden={!followed.explorer.offers(choice.view)}
          onClick={() => choose(choice.view)}
        >
          {choice.icon}
          <span data-i18n={`explore.view.${choice.view}`}>{translateKey(`explore.view.${choice.view}` as never)}</span>
        </button>
      ))}
    </>
  );
}

/** The explorer's part of the address, on a back: a front's facet says its scenarios its own way. */
function useExplorerAddress(model: ReportModel, followed: ExplorerFollowed | null): void {
  const { navigation } = usePageContext();
  const front = isFrontCorpus(model.pages ?? []);
  const runs = model.execution?.byScenario as Readonly<Record<string, { readonly replay?: unknown } | undefined>> | undefined;
  const describe = (): ReportAddress => {
    if (followed === null || front || !document.getElementById('p-search')?.classList.contains('active')) return {};
    const { explorer } = followed;
    const explore = explorer.state().explore;
    if (explore !== 'scenario') return { explore };
    const shown = explorer.shown();
    return { ...explorer.addressOf(shown as never, { front, hasReplay: shown !== undefined && Boolean(runs?.[runKeyOf(shown)]?.replay) }) };
  };
  const apply = (address: ReportAddress) => {
    if (followed === null || front) return;
    const explore = (address.explore ?? (address.scenario || address.event ? 'scenario' : undefined)) as ExploreView | undefined;
    if (explore === undefined) return;
    followed.explorer.explore(explore);
    navigation.record(true);
    if (explore !== 'scenario') return;
    followed.explorer.followAddress(address as Parameters<typeof followed.explorer.followAddress>[0]).forEach((what) => navigation.miss?.(what));
  };
  useAddress(describe, apply);
}
