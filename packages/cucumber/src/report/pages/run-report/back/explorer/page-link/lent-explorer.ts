import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import { offersEventsView } from '../screens/events/event-view';
import { isFrontCorpus } from '../../../../../../model/judgements/project/front-facet';
import { offersIncompleteView } from '../screens/incomplete/incomplete-list';
import { offersFailuresView } from '../screens/failures/failures-view';
import type { ScenarioView } from '../screens/scenario/box/scenario-head';
import type { ReportAddress } from '../../../../../shell/navigation/report-address';
import {
  defaultSourceOf,
  scenarioPickerOf,
  scenariosOfSource,
  type KindFilter,
  type PickerInput,
  type PickerScenario,
  type PickerSource,
  type ScenarioPicker,
} from '../screens/scenario/pickers/scenario-reach';
import { declaredUseCasesOf, pathToScenario, scenarioTree, treeReadingOf, withTreeGroups } from '../screens/scenario/tree/scenario-tree';
import type { TreeFilter } from '../screens/scenario/tree/tree-state';
import { unverifiedEffectsOf } from '../../../../../../model/judgements/project/migration/unverified-effects';
import {
  explorerAddressOf,
  explorerStateAt,
  explorerStateOf,
  withBoxShownFor,
  withFilter,
  withLentSource,
  withPickedInTree,
  withReplayFrom,
  withExplore,
  withScenarioChosen,
  withShownAgain,
  withSource,
  withTreeFollowing,
  withTreeNodeToggled,
  withTreeFilter,
  withView,
  type ExplorerState,
  type ExploreView,
  type ReplayStart,
} from '../store/explorer-state';
import { createExplorerStore, type ExplorerStore, type ExplorerTransition } from '../store/explorer-store';
import { referenceOf, scenarioAsWay, scenarioOnStack, type AsWay, type OnStack, type ScenarioVariant } from '../store/scenario-variants';
import type { ExecutionsRead } from '../../../../../../model/judgements/project/run/scenario-status';

export interface ExplorerScenario extends PickerScenario {
  readonly key?: string;
  readonly feature?: string;
  readonly line?: number;
  readonly scenario?: string;
  readonly ways?: readonly { readonly way: string; readonly journey?: readonly string[] }[];
}

interface ExplorerRun {
  readonly status?: string;
  readonly silentEffects?: readonly unknown[];
}

export interface ExplorerModel<Scenario extends ExplorerScenario> {
  readonly pages?: readonly { readonly kind: string }[];
  readonly incompleteness?: Parameters<typeof offersIncompleteView>[0];
  readonly scenarios?: readonly Scenario[];
  /** A use case declared names its constant. */
  readonly actions?: readonly { readonly name: string; readonly domain: string; readonly constant?: string }[];
  readonly events?: readonly { readonly id: string }[];
  readonly actorKinds?: Readonly<Record<string, string>>;
  readonly execution?: {
    readonly byScenario: Readonly<Record<string, ExplorerRun | undefined>>;
    readonly variants?: ExecutionsRead['variants'];
    readonly matrix?: { readonly stacks: readonly string[] };
    readonly summary?: { readonly notStrict?: boolean };
  };
}

/**
 * The explorer as the page drives it while its parts are still the page's: each gesture a transition of its store, the
 * scenarios of its source, the address it writes and follows.
 */
export interface LentExplorer<Scenario extends ExplorerScenario> extends Pick<ExplorerStore<Scenario>, 'state' | 'subscribe'> {
  readonly picker: ScenarioPicker<Scenario>;
  readonly pickerInput: PickerInput<Scenario>;
  readonly scenarios: () => readonly Scenario[];
  /** The scenario chosen among those of the source; none when the source has none. */
  readonly shown: () => Scenario | undefined;
  readonly pick: (source: PickerSource<Scenario>) => void;
  /** Lends the source to a part that borrows the Box, the pickers keeping the explorer's own choice. */
  readonly lend: (source: PickerSource<Scenario>) => void;
  readonly choose: (rank: number) => void;
  readonly filterBy: (filter: KindFilter) => void;
  readonly view: (viewMode: ScenarioView) => void;
  readonly showBoxFor: (runKey: string) => void;
  readonly replayFrom: (start: ReplayStart | null) => void;
  /** Whether the report offers this view of the explorer: no systems on a front, no events nor incomplete ones without any. */
  readonly offers: (view: ExploreView) => boolean;
  /** Shows the view of the explorer asked, its use cases when the report does not offer it. */
  readonly explore: (view: ExploreView) => void;
  readonly toggleNode: (node: string) => void;
  readonly filterTree: (change: Partial<TreeFilter>) => void;
  readonly pickInTree: (source: PickerSource<Scenario>) => void;
  /** The tree follows the scenario the explorer shows, by its run key. */
  readonly followInTree: (key: string) => void;
  readonly restore: (state: ExplorerState<Scenario>) => void;
  readonly addressOf: (shown: ScenarioVariant<Scenario> | undefined, facet: { readonly front: boolean; readonly hasReplay: boolean }) => ReportAddress;
  readonly asWay: (scenario: Scenario, way: string) => AsWay<Scenario>;
  /** The scenario on a stack of the run, the run's first stack being the scenario itself. */
  readonly onStack: (scenario: Scenario, stack: string) => OnStack<Scenario>;
  readonly referenceOf: (scenario: ScenarioVariant<Scenario>) => Scenario;
  /** Follows the scenario part of an address; returns what it names that the report does not hold. */
  readonly followAddress: (address: ReportAddress) => readonly string[];
}

/** `headsItsBox`: whether the explorer's Box is in the explorer, not lent elsewhere nor embedded; its tree follows it then. */
export function startExplorerOf<Scenario extends ExplorerScenario>(
  model: ExplorerModel<Scenario>,
  crossLinks: readonly { readonly eventId: string }[],
  headsItsBox: () => boolean = () => false,
): LentExplorer<Scenario> {
  const execution = model.execution;
  const pickerInput: PickerInput<Scenario> = {
    scenarios: model.scenarios ?? [],
    actions: model.actions ?? [],
    events: model.events ?? [],
    actorKinds: model.actorKinds ?? {},
    linkedEventIds: [...new Set(crossLinks.map((link) => link.eventId))],
    hasUnverified: (scenario) => (execution ? unverifiedEffectsOf(execution.byScenario[runKeyOf(scenario)]).length > 0 : false),
  };
  const picker = scenarioPickerOf(pickerInput);
  const store = createExplorerStore(explorerStateOf(defaultSourceOf(picker, 'all'), 'box'));
  let built: ReturnType<typeof scenarioTree> | undefined;
  const tree = () =>
    (built ??= scenarioTree(
      withTreeGroups(pickerInput.scenarios.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })), model).map(treeReadingOf),
      declaredUseCasesOf(model.actions ?? []),
    ));
  const scenariosOf = (source: PickerSource<Scenario>, filter: KindFilter) => scenariosOfSource(pickerInput, picker, source, filter);
  const offered = (view: ExploreView) =>
    !(view === 'systems' && isFrontCorpus(model.pages ?? [])) &&
    !(view === 'events' && !offersEventsView(model.events as never)) &&
    !(view === 'incomplete' && !offersIncompleteView(model.incompleteness)) &&
    !(view === 'failures' && !offersFailuresView(model.execution));
  const shownIn = (state: ExplorerState<Scenario>) => scenariosOf(state.source, state.filter)[state.chosen];
  const followed = (state: ExplorerState<Scenario>, key: string) => withTreeFollowing(state, key, pathToScenario(tree(), key));
  const followingShown = (state: ExplorerState<Scenario>) => {
    const scenario = shownIn(state);
    return scenario !== undefined && headsItsBox() ? followed(state, runKeyOf(referenceOf(scenario))) : state;
  };
  // The explorer opens on its first scenario as on one shown: its tree unfolded down to it.
  store.change(followingShown);
  const show = (transition: ExplorerTransition<Scenario>) =>
    store.change((state) => followingShown(withShownAgain(transition(state))));
  return {
    state: store.state,
    subscribe: store.subscribe,
    picker,
    pickerInput,
    scenarios: () => scenariosOf(store.state().source, store.state().filter),
    shown: () => shownIn(store.state()),
    pick: (source) => show((state) => withSource(state, source)),
    lend: (source) => show((state) => withLentSource(state, source)),
    choose: (rank) => show((state) => withScenarioChosen(state, rank)),
    filterBy: (filter) => show((state) => withFilter(state, filter, picker)),
    view: (viewMode) => show((state) => withView(state, viewMode)),
    showBoxFor: (runKey) => show((state) => withBoxShownFor(state, runKey)),
    replayFrom: (start) => store.change((state) => withReplayFrom(state, start)),
    offers: offered,
    explore: (view) => store.change((state) => withExplore(state, offered(view) ? view : 'actions')),
    toggleNode: (node) => store.change((state) => withTreeNodeToggled(state, node)),
    filterTree: (change) => store.change((state) => withTreeFilter(state, change)),
    pickInTree: (source) => show((state) => withPickedInTree(state, source)),
    followInTree: (key) => store.change((state) => followed(state, key)),
    restore: (kept) => show((state) => ({ ...kept, shown: state.shown })),
    asWay: scenarioAsWay,
    onStack: (scenario, stack) => scenarioOnStack(scenario, stack, execution?.matrix?.stacks),
    referenceOf,
    addressOf: (shown, facet) => explorerAddressOf(store.state(), shown, facet),
    followAddress: (address) => {
      let misses: readonly string[] = [];
      show((state) => {
        const reached = explorerStateAt(state, address, {
          scenarios: model.scenarios ?? [],
          eventIds: picker.events,
          scenariosOf,
          waysOf: (scenario) => (execution?.variants?.[runKeyOf(scenario)] ?? []).map((variant) => variant.way),
          stacks: execution?.matrix?.stacks,
        });
        misses = reached.misses;
        return reached.state;
      });
      return misses;
    },
  };
}
