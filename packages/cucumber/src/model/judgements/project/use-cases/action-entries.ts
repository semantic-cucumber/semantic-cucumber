import type { ActorKind } from '../../../../analysis/declarations/actor-kinds';
import type { SystemFamily } from '../../../../analysis/declarations/families';
import { UNREAD_ACCESS, type HttpAccess } from '../../../../vocabulary/outcome-kind';
import type { Branch, buildBranches } from '../../../branches';
import type { OutboundEffect, ScenarioModel, StateEffect } from '../../../scenario-model';
import { scenarioProofs } from '../cases/case-proof';
import type { UseCaseChecklists } from '../cases/use-case-checklists';
import type { ActionEntry, PermissionContext, ReportEffect, Right } from '../model';
import type { buildOutbound } from '../outbound';
import type { ReportRuns } from '../run/run-reading';
import { accessFindingOf, type AccessFinding, type DeclaredEntries } from './access-signals';
import { buildContexts } from './contexts';
import { dependenciesByAction } from './dependencies';
import { routeAdmissionsOf, type RouteAdmissions } from './presented-nothing';
import { provenBranchesOf, provenRouteOf, type RouteGroup } from './proven-rights';
import { rightsOf, successGrant, type GrantOf } from './rights';
import { proofOfPlayOf, type ProofOfPlay } from './scenario-proof';
import { screenPlaysOf, screenRightsOf, type ScreenPlays } from './screen-rights';
import type { UseCaseIndex } from './use-case-index';

export interface ActionJudgement {
  readonly models: readonly ScenarioModel[];
  readonly index: UseCaseIndex;
  readonly checklists: UseCaseChecklists;
  readonly branches: ReturnType<typeof buildBranches>;
  /** The branches of a use case its scenarios played through one trigger, or through none. */
  readonly branchesThrough: (action: string, trigger: string | undefined) => readonly Branch[];
  readonly outbound: ReturnType<typeof buildOutbound>;
  readonly stateChanges: ReadonlyMap<string, readonly StateEffect[]>;
  readonly families: readonly SystemFamily[];
  readonly runs: ReportRuns;
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
}

/** One entry per named use case: its rights and contexts, its checklists, its effects and its dependencies. */
export function buildActionEntries({ models, index, checklists, branches, branchesThrough, outbound, stateChanges, families, runs, actorKinds }: ActionJudgement): ActionEntry[] {
  const branchesOf = new Map(branches.map((b) => [b.action, b.branches]));
  const proofOf = scenarioProofs(runs.reference);
  const casesOf = checklists.casesProvenBy(proofOf);
  const judgedByARun = runs.reference !== undefined && runs.reference.length > 0;
  const dependenciesOf = dependenciesByAction(models, families, runs.runsOf);
  const effectsOf = effectsByAct(outbound, families);
  const modelOf = new Map(models.map((model) => [model.key, model]));
  const outcomesOf = (key: string): readonly string[] => modelOf.get(key)?.outcomes ?? [];
  return index.names.filter((name) => !index.isRawRequest(name)).map((name) => {
    const actionBranches = branchesOf.get(name) ?? [];
    const routes = index.routesOf(name);
    const access = index.accessOf(name);
    const readOnly = index.isRead(name);
    const grantOf = (branch: Branch) => successGrant(branch, runs.runsOf, readOnly);
    const ofTheScreen = index.isOfTheScreen(name);
    const screenAccess = index.screenAccessOf(name);
    const proofOfPlay = proofOfPlayOf({ action: name, modelOf, playedThrough: (model, action, trigger) => checklists.playedThrough(model, action, trigger), proofOf });
    const { rights, contexts, entries } = ofTheScreen
      ? screenAccessJudgement(actionBranches, screenPlaysOf({ useCase: name, modelOf, access: screenAccess, proofOf, runsOf: runs.runsOf, actorKinds }), screenAccess, grantOf)
      : routeAccessJudgement({ name, branches: actionBranches, index, branchesThrough, grantOf, admissions: routeAdmissionsOf({ useCase: name, runsOf: runs.runsOf, actorKinds, outcomesOf }), proofOfPlay, outcomesOf });
    const cases = checklists.httpCasesOf(name, casesOf, judgedByARun);
    const eventCases = checklists.eventCasesOf(name, proofOf);
    const uiCases = checklists.uiCasesOf(name, proofOf, actorKinds);
    const openedPages = index.screenPagesOf(name);
    const accessFinding = accessFindingOf(ofTheScreen ? (uiCases ?? []) : cases, entries, actorKinds);
    return {
      name,
      constant: index.constantOf(name),
      domain: index.domainOf(name),
      branches: actionBranches,
      rights,
      contexts,
      effects: effectsOf.get(name) ?? [],
      stateChanges: stateChanges.get(name) ?? [],
      cases,
      ...(eventCases === undefined ? {} : { eventCases }),
      ...(uiCases === undefined ? {} : { uiCases }),
      ...(openedPages === undefined ? {} : { openedPages }),
      dependencies: dependenciesOf.get(name) ?? [],
      ...(access === undefined ? {} : { access }),
      ...accessFieldsOf(accessFinding, (trigger) => index.triggerRoutesOf(name, trigger)),
      ...(routes.length === 0 ? {} : { routes }),
      readOnly,
    };
  });
}

function effectsByAct(outbound: ReturnType<typeof buildOutbound>, families: readonly SystemFamily[]): Map<string, ReportEffect[]> {
  // Matching a system's family declaration means the system itself was observed, not one of its operations.
  const isGeneric = (e: OutboundEffect): boolean => families.some((f) => f.system === e.system && f.family === e.family && f.label === e.label);
  return new Map(outbound.attributed.map((a) => [a.act, a.effects.map((e) => ({ ...e, generic: isGeneric(e) }))]));
}

function accessFieldsOf(finding: AccessFinding | undefined, routesOf: (trigger: string) => string[]): Pick<ActionEntry, 'accessSignal' | 'accessTrigger'> {
  if (finding === undefined) return {};
  return finding.trigger === undefined ? { accessSignal: finding.signal } : { accessSignal: finding.signal, accessTrigger: { name: finding.trigger, routes: routesOf(finding.trigger) } };
}

interface AccessJudgement {
  readonly rights: Right[];
  /** Read from the same branches and proofs as the rights, so that the sheet tells one story. */
  readonly contexts: PermissionContext[];
  readonly entries: DeclaredEntries;
}

// A screen declares one access on its `ui` entry, and proves its refusals by its own cases: read as a route's.
function screenAccessJudgement(branches: readonly Branch[], plays: ScreenPlays, access: HttpAccess | undefined, grantOf: GrantOf): AccessJudgement {
  const rights = screenRightsOf(branches, plays.playOf);
  const admits = plays.admitsWithoutCredentials(branches);
  return {
    rights,
    contexts: buildContexts(branches, grantOf),
    entries: { accessOf: () => access ?? UNREAD_ACCESS, triggers: [undefined], rightsThrough: () => rights, admitsWithoutCredentials: () => admits },
  };
}

interface RouteAccessReading {
  readonly name: string;
  readonly branches: readonly Branch[];
  readonly index: UseCaseIndex;
  readonly branchesThrough: ActionJudgement['branchesThrough'];
  readonly grantOf: GrantOf;
  readonly admissions: RouteAdmissions;
  readonly proofOfPlay: ProofOfPlay;
  readonly outcomesOf: (key: string) => readonly string[];
}

/**
 * On an entry declared reserved, a success where the actor presented nothing proves no right of the actor named: the
 * signal says it. An access not declared asks the question without taking the right away. Each trigger is its own
 * door: when their accesses differ, the rights gather what each credited under its own access. The signal reads what
 * passed scenarios proved alone, since a written 200 the run failed says nothing of the route.
 */
function routeAccessJudgement({ name, branches, index, branchesThrough, grantOf, admissions, proofOfPlay, outcomesOf }: RouteAccessReading): AccessJudgement {
  const triggers = [...index.triggersOf(name), undefined];
  const declaredTriggers = triggers.length > 1 ? triggers.filter((trigger) => trigger !== undefined) : triggers;
  const reservedThrough = (trigger: string | undefined) => isDeclaredReserved(index.triggerAccessOf(name, trigger));
  const groupThrough = (trigger: string | undefined): RouteGroup => ({ branches: triggers.length > 1 ? branchesThrough(name, trigger) : branches, trigger, reserved: reservedThrough(trigger) });
  const sameAccess = new Set(declaredTriggers.map(reservedThrough)).size === 1;
  const groups = sameAccess ? [{ branches, trigger: undefined, reserved: reservedThrough(declaredTriggers[0]) }] : triggers.map(groupThrough);
  const reading = { credited: admissions.credited, grantOf, proofOfPlay, outcomesOf };
  const { rights, contexts } = provenRouteOf(groups, reading);
  return {
    rights,
    contexts,
    entries: {
      accessOf: (trigger) => index.triggerAccessOf(name, trigger),
      triggers,
      rightsThrough: (trigger) => rightsOf(provenBranchesOf(groupThrough(trigger), reading), grantOf),
      admitsWithoutCredentials: (trigger) => provenBranchesOf({ ...groupThrough(trigger), reserved: false }, reading).some(admissions.withoutCredentials),
    },
  };
}

function isDeclaredReserved(access: HttpAccess | undefined): boolean {
  return access === 'authenticated' || access === 'restricted';
}
