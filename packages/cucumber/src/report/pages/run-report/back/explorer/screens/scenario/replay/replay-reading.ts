import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import type { MessageKey } from '../../../../../../../../i18n/catalogs';
import type { Translate } from '../../../../../../../../i18n/translate';
import { replayScreenOf, type ReplayReading, type ReplayScenarioReading, type ReplayScreen, type ReplayScreenLabels } from './replay-screen-view';

import { elementGesture } from '../../../../../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { createReplayAnimator } from './replay-animation';
import type { Translate as ReportTranslate } from '../../../../../../../shell/start/page-context';

/** A scenario as the replay reads it: what joins it to its run, and what its poster and its steps show. */
export type ReplayScenario = ReplayScenarioReading & { readonly key?: string; readonly feature: string; readonly scenario: string };

interface ReplayRun {
  readonly replay?: ReplayReading & { readonly frames: readonly unknown[] };
  readonly observedEffects?: readonly { readonly system: string }[];
}

const runOf = (model: ReportModel, scenario: ReplayScenario): ReplayRun | undefined =>
  (model.execution as unknown as { readonly byScenario: Readonly<Record<string, ReplayRun | undefined>> } | null | undefined)?.byScenario[
    runKeyOf(scenario as never)
  ];

/** The replay a run recorded for a scenario; none without a run, or for a scenario that recorded none. */
export function replayOfScenario(model: ReportModel, scenario: ReplayScenario): NonNullable<ReplayRun['replay']> | null {
  return model.execution ? (runOf(model, scenario)?.replay ?? null) : null;
}

/** What the run saw the scenario produce: the replay marks a step that sent something from the page. */
export function observedOf(model: ReportModel, scenario: ReplayScenario): readonly { readonly system: string }[] {
  return model.execution ? (runOf(model, scenario)?.observedEffects ?? []) : [];
}

/** The words the replay's screen takes from the animator and from the pages of the front, in the reader's language. */
function replayLabelsOf(model: ReportModel, translate: ReportTranslate): ReplayScreenLabels {
  const animator = createReplayAnimator();
  const say = translate as Translate<MessageKey>;
  return {
    targetSaid: (locator) => animator.describeTarget(locator as never, say),
    targetName: (locator) => animator.targetName(locator as never),
    displayedAddress: animator.displayedAddress,
    // A click on an element's own part says what it did: it confirms the dialog, it chooses the tab.
    gestureMeaning: (locator) => elementGesture(locator as never, (model.pages ?? []) as never, say),
  };
}

/** The replay of a scenario as its player shows it, or what the view says of a scenario without one. */
export function replayScreenFor(model: ReportModel, scenario: ReplayScenario, translate: ReportTranslate): ReplayScreen {
  return replayScreenOf(scenario, replayOfScenario(model, scenario), observedOf(model, scenario), replayLabelsOf(model, translate));
}
