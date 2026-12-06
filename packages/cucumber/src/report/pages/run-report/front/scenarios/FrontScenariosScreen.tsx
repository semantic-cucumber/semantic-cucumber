import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isFrontCorpus } from '../../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { scenarioAt } from '../../back/explorer/store/scenario-address';
import { ScenarioTree, TreeFilterBar } from '../../back/explorer/screens/scenario/tree/ScenarioTree';
import { treeFiltered, treeNodeToggled, type TreeFilter, type TreeState } from '../../back/explorer/screens/scenario/tree/tree-state';
import { useAddress, useCommand, type ReportAddress } from '../../../../shell/navigation/page-link';
import { usePageContext } from '../../../../shell/start/page-context';
import { FRONT_SCENARIO_SHOWN_COMMAND, OPEN_FRONT_SCENARIO_COMMAND, openTab, useTabShown } from '../front-openers';
import { frontTreeOf } from './front-tree';
import { variantsOf, type RunReading } from '../front-runs';
import { FrontScenarioHead } from './FrontScenarioHead';

/** What the Scenarios ask of the page around them: the scenario shown beside the tree, which the page still draws. */
interface ScenarioLinks {
  readonly showFrontScenario?: (key: string | null, way: string, recorded: boolean) => void;
}

/**
 * The Scenarios of a front: the tree of its domains, of their use cases and of their scenarios, the one chosen shown
 * beside it by the page. The page opens a scenario here by a command, every filter then cleared.
 */
export function FrontScenariosScreen({ view: model }: { readonly view: ReportModel }) {
  if (isFrontCorpus((model.pages ?? []) as never)) return <ScenarioBrowser model={model} />;
  return (
    <>
      <ScenariosHead />
      <div class="fs-grid">
        <div class="fs-list" id="fsList"></div>
        <ScenarioDetail model={null} />
      </div>
    </>
  );
}

/** What the tab holds between two drawings: its tree, the way shown, whether the reader's gesture writes the address, how many times a scenario was asked for. */
interface BrowserState {
  readonly tree: TreeState;
  readonly way: string;
  readonly recorded: boolean;
  readonly asked: number;
}

function ScenarioBrowser({ model }: { readonly model: ReportModel }) {
  const { translate, actions, commands } = usePageContext();
  const links = actions as ScenarioLinks;
  const frontTree = useMemo(() => frontTreeOf(model), [model]);
  // One state, set once per gesture: each state set apart is drawn at once, and would show a scenario half chosen.
  const [state, setState] = useState<BrowserState>(() => ({ tree: frontTree.opening(), way: '', recorded: false, asked: 0 }));
  const screen = frontTree.screenOf(state.tree, translate);

  // Lent before the scenario is first shown: the page tells it what it shows beside the tree from then on.
  useScenarioAddress(model, (key, opened) => {
    commands[OPEN_FRONT_SCENARIO_COMMAND]?.(key, opened);
    openTab('p-front-scn');
  });
  useLayoutEffect(() => links.showFrontScenario?.(state.tree.current, state.way, state.recorded), [state.asked]);
  useCommand(OPEN_FRONT_SCENARIO_COMMAND, (key: string | undefined, opened: string = '') =>
    setState((before) => ({ tree: frontTree.openedOn(before.tree, key), way: opened, recorded: false, asked: before.asked + 1 })),
  );
  useTabShown('p-front-scn', () => links.showFrontScenario?.(state.tree.current, state.way, false));
  const changeTree = (change: (tree: TreeState) => TreeState) => setState((before) => ({ ...before, tree: change(before.tree) }));
  const pick = (key: string) => setState((before) => ({ tree: frontTree.pickedIn(before.tree, key), way: '', recorded: true, asked: before.asked + 1 }));
  const filter = (change: Partial<TreeFilter>) => changeTree((tree) => treeFiltered(tree, change));

  return (
    <>
      <ScenariosHead />
      <TreeFilterBar screen={screen} idPrefix="fsTree" onFilter={filter} />
      <div class="fs-grid">
        <div class="fs-list" id="fsList">
          <ScenarioTree screen={screen} idPrefix="fsTree" onToggle={(node) => changeTree((tree) => treeNodeToggled(tree, node))} onPick={pick} />
        </div>
        <ScenarioDetail model={model} />
      </div>
    </>
  );
}

/**
 * The address of the Scenarios: the scenario the detail shows beside the tree, with its way and its view, while their
 * tab is shown; a scenario named opened with its way when it has it, a view named followed by the explorer.
 */
function useScenarioAddress(model: ReportModel, open: (key: string, way: string) => void): void {
  const { explorer, navigation } = usePageContext();
  const shownBeside = useRef<object | null | undefined>(null);
  // The page tells what it shows beside the tree: a way chosen in the head, a sheet giving the detail back, change it.
  useCommand(FRONT_SCENARIO_SHOWN_COMMAND, (shown: object | undefined) => {
    shownBeside.current = shown;
  });
  const execution = (model.execution ?? null) as unknown as RunReading | null;
  useAddress(
    () => {
      const shown = shownBeside.current as Parameters<typeof runKeyOf>[0] | null | undefined;
      if (document.querySelector<HTMLElement>('.tab.active')?.dataset['panel'] !== 'p-front-scn' || !shown || !explorer) return {};
      const replays = execution?.byScenario as Readonly<Record<string, { readonly replay?: unknown } | undefined>> | undefined;
      const { explore, event, ...part } = explorer.addressOf(shown as never, { front: true, hasReplay: Boolean(replays?.[runKeyOf(shown)]?.replay) });
      return part;
    },
    (address: ReportAddress) => {
      if (address.view) explorer?.followAddress({ view: address.view });
      if (!address.scenario) return;
      const scenario = scenarioAt(model.scenarios, address.scenario);
      if (!scenario) return navigation.miss?.(address.scenario);
      open(runKeyOf(scenario), variantsOf(scenario, execution).some((variant) => variant.way === address.way) ? address.way! : '');
    },
  );
}

function ScenariosHead() {
  const { translateKey } = usePageContext();
  return (
    <div class="view-head">
      <h2 class="view-title" data-i18n="tab.scenarios">
        {translateKey('tab.scenarios')}
      </h2>
    </div>
  );
}

/**
 * Where the page shows the scenario chosen: its head, drawn by its own component, then its Box, its sequence, its replay,
 * moved here and away by the page with the head. Drawn once and never again, so that what the page moves in stays.
 */
function ScenarioDetail({ model }: { readonly model: ReportModel | null }) {
  return useMemo(
    () => (
      <div class="fs-detail" id="fsDetail">
        {model === null ? <div class="fs-head" id="fsHead"></div> : <FrontScenarioHead model={model} />}
      </div>
    ),
    [],
  );
}
