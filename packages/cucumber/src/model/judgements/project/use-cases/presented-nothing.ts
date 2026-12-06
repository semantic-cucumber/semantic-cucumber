import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import type { Branch, ScenarioReference } from '../../../branches';
import type { ScenarioRun } from '../../../facts/run/execution';
import type { ActRecord } from '../../../facts/run/observed-run';
import { httpCodeMeaning } from '../http-answers/http-code-meaning';
import type { RunsOf } from '../run/run-reading';

export type MeasuredPresentation = 'presentedNothing' | 'signedInThroughTheForm' | 'presented';

/**
 * The images of a screen place each act within the use case playing; without them, the scenario's acts stand for it.
 * One act with credentials is enough to keep the actor's right, since the run does not tell which act the use case made.
 * Undefined when nothing was measured: a model older than the measure keeps what the declarations say.
 */
export function measuredPresentationOf(runs: readonly ScenarioRun[], actor: string, useCase: string): MeasuredPresentation | undefined {
  const acts = runs.flatMap((run) => actsWhilePlaying(run, actor, useCase));
  if (acts.length === 0) return undefined;
  if (acts.some((act) => act.throughSignIn === true)) return 'signedInThroughTheForm';
  return acts.every((act) => !act.authenticated) ? 'presentedNothing' : 'presented';
}

/**
 * A declared anonymous actor presenting nothing is what it says it is: its success on a reserved use case is the leak
 * the report shows under its name. Any other kind presenting nothing is a caller without a token let through.
 */
export function presentedNothingDespiteItsKind(presentation: MeasuredPresentation | undefined, kind: ActorKind | undefined): boolean {
  return presentation === 'presentedNothing' && kind !== 'anonymous';
}

/** Signed in through a form under test, the actor held an identity nobody declared: no right of its name either. */
export function heldNoDeclaredIdentity(presentation: MeasuredPresentation | undefined, kind: ActorKind | undefined): boolean {
  return presentation === 'signedInThroughTheForm' || presentedNothingDespiteItsKind(presentation, kind);
}

function actsWhilePlaying(run: ScenarioRun, actor: string, useCase: string): readonly ActRecord[] {
  const imaged = (run.replay ?? []).flatMap((frame) => (frame.useCase === useCase && frame.act?.actor === actor ? [frame.act] : []));
  return imaged.length > 0 ? imaged : (run.acts ?? []).filter((act) => act.actor === actor);
}

export type ScenarioPresentationOf = (scenario: ScenarioReference, actor: string) => MeasuredPresentation | undefined;

/** Two scenarios are two calls: each is measured on its own, lest one with a token hide one without. */
export function scenarioPresentationOf(runsOf: RunsOf, useCase: string): ScenarioPresentationOf {
  return (scenario, actor) => measuredPresentationOf(runsOf([scenario]), actor, useCase);
}

export interface RouteAdmissions {
  readonly withoutCredentials: (branch: Branch) => boolean;
  /** A possible leak only a call without a token made is no doing of the actor named: the runs read are theirs alone. */
  readonly credited: (branch: Branch) => Branch;
}

interface RouteAdmissionReading {
  readonly useCase: string;
  readonly runsOf: RunsOf;
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
  readonly outcomesOf: (key: string) => readonly string[];
}

export function routeAdmissionsOf({ useCase, runsOf, actorKinds, outcomesOf }: RouteAdmissionReading): RouteAdmissions {
  const presentationOf = scenarioPresentationOf(runsOf, useCase);
  const succeeded = (outcome: string): boolean => httpCodeMeaning(outcome) === 'success';
  return {
    withoutCredentials: (branch) =>
      branch.played.some(
        (scenario) => outcomesOf(scenario.key).some(succeeded) && presentedNothingDespiteItsKind(presentationOf(scenario, branch.actor), actorKinds?.[branch.actor]),
      ),
    credited: (branch) => {
      const held = branch.played.filter((scenario) => !heldNoDeclaredIdentity(presentationOf(scenario, branch.actor), actorKinds?.[branch.actor]));
      if (held.length === branch.played.length) return branch;
      const outcomes = new Set([...held.flatMap((scenario) => outcomesOf(scenario.key)), ...branch.outcomes.filter((outcome) => !succeeded(outcome))]);
      return { ...branch, outcomes: [...outcomes].sort(), played: held };
    },
  };
}
