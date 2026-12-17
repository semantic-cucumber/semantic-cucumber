import type { MessageKey, Translate } from '../i18n';
import { scopeKeyOf } from './branch-scope';
import { actorContextOf, performancesOf, type ScenarioModel } from './scenario-model';

/** A path the corpus establishes: in this state, this action gives that. */
export interface Branch {
  readonly actor: string;
  /** Sorted. Empty for the nominal case. */
  readonly facts: readonly string[];
  /**
   * Sorted. Apart from `facts`: an authorization perimeter, not a business precondition, so the 403 of a restricted
   * role makes its own branch instead of polluting the nominal one.
   */
  readonly roles: readonly string[];
  /** Set by an explicit `ActorHasRoles`: with a 403, it names the refusal "role" rather than "business/unknown". */
  readonly rolesExplicit: boolean;
  /** Sorted. */
  readonly access: readonly string[];
  /** Sorted. */
  readonly resourceScope: readonly string[];
  /** With a 403, an explicit scope names the refusal "scope". */
  readonly scopeExplicit: boolean;
  /**
   * In or out of the declared scope, as the runs judged the scenarios: two branches, without a phrase
   * written for each. Absent without a run, or when nothing was judged.
   */
  readonly scopeRelation?: 'inScope' | 'outOfScope';
  readonly outcomes: readonly string[];
  readonly scenarios: number;
  /** The scenarios of the branch, to find their runs — a verdict on effects needs what they measured. */
  readonly played: readonly ScenarioReference[];
  /**
   * The authentication state the scenario set (`ActorSignedOut`, `ActorHasInvalidCredentials`).
   * Part of the branch: without it, a 401 mixes with the 2xx of the same actor, and the branch
   * says neither why it failed nor that the action works.
   */
  readonly authentications: readonly string[];
}

export interface ScenarioReference {
  readonly feature: string;
  readonly scenario: string;
  readonly key: string;
}

export interface ActionBranches {
  readonly action: string;
  readonly branches: readonly Branch[];
}

/**
 * The matrix says "200 409" without saying why 409: the missing piece is the state the action was tried in, which the
 * scenarios already establish. The view tells what scenarios establish, never what the system allows: a missing
 * branch means no scenario writes it.
 */
export function buildBranches(
  models: readonly ScenarioModel[],
  relationOf: (scenarioKey: string) => 'inScope' | 'outOfScope' | undefined = () => undefined,
): ActionBranches[] {
  const branchesByAction = new Map<string, Map<string, Mutable>>();

  for (const model of models) {
    for (const { actor, action } of performancesOf(model)) {
      const branches = branchesByAction.get(action) ?? new Map<string, Mutable>();
      branchesByAction.set(action, branches);

      const relation = relationOf(model.key);
      const context = actorContextOf(model, actor);
      const key = `${actor}|${context.facts.join(' · ')}|${context.roles.join(' · ')}|${scopeKeyOf(context)}|${relation ?? ''}|${context.authentications.join(' · ')}`;
      const branch = branches.get(key) ?? {
        actor,
        facts: [...context.facts],
        roles: [...context.roles],
        rolesExplicit: false,
        access: [...context.access],
        resourceScope: [...context.resourceScope],
        scopeExplicit: false,
        scopeRelation: relation,
        outcomes: new Set<string>(),
        scenarios: 0,
        played: [],
        authentications: [...context.authentications],
      };

      branch.scenarios += 1;
      branch.played.push({ feature: model.feature, scenario: model.scenario, key: model.key });
      branch.rolesExplicit = branch.rolesExplicit || context.rolesExplicit;
      branch.scopeExplicit = branch.scopeExplicit || context.scopeExplicit;
      for (const outcome of model.outcomes) branch.outcomes.add(outcome);
      branches.set(key, branch);
    }
  }

  return [...branchesByAction]
    .map(([action, branches]) => ({ action, branches: [...branches.values()].map(freeze).sort(byState) }))
    .sort((a, b) => a.action.localeCompare(b.action));
}

/** The branches of a use case as the scenarios that played it through one trigger, or through none, establish them. */
export function branchesPlayedThrough(
  models: readonly ScenarioModel[],
  relationOf: (scenarioKey: string) => 'inScope' | 'outOfScope' | undefined,
): (action: string, trigger: string | undefined) => readonly Branch[] {
  let grouped: ScenariosByTrigger | undefined;
  const built: BranchesByTrigger = new Map();
  return (action, trigger) => {
    grouped ??= scenariosByTrigger(models);
    const ofAction = built.get(action) ?? new Map<string | undefined, readonly Branch[]>();
    built.set(action, ofAction);
    const known = ofAction.get(trigger);
    if (known !== undefined) return known;
    const through = grouped.get(action)?.get(trigger) ?? [];
    const branches = buildBranches(through, relationOf).find((played) => played.action === action)?.branches ?? [];
    ofAction.set(trigger, branches);
    return branches;
  };
}

type ScenariosByTrigger = Map<string, Map<string | undefined, ScenarioModel[]>>;
type BranchesByTrigger = Map<string, Map<string | undefined, readonly Branch[]>>;

// A scenario that names no trigger of a use case of several is judged by the access the use case declares.
function scenariosByTrigger(models: readonly ScenarioModel[]): ScenariosByTrigger {
  const grouped: ScenariosByTrigger = new Map();
  for (const model of models) {
    for (const action of new Set(performancesOf(model).map((performance) => performance.action))) {
      const chosen = new Set((model.triggerChoices ?? []).filter((choice) => choice.action === action).map((choice) => choice.trigger));
      const byTrigger = grouped.get(action) ?? new Map<string | undefined, ScenarioModel[]>();
      grouped.set(action, byTrigger);
      for (const trigger of chosen.size === 0 ? [undefined] : chosen) {
        const scenarios = byTrigger.get(trigger) ?? [];
        scenarios.push(model);
        byTrigger.set(trigger, scenarios);
      }
    }
  }
  return grouped;
}

interface Mutable {
  actor: string;
  facts: string[];
  roles: string[];
  rolesExplicit: boolean;
  access: string[];
  resourceScope: string[];
  scopeExplicit: boolean;
  scopeRelation: 'inScope' | 'outOfScope' | undefined;
  outcomes: Set<string>;
  scenarios: number;
  played: ScenarioReference[];
  authentications: string[];
}

function freeze(branch: Mutable): Branch {
  return {
    actor: branch.actor,
    facts: [...branch.facts].sort(),
    roles: [...branch.roles].sort(),
    rolesExplicit: branch.rolesExplicit,
    access: [...branch.access].sort(),
    resourceScope: [...branch.resourceScope].sort(),
    scopeExplicit: branch.scopeExplicit,
    ...(branch.scopeRelation === undefined ? {} : { scopeRelation: branch.scopeRelation }),
    outcomes: [...branch.outcomes].sort(),
    scenarios: branch.scenarios,
    played: branch.played,
    authentications: [...branch.authentications].sort(),
  };
}

/** The nominal case first: it is the one read first. */
function byState(a: Branch, b: Branch): number {
  if (a.actor !== b.actor) return a.actor.localeCompare(b.actor);
  const preconditions = (branch: Branch) => [...branch.facts, ...branch.roles, ...branch.access, ...branch.resourceScope, ...branch.authentications];
  const aPre = preconditions(a);
  const bPre = preconditions(b);
  if (aPre.length !== bPre.length) return aPre.length - bPre.length;

  return aPre.join(' ').localeCompare(bPre.join(' ')) || label(a).localeCompare(label(b));
}

const NOMINAL = '·';
const ROLE = '@';
const ACCESS = '#';
const RESOURCE_SCOPE = '~';

export function formatBranches(views: readonly ActionBranches[], translate: Translate<MessageKey>): string {
  if (views.length === 0) return translate('branches.none');

  const lines: string[] = [];

  for (const { action, branches } of views) {
    lines.push(action);

    const width = Math.max(...branches.map((b) => label(b).length));
    let previousActor: string | undefined;

    for (const branch of branches) {
      if (branch.actor !== previousActor) {
        lines.push(`  ${branch.actor}`);
        previousActor = branch.actor;
      }

      const outcomes = branch.outcomes.length > 0 ? branch.outcomes.join(' ') : '—';
      lines.push(`    ${label(branch).padEnd(width)}  → ${outcomes}`);
    }

    lines.push('');
  }

  lines.push(translate('branches.legend', { nominal: NOMINAL, role: ROLE, access: ACCESS, resourceScope: RESOURCE_SCOPE }));

  return lines.join('\n');
}

function label(branch: Branch): string {
  const parts = [
    ...branch.facts,
    ...branch.roles.map((role) => `${ROLE}${role}`),
    ...branch.access.map((access) => `${ACCESS}${access}`),
    ...branch.resourceScope.map((resourceScope) => `${RESOURCE_SCOPE}${resourceScope}`),
    ...branch.authentications,
  ];
  return parts.length === 0 ? NOMINAL : parts.join(' · ');
}
