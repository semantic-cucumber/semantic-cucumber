import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import type { Landmark, ReplayKeyframe } from '../../model/facts/run/execution';
import type { ActRecord } from '../../model/facts/run/observed-run';

export interface ScreenMoment {
  /** The app's default page, where a scenario opening on a navigation starts from. */
  readonly startingPage?: () => Adapters.DomKeyframe | undefined;
  /** The use case of the screen playing, which the page crossing reads. */
  readonly useCasePlaying?: () => string | undefined;
  /** Who acts on the screen and as what, which the access matrix reads. */
  readonly actingNow?: () => ActRecord | undefined;
  /** Who is signing in: its pages are crossed by no use case, and nobody acts there yet. */
  readonly actorSigningIn?: () => string | undefined;
}

/**
 * Ties each keyframe of a scenario to the step running when it was taken, so the replay can
 * follow the Gherkin line by line. A keyframe outside any step (a project hook) belongs to none
 * and is dropped rather than attributed to the wrong one.
 */
export class ReplayRecorder {
  constructor(private readonly moment: ScreenMoment = {}) {}

  private keyframes: ReplayKeyframe[] = [];
  private landmarks: Landmark[] = [];
  private currentStep: { readonly index: number; readonly role?: NarrativeRole } | undefined;
  private recording = false;

  begin(): void {
    this.keyframes = [];
    this.landmarks = [];
    this.currentStep = undefined;
    this.recording = true;
  }

  acceptLandmark(locator: Landmark['locator'], url: string): void {
    if (!this.recording || this.currentStep === undefined) return;
    this.landmarks.push({ step: this.currentStep.index, locator, url });
  }

  /** The targets the scenario waited for, in order; taken once. */
  takeLandmarks(): readonly Landmark[] {
    const taken = this.landmarks;
    this.landmarks = [];
    return taken;
  }

  enterStep(index: number, role?: NarrativeRole): void {
    this.currentStep = { index, ...(role !== undefined ? { role } : {}) };
  }

  leaveStep(): void {
    this.currentStep = undefined;
  }

  accept(keyframe: Adapters.DomKeyframe, failed = false): void {
    if (!this.recording || this.currentStep === undefined) return;
    const opening = this.keyframes.length === 0 ? startFrom(keyframe, this.moment.startingPage?.()) : keyframe;
    const signingIn = this.moment.actorSigningIn?.();
    const useCase = signingIn === undefined ? this.moment.useCasePlaying?.() : undefined;
    const act = signingIn === undefined ? this.moment.actingNow?.() : undefined;
    this.keyframes.push({
      ...(useCase !== undefined ? { useCase } : {}),
      ...(act !== undefined ? { act } : {}),
      ...(signingIn !== undefined ? { signingIn } : {}),
      ...opening,
      step: this.currentStep.index,
      ...(this.currentStep.role !== undefined ? { role: this.currentStep.role } : {}),
      ...(failed ? { failed: true as const } : {}),
    });
  }

  /** The scenario's keyframes, in capture order; recording stops until the next `begin`. */
  end(): readonly ReplayKeyframe[] {
    const recorded = this.keyframes;
    this.keyframes = [];
    this.currentStep = undefined;
    this.recording = false;
    return recorded;
  }
}

/**
 * A scenario that opens with a navigation starts from the app's default page: the browser outlives
 * scenarios, so the page captured before that navigation is the previous one's leftover — never shown
 * as this scenario's. Without a default page of the same app, it starts from a blank one at its address.
 */
function startFrom(keyframe: Adapters.DomKeyframe, defaultPage: Adapters.DomKeyframe | undefined): Adapters.DomKeyframe {
  const destination = keyframe.gesture?.verb === 'navigate' ? keyframe.gesture.value : undefined;
  if (destination === undefined) return keyframe;
  const origin = new URL(destination).origin;
  // The inventory and what the screen told describe the screen: they go with the snapshot they were taken on.
  const { interactives: _leftover, screen: _toldOfTheLeftover, ...gesture } = keyframe;
  if (defaultPage !== undefined && new URL(defaultPage.url).origin === origin) {
    const { url, viewport, scroll, snapshot, interactives, screen } = defaultPage;
    return { ...gesture, url, viewport, scroll, snapshot, ...(interactives !== undefined ? { interactives } : {}), ...(screen !== undefined ? { screen } : {}) };
  }
  return { ...gesture, url: `${origin}/`, scroll: { x: 0, y: 0 }, snapshot: null };
}
