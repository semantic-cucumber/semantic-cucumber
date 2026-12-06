import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import { UNREAD_ACCESS, type HttpAccess } from '../../../../vocabulary/outcome-kind';
import type { Branch, ScenarioReference } from '../../../branches';
import type { ScenarioModel } from '../../../scenario-model';
import { proofUnderPosedFailure, type CaseProof } from '../cases/case-proof';
import { classifyUiScenario, outageNeverMet, type UiCaseKind } from '../cases/ui-checklists';
import type { Right } from '../model';
import type { RunsOf } from '../run/run-reading';
import { heldNoDeclaredIdentity, presentedNothingDespiteItsKind, scenarioPresentationOf } from './presented-nothing';
import { verdict } from './rights';
import { provesSomething, unprovenFieldsOf, type PlayProof } from './scenario-proof';

export interface ScreenPlay {
  readonly kind: UiCaseKind;
  readonly proof: PlayProof;
}

export type ScreenPlayOf = (branch: Branch, scenario: ScenarioReference) => ScreenPlay | undefined;

export interface ScreenPlayReading {
  readonly useCase: string;
  readonly modelOf: ReadonlyMap<string, ScenarioModel>;
  readonly access: HttpAccess | undefined;
  readonly proofOf: (key: string) => CaseProof | undefined;
  readonly runsOf: RunsOf;
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
}

export interface ScreenPlays {
  readonly playOf: ScreenPlayOf;
  readonly admitsWithoutCredentials: (branches: readonly Branch[]) => boolean;
}

/**
 * Classified and proven as the cases of the use case classify and prove it, so that the rights tell the cases' story.
 * One exception: on a reserved use case, an actor that held no declared identity, signed in through a sign-in under test
 * or presenting nothing, gets through with no right of the actor named. The case stays proven, and its refusals count.
 */
export function screenPlaysOf({ useCase, modelOf, access, proofOf, runsOf, actorKinds }: ScreenPlayReading): ScreenPlays {
  const declaredAccess = access ?? UNREAD_ACCESS;
  const reserved = declaredAccess === 'authenticated' || declaredAccess === 'restricted';
  const presentationOf = scenarioPresentationOf(runsOf, useCase);
  const classifiedPlay: ScreenPlayOf = (_branch, scenario) => {
    const model = modelOf.get(scenario.key);
    if (model === undefined) return undefined;
    const kind = classifyUiScenario(model, declaredAccess, { runsOf, actorKinds });
    const proof = proofUnderPosedFailure(proofOf(scenario.key), outageNeverMet(model, kind));
    return { kind, proof: { proof, waysNotPlayed: [], scenarioNotPlayed: proof === 'notPlayed' } };
  };
  return {
    playOf: (branch, scenario) => {
      const play = classifiedPlay(branch, scenario);
      if (play?.kind === 'nominal' && reserved && heldNoDeclaredIdentity(presentationOf(scenario, branch.actor), actorKinds?.[branch.actor])) return undefined;
      return play;
    },
    admitsWithoutCredentials: (branches) =>
      reserved &&
      branches.some((branch) =>
        branch.played.some((scenario) => {
          const play = classifiedPlay(branch, scenario);
          return play?.kind === 'nominal' && provesSomething(play.proof) && presentedNothingDespiteItsKind(presentationOf(scenario, branch.actor), actorKinds?.[branch.actor]);
        }),
      ),
  };
}

// A screen answers no status code: each case stands for the answer a back gives it, so both judge by one priority.
const ANSWER_OF_CASE: Readonly<Record<UiCaseKind, string>> = {
  nominal: '200',
  unauthenticated: '401',
  credentialsRefused: '401',
  forbidden: '403',
  businessRefusal: '422',
  outage: '503',
};

const NO_OWNERSHIP = { possibleLeak: false, neutralised: false, unmeasured: false } as const;

interface ScreenTally {
  readonly codes: Set<string>;
  roleRefused: boolean;
}

export function screenRightsOf(branches: readonly Branch[], playOf: ScreenPlayOf): Right[] {
  const byActor = new Map<string, { proven: ScreenTally; written: ScreenTally; proofs: ScreenPlay['proof'][]; provedOne: boolean }>();
  for (const branch of branches) {
    const aggregate = byActor.get(branch.actor) ?? { proven: emptyTally(), written: emptyTally(), proofs: [], provedOne: false };
    for (const scenario of branch.played) {
      const play = playOf(branch, scenario);
      if (play === undefined) continue;
      tallied(aggregate.written, play.kind, branch.rolesExplicit);
      aggregate.proofs.push(play.proof);
      if (!provesSomething(play.proof)) continue;
      tallied(aggregate.proven, play.kind, branch.rolesExplicit);
      aggregate.provedOne = true;
    }
    byActor.set(branch.actor, aggregate);
  }
  return [...byActor.entries()]
    .map(([actor, { proven, written, proofs, provedOne }]): Right => {
      if (provedOne || proofs.length === 0) return { actor, ...verdictOf(proven), ...refusedElsewhereOf(proven) };
      const expected = verdictOf(written);
      const because = unprovenFieldsOf(proofs);
      if (because === undefined || expected.grant === 'unknown' || expected.grant === 'unproven') return { actor, ...verdictOf(proven) };
      return { actor, grant: 'unproven', reason: null, expected: { grant: expected.grant, reason: expected.reason }, ...because };
    })
    .sort((a, b) => a.actor.localeCompare(b.actor));
}

const REFUSALS = ['401', '403'] as const;

// A screen has no context to carry a code: without them beside the right, an allowed cell would hide a proven refusal.
function refusedElsewhereOf(tally: ScreenTally): Pick<Right, 'refusedElsewhere'> {
  if (!tally.codes.has(ANSWER_OF_CASE.nominal)) return {};
  const refusals = REFUSALS.filter((code) => tally.codes.has(code)).map((code) => ({ code, reason: code === '401' ? ('auth' as const) : null }));
  return refusals.length === 0 ? {} : { refusedElsewhere: refusals };
}

function emptyTally(): ScreenTally {
  return { codes: new Set<string>(), roleRefused: false };
}

function tallied(tally: ScreenTally, kind: UiCaseKind, rolesExplicit: boolean): void {
  tally.codes.add(ANSWER_OF_CASE[kind]);
  if (kind === 'forbidden' && rolesExplicit) tally.roleRefused = true;
}

function verdictOf(tally: ScreenTally): Pick<Right, 'grant' | 'reason'> {
  return verdict(tally.codes, { roleRefused: tally.roleRefused, scopeRefused: false, hiddenOutOfScope: false }, NO_OWNERSHIP);
}
