import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import { drawnViewOf, type ScenarioView } from '../screens/scenario/box/scenario-head';
import { capitalizeFirst } from '../../../../../../support/text/capitalize-first';
import type { ReportAddress } from '../../../../../shell/navigation/report-address';
import { defaultSourceOf, type KindFilter, type PickerSource, type ScenarioPicker } from '../screens/scenario/pickers/scenario-reach';
import type { ScenarioPath } from '../screens/scenario/tree/scenario-tree';
import { CLOSED_TREE, treeFiltered, treeFollowing, treeNodeToggled, treePickedIn, type TreeFilter, type TreeState } from '../screens/scenario/tree/tree-state';
import { scenarioAddressOf, scenarioAt } from './scenario-address';
import { referenceOf, scenarioAsWay, scenarioOnStack, type ScenarioVariant } from './scenario-variants';

export interface ExplorerState<Scenario> {
  readonly source: PickerSource<Scenario>;
  readonly filter: KindFilter;
  /** The scenario shown, by its rank among the scenarios of the source. */
  readonly chosen: number;
  readonly viewMode: ScenarioView;
  /** The run key of the scenario whose Box the reader asked for, the view chosen staying the same for the others. */
  readonly boxShownFor: string | null;
  readonly tree: TreeState;
  /** The frame a capture's caption asks the replay of its scenario to start from. */
  readonly replayFrom: ReplayStart | null;
  /** The source is lent to a part that borrows the explorer's Box: the pickers keep saying the explorer's own choice. */
  readonly lent: boolean;
  /** How many times the reader asked for a scenario: each asking draws its views anew, though the scenario be the same. */
  readonly shown: number;
  /** The view of the explorer shown: its use cases, a scenario, its systems, its APIs, its events or its incomplete scenarios. */
  readonly explore: ExploreView;
}

export type ExploreView = 'actions' | 'scenario' | 'systems' | 'apis' | 'events' | 'incomplete' | 'failures';

export interface ReplayStart {
  readonly scenario: string;
  readonly frame: number;
}

interface ExplorerScenario {
  readonly key?: string;
  readonly feature?: string;
  readonly scenario?: string;
  readonly label?: string;
  readonly actions: readonly string[];
  readonly ways?: readonly { readonly way: string; readonly journey?: readonly string[] }[];
}

/** What the explorer reads of the model to follow an address. */
export interface ExplorerReading<Scenario> {
  readonly scenarios: readonly Scenario[];
  readonly eventIds: readonly string[];
  readonly scenariosOf: (source: PickerSource<Scenario>, filter: KindFilter) => readonly Scenario[];
  readonly waysOf: (scenario: Scenario) => readonly string[];
  /** The stacks a run on several stacks played, the first being the reference. */
  readonly stacks: readonly string[] | undefined;
}

export function explorerStateOf<Scenario>(source: PickerSource<Scenario>, viewMode: ScenarioView): ExplorerState<Scenario> {
  return {
    source,
    filter: 'all',
    chosen: 0,
    viewMode,
    boxShownFor: null,
    tree: CLOSED_TREE,
    replayFrom: null,
    lent: false,
    shown: 0,
    explore: 'actions',
  };
}

export function withExplore<Scenario>(state: ExplorerState<Scenario>, explore: ExploreView): ExplorerState<Scenario> {
  return { ...state, explore };
}

export function withShownAgain<Scenario>(state: ExplorerState<Scenario>): ExplorerState<Scenario> {
  return { ...state, shown: state.shown + 1 };
}

export function withSource<Scenario>(state: ExplorerState<Scenario>, source: PickerSource<Scenario>): ExplorerState<Scenario> {
  return { ...state, source, chosen: 0, lent: false };
}

export function withLentSource<Scenario>(state: ExplorerState<Scenario>, source: PickerSource<Scenario>): ExplorerState<Scenario> {
  return { ...state, source, chosen: 0, lent: true };
}

export function withScenarioChosen<Scenario>(state: ExplorerState<Scenario>, chosen: number): ExplorerState<Scenario> {
  return { ...state, chosen, lent: false };
}

/** Another nature resets the source on a default of that nature, the first event or the first action. */
export function withFilter<Scenario>(state: ExplorerState<Scenario>, filter: KindFilter, picker: ScenarioPicker<Scenario>): ExplorerState<Scenario> {
  if (filter === state.filter) return state;
  return { ...state, filter, source: defaultSourceOf(picker, filter), chosen: 0, lent: false };
}

export function withView<Scenario>(state: ExplorerState<Scenario>, viewMode: ScenarioView): ExplorerState<Scenario> {
  return { ...state, viewMode, boxShownFor: null };
}

export function withBoxShownFor<Scenario>(state: ExplorerState<Scenario>, runKey: string): ExplorerState<Scenario> {
  return { ...state, boxShownFor: runKey };
}

export function withReplayFrom<Scenario>(state: ExplorerState<Scenario>, replayFrom: ReplayStart | null): ExplorerState<Scenario> {
  return { ...state, replayFrom };
}

export function withTreeNodeToggled<Scenario>(state: ExplorerState<Scenario>, node: string): ExplorerState<Scenario> {
  return { ...state, tree: treeNodeToggled(state.tree, node) };
}

export function withTreeFilter<Scenario>(state: ExplorerState<Scenario>, change: Partial<TreeFilter>): ExplorerState<Scenario> {
  return { ...state, tree: treeFiltered(state.tree, change) };
}

export function withPickedInTree<Scenario>(state: ExplorerState<Scenario>, source: PickerSource<Scenario>): ExplorerState<Scenario> {
  return { ...withSource(state, source), tree: treePickedIn(state.tree) };
}

export function withTreeFollowing<Scenario>(state: ExplorerState<Scenario>, key: string, path: ScenarioPath | undefined): ExplorerState<Scenario> {
  const tree = treeFollowing(state.tree, key, path);
  return tree === state.tree ? state : { ...state, tree };
}

/** The scenario shown, then the way or the stack it ran with, then the view drawn: a replay it lacks is the Box. */
export function explorerAddressOf<Scenario extends ExplorerScenario>(
  state: ExplorerState<Scenario>,
  shown: ScenarioVariant<Scenario> | undefined,
  facet: { readonly front: boolean; readonly hasReplay: boolean },
): ReportAddress {
  const event = state.source.kind === 'event' ? { event: state.source.id } : {};
  if (!shown) return { explore: 'scenario', ...event };
  return {
    explore: 'scenario',
    ...event,
    scenario: scenarioAddressOf(referenceOf(shown)),
    ...(shown.wayOf ? { way: shown.wayOf.way } : {}),
    ...(shown.stackOf ? { stack: shown.stackOf.stack } : {}),
    view: drawnViewOf({ viewMode: state.viewMode, boxShownFor: state.boxShownFor, ...facet }, runKeyOf(shown)),
  };
}

/** The explorer an address names, and what it names that the report does not hold. */
export function explorerStateAt<Scenario extends ExplorerScenario>(
  state: ExplorerState<Scenario>,
  address: ReportAddress,
  reading: ExplorerReading<Scenario>,
): { readonly state: ExplorerState<Scenario>; readonly misses: readonly string[] } {
  const viewed = address.view ? { ...state, viewMode: address.view as ScenarioView } : state;
  const known = address.event !== undefined && reading.eventIds.includes(address.event);
  const scenario = address.scenario ? scenarioAt(reading.scenarios, address.scenario) : undefined;
  const misses = [...(address.event !== undefined && !known ? [address.event] : []), ...(address.scenario && !scenario ? [address.scenario] : [])];
  if (known) {
    const source: PickerSource<Scenario> = { kind: 'event', id: address.event! };
    const rank = scenario ? reading.scenariosOf(source, state.filter).indexOf(scenario) : -1;
    return { state: { ...withSource(viewed, source), chosen: Math.max(rank, 0) }, misses };
  }
  if (!scenario) return { state: viewed, misses };
  return { state: withSource(viewed, { kind: 'pinned', scenario: variantAt(scenario, address, reading), name: pinnedNameOf(scenario) }), misses };
}

function variantAt<Scenario extends ExplorerScenario>(scenario: Scenario, address: ReportAddress, reading: ExplorerReading<Scenario>): Scenario {
  if (address.stack) return scenarioOnStack(scenario, address.stack, reading.stacks);
  return scenarioAsWay(scenario, address.way && reading.waysOf(scenario).includes(address.way) ? address.way : '');
}

/** A pinned scenario is said by the use case it plays, else by its name without the topic it is filed under. */
export function pinnedNameOf(scenario: ExplorerScenario): string {
  return scenario.actions[0] || capitalizeFirst((scenario.label ?? '').replace(/^\[[^\]]*\]:\s*/, ''));
}
