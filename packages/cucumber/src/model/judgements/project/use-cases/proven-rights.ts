import type { Branch, ScenarioReference } from '../../../branches';
import type { ContextOutcome, PermissionContext, Right } from '../model';
import { buildContexts, contextKeyOf } from './contexts';
import { rightsOf, type GrantOf } from './rights';
import { provesSomething, unprovenFieldsOf, type PlayProof, type ProofOfPlay } from './scenario-proof';

export interface RouteGroup {
  readonly branches: readonly Branch[];
  readonly trigger: string | undefined;
  readonly reserved: boolean;
}

export interface ProvenRouteReading {
  readonly credited: (branch: Branch) => Branch;
  readonly grantOf: GrantOf;
  readonly proofOfPlay: ProofOfPlay;
  readonly outcomesOf: (key: string) => readonly string[];
}

export interface ProvenRoute {
  readonly rights: Right[];
  readonly contexts: PermissionContext[];
}

interface Play {
  readonly branch: Branch;
  readonly scenario: ScenarioReference;
  readonly proof: PlayProof;
}

export function provenBranchesOf(group: RouteGroup, { credited, proofOfPlay, outcomesOf }: ProvenRouteReading): Branch[] {
  return group.branches.flatMap((branch) => {
    const played = branch.played.filter((scenario) => provesSomething(proofOfPlay(scenario, group.trigger)));
    if (played.length === 0) return [];
    const proven = played.length === branch.played.length ? branch : { ...branch, played, outcomes: [...new Set(played.flatMap((scenario) => outcomesOf(scenario.key)))].sort() };
    return [group.reserved ? credited(proven) : proven];
  });
}

/**
 * A right reads what passed scenarios proved; when none of the actor's passed, what the others expect stays apart,
 * not proven. Written without a run, as before. A success written out of scope expects nothing an effect measured.
 */
export function provenRouteOf(groups: readonly RouteGroup[], reading: ProvenRouteReading): ProvenRoute {
  const { credited, grantOf, proofOfPlay, outcomesOf } = reading;
  const written = groups.flatMap((group) => group.branches.map((branch) => (group.reserved ? credited(branch) : branch)));
  const proven = groups.flatMap((group) => provenBranchesOf(group, reading));
  const plays: Play[] = groups.flatMap((group) => group.branches.flatMap((branch) => branch.played.map((scenario) => ({ branch, scenario, proof: proofOfPlay(scenario, group.trigger) }))));
  const playsOfActor = groupedBy(plays, (play) => play.branch.actor);
  const playsOfContext = groupedBy(plays, (play) => contextKeyOf(play.branch));
  const playsWriting = (key: string, code: string) => (playsOfContext.get(key) ?? []).filter((play) => outcomesOf(play.scenario.key).includes(code));
  return {
    rights: provenRightsOf(rightsOf(proven, grantOf), rightsOf(written, expectedGrantOf), (actor) => (playsOfActor.get(actor) ?? []).map((play) => play.proof)),
    contexts: provenContextsOf(buildContexts(proven, grantOf), buildContexts(written, expectedGrantOf), (key, code) => playsWriting(key, code).map((play) => play.proof)),
  };
}

const expectedGrantOf: GrantOf = (branch) => (branch.scopeRelation === 'outOfScope' ? 'unmeasured' : 'allowed');

function groupedBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const grouped = new Map<string, Item[]>();
  for (const item of items) grouped.set(keyOf(item), [...(grouped.get(keyOf(item)) ?? []), item]);
  return grouped;
}

function provenRightsOf(proven: readonly Right[], expected: readonly Right[], playsOf: (actor: string) => readonly PlayProof[]): Right[] {
  const provenOf = new Map(proven.map((right) => [right.actor, right]));
  return expected.map((right) => provenOf.get(right.actor) ?? unprovenRightOf(right, playsOf(right.actor)));
}

function unprovenRightOf(written: Right, plays: readonly PlayProof[]): Right {
  const because = unprovenFieldsOf(plays);
  if (because === undefined || written.grant === 'unknown' || written.grant === 'unproven') return written;
  return { actor: written.actor, grant: 'unproven', reason: null, expected: { grant: written.grant, reason: written.reason }, ...because };
}

function provenContextsOf(proven: readonly PermissionContext[], written: readonly PermissionContext[], playsOf: (key: string, code: string) => readonly PlayProof[]): PermissionContext[] {
  const provenOf = new Map(proven.map((context) => [contextKeyOf(context), context]));
  return written.map((context) => {
    const key = contextKeyOf(context);
    const provenOutcomes = provenOf.get(key)?.outcomes ?? [];
    return { ...context, outcomes: context.outcomes.map((outcome) => provenOutcomes.find((each) => each.code === outcome.code) ?? unprovenOutcomeOf(outcome, playsOf(key, outcome.code))) };
  });
}

function unprovenOutcomeOf(written: ContextOutcome, plays: readonly PlayProof[]): ContextOutcome {
  const because = unprovenFieldsOf(plays);
  if (because === undefined || written.grant === 'unproven') return written;
  return { code: written.code, grant: 'unproven', reason: null, expected: { grant: written.grant, reason: written.reason }, ...because };
}
