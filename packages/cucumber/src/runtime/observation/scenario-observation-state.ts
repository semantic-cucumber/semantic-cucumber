import type { StepPhase } from '../../model/facts/run/observed-run';
import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { phaseOf } from './step-place';

export type ActionGroupMove = 'opens' | 'closes' | 'stays';

/** Where the observation of the playing scenario stands: what it already marked, and how far it went. */
export class ScenarioObservationState {
  private playing: ScenarioIdentity | undefined;
  private formerChecks = false;
  // Once, at the first act: after the `Given` (their seed is not the act's effect), before the act writes.
  private actMarked = false;
  // Once, before the first `Given`: after the project's setup, so the diff gives the scenario only what its `Given` set.
  private seedMarked = false;
  // Opened at the first step, not in the Before: the project's Before hooks run after the library's, and what a legacy
  // suite empties there would land on its first Given.
  private stepWindowOpen = false;
  // The mark is taken on entering a run of action steps, never at each step: two consecutive `When` are one arc. An
  // interleaved When · Then · When · Then counts two, and the second `Then` does not see again what the first asserted.
  private inActionGroup = false;
  private stepsLeft = 0;
  private stepsEnded = 0;
  private phase: StepPhase | undefined;

  begin(scenario: ScenarioIdentity, stepCount: number, checksUnseen: boolean): void {
    this.playing = scenario;
    this.formerChecks = checksUnseen;
    this.actMarked = false;
    this.seedMarked = false;
    this.stepWindowOpen = false;
    this.stepsLeft = stepCount;
    this.stepsEnded = 0;
    this.phase = undefined;
  }

  get scenario(): ScenarioIdentity | undefined {
    return this.playing;
  }

  /** From the When on, a step plays a former body, whose checks the observation cannot see. */
  get checksUnseen(): boolean {
    return this.formerChecks;
  }

  get actBaselined(): boolean {
    return this.actMarked;
  }

  /** True at the scenario's first step only. */
  opensStepWindow(): boolean {
    if (this.stepWindowOpen) return false;
    this.stepWindowOpen = true;
    return true;
  }

  needsSeedBaseline(type: string | undefined): boolean {
    return type === 'Context' && !this.seedMarked;
  }

  seedBaselineTaken(): void {
    this.seedMarked = true;
  }

  actBaselineTaken(): void {
    this.actMarked = true;
  }

  enterStepOfKind(isAction: boolean): ActionGroupMove {
    const move: ActionGroupMove = isAction === this.inActionGroup ? 'stays' : isAction ? 'opens' : 'closes';
    this.inActionGroup = isAction;
    return move;
  }

  /** The rank of the step being played among those of the scenario, from zero. */
  get stepRank(): number {
    return this.stepsEnded;
  }

  /** The steps still to play; zero or below once the last one ended, or when the count was unknown. */
  stepEnded(): number {
    this.stepsEnded += 1;
    this.stepsLeft -= 1;
    return this.stepsLeft;
  }

  /** A step written with `*` takes the phase of the step before it. */
  phaseOfStep(type: string | undefined): StepPhase {
    this.phase = phaseOf(type, this.phase);
    return this.phase;
  }

  close(): void {
    this.inActionGroup = false;
  }
}
