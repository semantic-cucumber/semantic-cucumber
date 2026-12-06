import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import type { ExplorerScenario, LentExplorer } from './lent-explorer';
import type { PageCommands, PageNavigation } from '../../../../../shell/navigation/page-link';

/**
 * The detail of a front's scenario: the Box, the sequence and the replay of the back, moved where the scenario is
 * shown, beside the list or in a sheet, the explorer showing it. The one detail moves rather than being drawn twice.
 */
export interface FrontDetail {
  /** Shows the scenario chosen in the list, through a way of doing; none when the list holds none. */
  readonly showScenario: (key: string | null, way: string, recorded: boolean) => void;
  readonly showScenarioIn: (container: Element, key: string) => void;
  readonly currentScenario: () => string | null;
  /** Shows the scenario again through another way, where it is shown. */
  readonly showScenarioWay: (way: string) => void;
  /** Lends the detail to a sheet; the function returned brings it back where it was, as it was. */
  readonly lendScenario: (container: Element, key: string) => (() => void) | null;
  /** Opens a capture's scenario on its replay, at the frame of the capture. */
  readonly openCaptureReplay: (scenario: string, frame: number) => void;
}

interface FrontModel {
  readonly scenarios?: readonly ExplorerScenario[];
  readonly execution?: { readonly variants?: Readonly<Record<string, readonly { readonly way: string }[] | undefined>> } | null;
}

interface Shown {
  readonly container: Element;
  readonly scenario: ExplorerScenario | undefined;
  readonly way: string;
}

export function startFrontDetail(
  document: Document,
  explorer: LentExplorer<ExplorerScenario>,
  model: FrontModel,
  commands: PageCommands,
  navigation: Pick<PageNavigation, 'record'>,
): FrontDetail {
  const scenarios = model.scenarios ?? [];
  const byKey = new Map(scenarios.map((scenario) => [runKeyOf(scenario), scenario]));
  const byId = (id: string) => document.getElementById(id);
  const detailNodes = [byId('fsHead'), byId('ucViewSwitch')?.parentElement, byId('usecaseBox'), byId('ucScript'), byId('ucWarnDlg')].filter(
    (node): node is HTMLElement => node !== null && node !== undefined,
  );
  // A front's scenario is first what the user saw: the replay leads.
  explorer.view('replay');
  let current: ExplorerScenario | undefined = scenarios[0];
  let currentWay = '';
  let lastShown: Shown | null = null;

  const showScenarioIn = (container: Element, scenario: ExplorerScenario | undefined, way = ''): void => {
    detailNodes.forEach((node) => container.appendChild(node));
    const ways = scenario ? (model.execution?.variants?.[runKeyOf(scenario)] ?? []) : [];
    const shown = scenario && ways.some((variant) => variant.way === way) ? explorer.asWay(scenario, way) : scenario;
    if (container === byId('fsDetail')) commands['frontScenarioShown']?.(shown);
    lastShown = { container, scenario, way };
    explorer.lend(shown ? ({ kind: 'pinned', scenario: shown } as never) : { kind: 'none' });
  };

  return {
    showScenario: (key, way, recorded) => {
      current = key === null ? undefined : byKey.get(key);
      currentWay = way;
      showScenarioIn(byId('fsDetail')!, current, currentWay);
      if (recorded) navigation.record(true);
    },
    showScenarioIn: (container, key) => showScenarioIn(container, byKey.get(key)),
    currentScenario: () => (current ? runKeyOf(current) : null),
    showScenarioWay: (way) => {
      if (lastShown === null) return;
      showScenarioIn(lastShown.container, lastShown.scenario, way);
      navigation.record(false);
    },
    lendScenario: (container, key) => {
      const scenario = byKey.get(key);
      if (scenario === undefined) return null;
      const home: Shown = lastShown ?? { container: byId('fsDetail')!, scenario: current, way: currentWay };
      showScenarioIn(container, scenario);
      return () => showScenarioIn(home.container, home.scenario, home.way);
    },
    openCaptureReplay: (scenario, frame) => {
      explorer.replayFrom({ scenario, frame });
      for (const id of ['pageSheet', 'feDlg']) {
        const sheet = byId(id) as HTMLDialogElement | null;
        if (sheet?.open) sheet.close();
      }
      commands['openFrontScenario']?.(scenario, '');
      document.querySelector<HTMLElement>('.tab[data-panel="p-front-scn"]')?.click();
      navigation.record(true);
    },
  };
}
