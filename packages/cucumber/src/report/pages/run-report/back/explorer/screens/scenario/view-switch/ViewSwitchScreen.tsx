import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { useRef } from 'preact/hooks';

import { offersSequenceView, type ScenarioView } from '../box/scenario-head';
import { isFrontCorpus } from '../../../../../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import { useExplorer, useExplorerScenario } from '../../../store/use-explorer';

interface SwitchShown {
  readonly on: ScenarioView;
  readonly sequence: boolean;
  readonly replay: boolean;
}

const BACK_ORDER: readonly ScenarioView[] = ['box', 'sequence', 'replay'];
/** A front scenario is first what the user saw: the replay leads, the Box and the sequence follow. */
const FRONT_ORDER: readonly ScenarioView[] = ['replay', 'box', 'sequence'];
const AT_LOAD: SwitchShown = { on: 'box', sequence: true, replay: false };

/**
 * The switch between the views of the scenario shown. In the explorer it marks the view chosen and offers the replay any
 * scenario has, the choice holding from one scenario to the next; elsewhere, the view this scenario shows and its own
 * replay. While no scenario is shown, it says what it said.
 */
export function ViewSwitchScreen({ view: model }: { readonly view: ReportModel }) {
  const { translateKey, navigation } = usePageContext();
  const followed = useExplorer();
  const shown = useExplorerScenario(model);
  const said = useRef<SwitchShown>(AT_LOAD);
  if (followed === null || shown === null) return null;
  const front = isFrontCorpus(model.pages ?? []);
  const runs = model.execution?.byScenario as Readonly<Record<string, { readonly replay?: unknown } | undefined>> | undefined;
  const hasReplay = (scenario: { readonly key?: string; readonly feature?: string; readonly scenario?: string }) => Boolean(runs?.[runKeyOf(scenario)]?.replay);
  if (shown.scenario !== undefined)
    said.current = {
      on: shown.headed ? followed.state.viewMode : shown.view,
      sequence: offersSequenceView(front),
      replay: shown.headed ? (model.scenarios ?? []).some(hasReplay) : hasReplay(shown.scenario),
    };
  const { on, sequence, replay } = said.current;
  const choose = (chosen: ScenarioView) => {
    followed.explorer.view(chosen);
    navigation.record(false);
  };
  return (
    <>
      {(front ? FRONT_ORDER : BACK_ORDER).map((one) => (
        <button
          type="button"
          data-view={one}
          class={one === on ? 'on' : undefined}
          hidden={(one === 'sequence' && !sequence) || (one === 'replay' && !replay)}
          data-i18n={`view.${one}`}
          onClick={() => choose(one)}
        >
          {translateKey(`view.${one}`)}
        </button>
      ))}
    </>
  );
}
