import type { Adapters } from '@semantic-cucumber/system/adapters';
import { narrativeRoleOf } from '../../vocabulary/steps/narrative-role';
import type { ReplayKeyframe } from '../../model/facts/run/execution';
import { landmarksLog } from './landmarks-log';
import { declaredScopes, noteDeclaredSelectors } from '../front/elements/declared-containers';
import { pageScopesLog } from './page-scopes-log';
import { uiOpenings } from '../use-cases/ui-openings';
import { screenAccess } from '../front/screen-access';
import { browserSessions } from '../front/browser-session';
import { identityOf, type PickledScenario, type ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { ReplayRecorder } from './replay-recorder';

/** What Cucumber gives of a scenario before its first step. */
export interface ReplayScenarioParameter extends PickledScenario {
  readonly pickle?: PickledScenario['pickle'] & {
    readonly steps?: readonly { readonly id?: string }[];
  };
}

/** What Cucumber gives of a step around its execution. */
export interface ReplayStepParameter {
  readonly pickleStep?: { readonly id?: string; readonly type?: string };
  readonly result?: { readonly status?: string };
}

export interface ReplayDependencies {
  readonly before: (handler: (parameter: ReplayScenarioParameter) => void) => void;
  readonly beforeStep: (handler: (parameter: ReplayStepParameter) => void) => void;
  readonly afterStep: (handler: (parameter: ReplayStepParameter) => Promise<void>) => void;
  readonly after: (handler: (parameter: ReplayScenarioParameter) => void) => void;
  readonly afterAll: (options: { readonly timeout: number }, handler: () => Promise<void>) => void;
  /** Tells the name of each event about to be pushed to the system under test. */
  readonly beforeMessagePublished: (handler: (eventName: string, channel: string | undefined) => Promise<void>) => void;
  /** The browser's replay capture, undefined when nothing captures (back-end corpus, opt-out). */
  readonly capture: () => Adapters.ReplayCapture | undefined;
  readonly recordReplay: (scenario: ScenarioIdentity, keyframes: readonly ReplayKeyframe[]) => void;
  readonly recordAssets: (assets: Adapters.ReplayAssets) => void;
  readonly beginStepReads: () => void;
  /** What the step that just ran read on screen — none means it deserves no keyframe. */
  readonly outcomeOfStep: () => { readonly onScreen: boolean; readonly highlights: readonly Adapters.OutcomeHighlight[] };
}

const ASSETS_COLLECTION_TIMEOUT_MS = 60_000;

/**
 * Records each front scenario's keyframes: those the client takes before each gesture, plus one after each `Then`
 * that read the screen — the state the assertion waited for, with what it read marked. A `Then` on an API or a bus is
 * no stop in the replay. Costs nothing when no capture is enabled.
 */
export function installReplay(deps: ReplayDependencies): void {
  const recorder = new ReplayRecorder({
    startingPage: () => deps.capture()?.startingPage(),
    useCasePlaying: () => uiOpenings.playing(),
    actingNow: () => screenAccess.actingNow(),
    actorSigningIn: () => browserSessions.actorSigningIn(),
  });
  let subscribed: Adapters.ReplayCapture | undefined;
  let stepIndexById = new Map<string, number>();

  deps.before((parameter) => {
    const capture = deps.capture();
    if (capture === undefined) return;
    if (subscribed !== capture) {
      capture.onKeyframe((keyframe) => recorder.accept(keyframe));
      capture.onLandmark((locator, url) => recorder.acceptLandmark(locator, url));
      subscribed = capture;
    }
    noteDeclaredSelectors(capture);
    stepIndexById = new Map((parameter.pickle?.steps ?? []).map((step, index) => [step.id ?? '', index]));
    recorder.begin();
  });

  deps.beforeStep((parameter) => {
    deps.beginStepReads();
    const index = stepIndexById.get(parameter.pickleStep?.id ?? '');
    if (index === undefined) return;
    recorder.enterStep(index, narrativeRoleOf(parameter.pickleStep?.type));
  });

  deps.afterStep(async (parameter) => {
    const capture = deps.capture();
    if (capture !== undefined) await captureStepOutcome(capture, parameter, deps, recorder);
    recorder.leaveStep();
  });

  // An event pushed to the page is the scenario's input as much as a click: its arrival gets a keyframe.
  deps.beforeMessagePublished(async (eventName, channel) => {
    await deps.capture()?.beforeMessageReceived(eventName, channel);
  });

  deps.after((parameter) => {
    const landmarks = recorder.takeLandmarks();
    if (landmarks.length > 0) landmarksLog.record(identityOf(parameter), landmarks);
    const keyframes = recorder.end();
    if (keyframes.length > 0) {
      deps.recordReplay(identityOf(parameter), keyframes);
      pageScopesLog.record(identityOf(parameter), declaredScopes());
    }
  });

  // Each asset is bounded (ASSET_DEADLINE_MS), but a sheet leads to its fonts, then those to nothing
  // more: a few rounds of downloads, far past Cucumber's 5 s default for a hook.
  deps.afterAll({ timeout: ASSETS_COLLECTION_TIMEOUT_MS }, async () => {
    const capture = deps.capture();
    if (capture !== undefined) deps.recordAssets(await capture.assets());
  });
}

async function captureStepOutcome(capture: Adapters.ReplayCapture, parameter: ReplayStepParameter, deps: ReplayDependencies, recorder: ReplayRecorder): Promise<void> {
  // A skipped step asserted nothing: there is no state it waited for to show.
  const outcome = parameter.pickleStep?.type === 'Outcome' && parameter.result?.status !== 'SKIPPED' ? deps.outcomeOfStep() : undefined;
  // A failing step shows the screen it failed on, whatever its kind: a gesture that never
  // happened leaves no keyframe of its own, and the replay would stop short of the failure.
  const failed = parameter.result?.status === 'FAILED';
  if (outcome?.onScreen !== true && !failed) return;
  await screenAccess.settle();
  const keyframe = await capture.captureOutcome(outcome?.onScreen === true ? outcome.highlights : undefined);
  if (keyframe !== undefined) recorder.accept(keyframe, failed);
}
