import type { UnverifiedKind } from '../../../../../../../../model/facts/run/observed-run';
import type { SuitePlayed } from '../../../../../../../../configuration/project/run-filter';
import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import { hasScope } from '../../../../../../../../model/branch-scope';
import { isOutageOwed } from '../../../../../../../../model/dependencies/dependency-outage';
import { isUnwritten } from '../../../../../../../../model/judgements/project/cases/case-applicability';
import { stacksLeavingOutOf, writtenUnprovenOf } from '../../../../../shared/cases/written-unproven';
import type { CatalogText } from '../../../../../../../../support/view-text';
import type { ActionEntry, ActionDependency, CaseEntry, ContextOutcome, EventCaseEntry, PermissionContext, Right, UnprovenReason } from '../../../../../../../../model/judgements/project/model';
import type { UiCaseEntry } from '../../../../../../../../model/judgements/project/cases/ui-checklists';
import { refusalCauseKey, rightMark, type RightMark } from '../../../../rights/right-marks';
import { outcomeCodeOf, type OutcomeCode } from '../list/use-case-view';
import { scenariosWithOneActOf } from '../../../../../../../../model/judgements/project/migration/scenarios-of-one-act';

/**
 * The sheet of a use case: its figures, its cases, its dependencies, its rights, its contexts, its effects, and what its
 * scenarios touched undeclared. It depends on no gesture: computed when the sheet opens.
 */

export interface UseCaseSheetScenario {
  readonly key?: string;
  readonly feature: string;
  readonly scenario: string;
  readonly actions?: readonly string[];
}

interface UndeclaredRun {
  readonly receivedEvents?: readonly unknown[];
  readonly undeclaredTables?: readonly { readonly database: string; readonly table: string }[];
  readonly undeclaredCalls?: readonly { readonly method: string; readonly path: string }[];
  readonly unverifiedCalls?: Readonly<Record<UnverifiedKind, readonly Route[]>>;
}

export interface UseCaseSheetModel {
  readonly actions: readonly ActionEntry[];
  readonly scenarios?: readonly UseCaseSheetScenario[];
  readonly scenariosWithOneAct?: readonly UseCaseSheetScenario[];
  readonly execution?: { readonly stacks?: readonly string[]; readonly suitePlayed?: SuitePlayed; readonly byScenario: Readonly<Record<string, UndeclaredRun>> } | null;
}

type SheetCaseEntry = CaseEntry | EventCaseEntry | UiCaseEntry;

export type CaseStatus = 'notApplicableNotFound' | 'notApplicableAccess' | 'covered' | 'observed' | 'failed' | 'notPlayed' | 'untested';

export type CaseRowTone = 'obs' | 'row-miss' | '';

export interface SheetCaseRow {
  /** The trigger heading the row, when it starts the cases of another trigger than the row before. */
  readonly trigger?: { readonly name: string; readonly routes: readonly string[] };
  readonly kind: string;
  /** An event's case, said so when the use case has cases of a call too. */
  readonly byEvent: boolean;
  readonly status: CaseStatus;
  /** The stack a written case was not played on: the first of the run, its systems joined by « + ». */
  readonly stack?: string;
  /** The ways a written case was not played through, its scenarios played through others. */
  readonly ways?: readonly string[];
  readonly tone: CaseRowTone;
  readonly outcomes: readonly OutcomeCode[];
  readonly facts: readonly string[];
  readonly authentications: readonly string[];
  /** Zero, and the cell stays empty. */
  readonly scenarios: number;
}

export interface SheetFigures {
  readonly scenarios: number;
  readonly coveredCases: number;
  readonly expectedCases: number;
  /** Said beside the cases figure only when a case is left out of it: one that cannot happen. */
  readonly split?: { readonly scored: readonly CatalogText[]; readonly leftOut: readonly CatalogText[] };
  /** Only when the use case owes a failure. */
  readonly dependencies?: { readonly tested: number; readonly owed: number };
}

export type DependencyFailure = 'tested' | 'missed' | 'unverified' | 'suggested' | 'untested' | 'notOwed';

export interface SheetDependencies {
  /** Only when the use case owes a failure. */
  readonly summary?: { readonly tested: number; readonly owed: number };
  readonly entries: readonly { readonly failure: DependencyFailure; readonly system: string; readonly role?: string; readonly ops: readonly string[] }[];
}

export interface SheetRight {
  readonly actor: string;
  readonly mark: RightMark;
  readonly cause?: 'rights.cause.role' | 'rights.cause.scope';
  readonly unproven?: SheetUnproven;
}

export interface SheetUnproven {
  readonly reason: UnprovenReason;
  readonly ways?: readonly string[];
}

export type ContextVerdict = 'possibleLeak' | 'neutralised' | 'unmeasured' | 'covers' | 'inconclusive' | 'role' | 'outOfScope' | RightMark;

export interface SheetContext {
  readonly actor: string;
  readonly roles: readonly string[];
  readonly access: readonly string[];
  readonly resourceScope: readonly string[];
  readonly relation?: 'inScope' | 'outOfScope';
  /** When the context shows neither role, scope nor relation: « no role » for explicit roles, else a dash. */
  readonly empty?: 'noRole' | 'dash';
  readonly outcomes: readonly (OutcomeCode & { readonly verdict: ContextVerdict; readonly unproven?: SheetUnproven })[];
}

export interface SheetEffect {
  readonly family: string;
  readonly label: string;
  readonly system: string;
  readonly generic: boolean;
}

export interface UseCaseSheet {
  readonly domain: string;
  readonly name: string;
  /** Absent without one: the sheet asks to name it. */
  readonly constant?: string;
  readonly figures: SheetFigures;
  readonly cases: readonly SheetCaseRow[];
  /** Absent when it has no dependency. */
  readonly dependencies?: SheetDependencies;
  readonly rights: readonly SheetRight[];
  /** Absent when no context sets roles or a scope explicitly. */
  readonly contexts?: readonly SheetContext[];
  readonly effects: readonly SheetEffect[];
  readonly genericNote: boolean;
  /** Absent when its scenarios touched nothing undeclared. */
  readonly undeclared?: {
    readonly tables: readonly { readonly database: string; readonly table: string }[];
    readonly calls: readonly { readonly method: string; readonly path: string }[];
  };
  /** Absent when its scenarios observed nothing they did not verify. */
  readonly unverified?: Readonly<Record<UnverifiedKind, readonly Route[]>>;
  readonly readOnly?: boolean;
}

export function useCaseSheetOf(useCase: ActionEntry, model: UseCaseSheetModel): UseCaseSheet {
  const owed = useCase.dependencies.filter(isOutageOwed);
  const contexts = useCase.contexts ?? [];
  const undeclared = undeclaredOf(useCase, model);
  const unverified = unverifiedOf(useCase, model);
  return {
    domain: useCase.domain,
    ...(useCase.readOnly === undefined ? {} : { readOnly: useCase.readOnly }),
    name: useCase.name,
    ...(useCase.constant ? { constant: useCase.constant } : {}),
    figures: figuresOf(useCase, model, owed),
    cases: [...callRowsOf(useCase, model), ...eventRowsOf(useCase, model), ...(useCase.uiCases ?? []).map((entry) => uncodedRowOf(entry, false, model))],
    ...(useCase.dependencies.length > 0 ? { dependencies: dependenciesOf(useCase.dependencies, owed) } : {}),
    rights: useCase.rights.map((right) => {
      const cause = refusalCauseKey(right);
      const unproven = sheetUnprovenOf(right);
      return { actor: right.actor, mark: rightMark(right), ...(cause ? { cause } : {}), ...(unproven === undefined ? {} : { unproven }) };
    }),
    ...(contexts.some((context) => context.rolesExplicit || context.scopeExplicit) ? { contexts: contexts.map(sheetContextOf) } : {}),
    effects: [
      ...useCase.effects.map((effect) => ({ family: effect.family, label: effect.label, system: effect.system, generic: Boolean(effect.generic) })),
      ...(useCase.stateChanges ?? []).map((change) => ({ family: change.family, label: change.label, system: change.system, generic: false })),
    ],
    genericNote: useCase.effects.some((effect) => effect.generic),
    ...(undeclared ? { undeclared } : {}),
    ...(unverified ? { unverified } : {}),
  };
}

/** The scenarios the sheet counts for the use case: those of one act that name it, an event's reaction included. */
export function scenariosNaming(useCase: ActionEntry, model: UseCaseSheetModel): UseCaseSheetScenario[] {
  return scenariosWithOneActOf(model).filter((scenario) => (scenario.actions ?? []).includes(useCase.name));
}

/** The rule of isDecidable (case-applicability.ts): a case its code alone cannot decide is shown, never scored. */
function scoredCasesOf(useCase: ActionEntry): SheetCaseEntry[] {
  const unconditional = [...(useCase.eventCases ?? []), ...(useCase.uiCases ?? [])];
  return [...useCase.cases.filter((entry) => entry.expected && entry.applies !== false), ...unconditional.filter((entry) => entry.expected)];
}

function figuresOf(useCase: ActionEntry, model: UseCaseSheetModel, owed: readonly ActionDependency[]): SheetFigures {
  const expected = scoredCasesOf(useCase);
  const split = casesSplitOf(useCase, expected);
  return {
    scenarios: scenariosNaming(useCase, model).length,
    coveredCases: expected.filter((entry) => entry.covered).length,
    expectedCases: expected.length,
    ...(split ? { split } : {}),
    ...(owed.length > 0 ? { dependencies: { tested: owed.filter((dependency) => dependency.failureTested).length, owed: owed.length } } : {}),
  };
}

/** The cases the score leaves out, said beside it: an impossible case never hides behind the fraction. */
function casesSplitOf(useCase: ActionEntry, expected: readonly SheetCaseEntry[]): SheetFigures['split'] {
  const covered = expected.filter((entry) => entry.covered).length;
  const missing = expected.filter(isUnwritten).length;
  const unproven = expected.length - covered - missing;
  const notApplicable = useCase.cases.filter((entry) => entry.expected && entry.applies === false && !entry.covered && entry.written !== true).length;
  if (!notApplicable) return undefined;
  const counted = (key: CatalogText['key'], count: number): CatalogText => ({ key, params: { count } });
  return {
    scored: [
      counted('action.figure.covered', covered),
      ...(unproven ? [counted('action.figure.unproven', unproven)] : []),
      ...(missing || !unproven ? [counted('action.figure.missing', missing)] : []),
    ],
    leftOut: [counted('action.figure.notApplicable', notApplicable)],
  };
}

/** Where a case written but not proven stands: not played on the stack of the run, or played and failed. */
function unprovenStatusOf(entry: SheetCaseEntry, model: UseCaseSheetModel): Pick<SheetCaseRow, 'status' | 'stack' | 'ways'> {
  return writtenUnprovenOf({ proof: entry.proof, notPlayedThrough: 'notPlayedThrough' in entry ? entry.notPlayedThrough : undefined }, stacksLeavingOutOf(model.execution));
}

function provenStatusOf(entry: SheetCaseEntry, model: UseCaseSheetModel): Pick<SheetCaseRow, 'status' | 'stack' | 'ways'> {
  if (entry.covered) return { status: entry.expected && !('applies' in entry && entry.applies === false) ? 'covered' : 'observed' };
  if (entry.written && entry.proof) return unprovenStatusOf(entry, model);
  return { status: 'untested' };
}

function callRowsOf(useCase: ActionEntry, model: UseCaseSheetModel): SheetCaseRow[] {
  return useCase.cases.map((entry, index) => {
    const startsTrigger = entry.trigger && entry.trigger !== useCase.cases[index - 1]?.trigger;
    const status: Pick<SheetCaseRow, 'status' | 'stack' | 'ways'> =
      // A case its access does not owe stays a fact once a scenario writes it: a refusal tested is never said impossible.
      entry.applies === false && !entry.covered && entry.written !== true
        ? { status: entry.kind === 'notFound' ? 'notApplicableNotFound' : 'notApplicableAccess' }
        : provenStatusOf(entry, model);
    const tone: CaseRowTone = entry.applies === false ? 'obs' : entry.expected && !entry.covered ? 'row-miss' : entry.expected ? '' : 'obs';
    return {
      ...(startsTrigger ? { trigger: { name: entry.trigger!, routes: [...new Set(entry.triggerRoutes ?? [])] } } : {}),
      kind: entry.kind,
      byEvent: false,
      ...status,
      tone,
      outcomes: entry.outcomes.map(outcomeCodeOf),
      facts: entry.facts ?? [],
      authentications: entry.authentications ?? [],
      scenarios: entry.scenarios,
    };
  });
}

function eventRowsOf(useCase: ActionEntry, model: UseCaseSheetModel): SheetCaseRow[] {
  return (useCase.eventCases ?? []).filter((entry) => entry.expected || entry.covered).map((entry) => uncodedRowOf(entry, useCase.cases.length > 0, model));
}

/** A case an event or the screen plays answers no status code. */
function uncodedRowOf(entry: EventCaseEntry | UiCaseEntry, byEvent: boolean, model: UseCaseSheetModel): SheetCaseRow {
  return {
    kind: entry.kind,
    byEvent,
    ...provenStatusOf(entry, model),
    tone: entry.expected && !entry.covered ? 'row-miss' : entry.expected ? '' : 'obs',
    outcomes: [],
    facts: [],
    authentications: [],
    scenarios: entry.scenarios,
  };
}

function dependenciesOf(dependencies: readonly ActionDependency[], owed: readonly ActionDependency[]): SheetDependencies {
  const tested = owed.filter((dependency) => dependency.failureTested).length;
  return {
    ...(owed.length > 0 ? { summary: { tested, owed: owed.length } } : {}),
    entries: dependencies.map((dependency) => ({
      failure: failureOf(dependency),
      system: dependency.system,
      ...(dependency.role ? { role: dependency.role } : {}),
      ops: dependency.ops ?? [],
    })),
  };
}

function failureOf(dependency: ActionDependency): DependencyFailure {
  if (dependency.failureTested) return 'tested';
  if (dependency.failurePosed !== undefined) return dependency.failurePosed;
  if (dependency.failureSuggested) return 'suggested';
  return isOutageOwed(dependency) ? 'untested' : 'notOwed';
}

function sheetContextOf(context: PermissionContext): SheetContext {
  const shown = context.roles.length > 0 || hasScope(context) || context.scopeRelation !== undefined;
  return {
    actor: context.actor,
    roles: context.roles,
    access: context.access,
    resourceScope: context.resourceScope,
    ...(context.scopeRelation ? { relation: context.scopeRelation } : {}),
    ...(shown ? {} : { empty: context.rolesExplicit ? 'noRole' : 'dash' }),
    outcomes: context.outcomes.map((outcome) => {
      const unproven = sheetUnprovenOf(outcome);
      return { ...outcomeCodeOf(outcome.code), verdict: contextVerdictOf(outcome), ...(unproven === undefined ? {} : { unproven }) };
    }),
  };
}

function sheetUnprovenOf(granted: Pick<Right, 'unproven' | 'notPlayedThrough'> & { readonly grant: string }): SheetUnproven | undefined {
  if (granted.grant !== 'unproven' || granted.unproven === undefined) return undefined;
  return granted.notPlayedThrough === undefined ? { reason: granted.unproven } : { reason: granted.unproven, ways: granted.notPlayedThrough };
}

function contextVerdictOf(outcome: Pick<ContextOutcome, 'grant' | 'reason' | 'expected'>): ContextVerdict {
  if (outcome.grant === 'unproven') return outcome.expected === undefined ? 'unknown' : contextVerdictOf(outcome.expected);
  if (outcome.grant === 'possibleLeak' || outcome.grant === 'neutralised' || outcome.grant === 'unmeasured') return outcome.grant;
  if (outcome.grant === 'allowed') return 'covers';
  if (outcome.grant === 'inconclusive') return 'inconclusive';
  if (outcome.reason === 'role') return 'role';
  return outcome.reason === 'scope' ? 'outOfScope' : rightMark(outcome);
}

type Route = { readonly method: string; readonly path: string };

function unverifiedOf(useCase: ActionEntry, model: UseCaseSheetModel): UseCaseSheet['unverified'] {
  const runs = scenariosNaming(useCase, model).flatMap((scenario) => model.execution?.byScenario[runKeyOf(scenario)]?.unverifiedCalls ?? []);
  const kindOf = (kind: UnverifiedKind) => [...new Map(runs.flatMap((calls) => calls[kind]).map((call) => [`${call.method} ${call.path}`, call])).values()];
  const unverified = { authentication: kindOf('authentication'), afterOpening: kindOf('afterOpening'), duringLoading: kindOf('duringLoading') };
  return Object.values(unverified).some((calls) => calls.length > 0) ? unverified : undefined;
}

/** What the use case's scenarios touched that nothing declares; an event's other reactions stay out. */
function undeclaredOf(useCase: ActionEntry, model: UseCaseSheetModel): UseCaseSheet['undeclared'] {
  const runOf = (scenario: UseCaseSheetScenario): UndeclaredRun => model.execution?.byScenario[runKeyOf(scenario)] ?? {};
  const played = scenariosNaming(useCase, model).filter((scenario) => !(runOf(scenario).receivedEvents ?? []).length);
  const tables = [...new Map(played.flatMap((scenario) => runOf(scenario).undeclaredTables ?? []).map((table) => [`${table.database}:${table.table}`, table])).values()];
  const calls = [...new Map(played.flatMap((scenario) => runOf(scenario).undeclaredCalls ?? []).map((call) => [`${call.method} ${call.path}`, call])).values()];
  return tables.length > 0 || calls.length > 0 ? { tables, calls } : undefined;
}

