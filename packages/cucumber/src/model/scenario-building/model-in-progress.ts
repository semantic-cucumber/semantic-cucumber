import type { UseCaseTagRefusal } from '../events/event-use-case';
import type { TriggerChoice, TriggerRefusal } from '../triggers/trigger-choice';
import type { OperationKind } from '../../analysis/phrases/operations';
import { composeAction, type SemanticFacts } from '../../vocabulary/steps/convention';
import { dependencyRole } from '../dependencies/dependency-role';
import type { GherkinStep, GherkinSystem, OutboundEffect, Performance, ScenarioModel, StateEffect } from '../scenario-model';

export interface ModelInProgress {
  feature: string;
  scenario: string;
  line: number;
  key: string;
  actors: Set<string>;
  /** Name to type, as the scenario established it: « Alice » is a « customer ». */
  types: Map<string, string>;
  actions: Set<string>;
  /** The designated actor (a name until `freeze` resolves its type) and the action of the same step. */
  performances: { designated: string; action: string }[];
  events: Set<string>;
  triggered: Set<string>;
  useCaseRefusal?: UseCaseTagRefusal;
  triggerChoices: TriggerChoice[];
  triggerRefusal?: TriggerRefusal;
  outcomes: Set<string>;
  entities: Set<string>;
  facts: Set<string>;
  rolesByActor: Map<string, readonly string[]>;
  /** True once an `ActorHasRoles` is met, even empty. */
  rolesExplicit: boolean;
  declaredScope: Set<string>;
  scopeExplicit: boolean;
  scopeKind: 'access' | 'ownership' | null;
  authentications: Set<string>;
  writes: Map<string, OutboundEffect>;
  stateChanges: Map<string, StateEffect>;
  absences: Map<string, OutboundEffect>;
  dependencies: Map<string, { system: string; failing: boolean; answered: boolean; emits: boolean; description?: string; family?: string; key?: string; kind?: OperationKind; tables?: string[] }>;
  steps: number;
  semanticSteps: number;
  gherkin: GherkinStep[];
}

export function startedModel(feature: string, scenario: string, line: number, key: string): ModelInProgress {
  return {
    feature,
    scenario,
    line,
    key,
    actors: new Set(),
    types: new Map(),
    actions: new Set(),
    performances: [],
    events: new Set(),
    triggered: new Set(),
    triggerChoices: [],
    outcomes: new Set(),
    entities: new Set(),
    facts: new Set(),
    rolesByActor: new Map(),
    rolesExplicit: false,
    declaredScope: new Set(),
    scopeExplicit: false,
    scopeKind: null,
    authentications: new Set(),
    writes: new Map(),
    stateChanges: new Map(),
    absences: new Map(),
    dependencies: new Map(),
    steps: 0,
    semanticSteps: 0,
    gherkin: [],
  };
}

export function absorb(model: ModelInProgress, facts: SemanticFacts): void {
  // `{actorName}` names an actor being introduced, who does not exist yet; for the model both name the same symbol.
  const designated = facts.actorName ?? facts.actor;
  if (designated !== undefined) model.actors.add(designated);

  // Without it, the matrix would open one column per first name and stop comparing what is comparable.
  if (designated !== undefined && facts.actorType !== undefined) {
    model.types.set(designated, facts.actorType);
  }

  const action = composeAction(facts);
  if (action !== undefined) model.actions.add(action);
  if (action !== undefined && designated !== undefined) model.performances.push({ designated, action });
  if (facts.outcome !== undefined) model.outcomes.add(facts.outcome);
  if (facts.entity !== undefined) model.entities.add(facts.entity);
}

function resolvedPerformances(model: ModelInProgress): Performance[] {
  const byKey = new Map<string, Performance>();
  for (const { designated, action } of model.performances) {
    const actor = model.types.get(designated) ?? designated;
    byKey.set(`${actor}|${action}`, { actor, action });
  }
  return [...byKey.values()].sort((a, b) => `${a.actor}|${a.action}`.localeCompare(`${b.actor}|${b.action}`));
}

export function freeze(
  model: ModelInProgress,
  defaultRoles: ReadonlyMap<string, readonly string[]>,
): ScenarioModel {
  const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

  // « a customer calls… » and « Alice calls… » after a Given introducing Alice say the same thing.
  const named = [...model.actors].map((actor) => model.types.get(actor) ?? actor);

  // Explicit roles replace the defaults, never add to them: `['customerRestricted']` replaces `['customer']`.
  const roles = model.rolesExplicit
    ? sorted(new Set([...model.rolesByActor.values()].flat()))
    : sorted(named.flatMap((type) => [...(defaultRoles.get(type) ?? [])]));

  return {
    feature: model.feature,
    scenario: model.scenario,
    line: model.line,
    key: model.key,
    actors: sorted(named),
    actions: sorted(model.actions),
    performances: resolvedPerformances(model),
    events: sorted(model.events),
    triggered: sorted(model.triggered),
    ...(model.useCaseRefusal === undefined ? {} : { useCaseRefusal: model.useCaseRefusal }),
    triggerChoices: model.triggerChoices,
    ...(model.triggerRefusal === undefined ? {} : { triggerRefusal: model.triggerRefusal }),
    outcomes: sorted(model.outcomes),
    entities: sorted(model.entities),
    facts: sorted(model.facts),
    roles,
    rolesExplicit: model.rolesExplicit,
    scope: sorted(model.declaredScope),
    scopeExplicit: model.scopeExplicit,
    scopeKind: model.scopeKind,
    authentications: sorted(model.authentications),
    writes: [...model.writes.values()].sort((a, b) =>
      `${a.system}·${a.label}`.localeCompare(`${b.system}·${b.label}`),
    ),
    stateChanges: [...model.stateChanges.values()].sort((a, b) =>
      `${a.system}·${a.label}`.localeCompare(`${b.system}·${b.label}`),
    ),
    absences: [...model.absences.values()].sort((a, b) =>
      `${a.system}·${a.label}`.localeCompare(`${b.system}·${b.label}`),
    ),
    dependencies: [...model.dependencies]
      .map(([name, { system, failing, answered, emits, description, family, key, kind, tables }]) => {
        const role = dependencyRole({ kind, failing, answered, emits });
        return {
          name,
          system,
          failing,
          description,
          family,
          ...(key === undefined ? {} : { key }),
          ...(kind === undefined ? {} : { kind }),
          ...(tables === undefined ? {} : { tables }),
          ...(role === undefined ? {} : { role }),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    semanticSteps: model.semanticSteps,
    steps: model.steps,
    gherkin: model.gherkin.map(frozenStep),
  };
}

/** A step as the report reads it. An operation reached two ways (mocked and observed) makes one icon, presence winning over absence. */
function frozenStep(step: GherkinStep): GherkinStep {
  const extras = {
    ...(step.line === undefined ? {} : { line: step.line }),
    ...(step.keyword === undefined ? {} : { keyword: step.keyword }),
    ...(step.operation === undefined ? {} : { operation: step.operation }),
    ...(step.performs === undefined ? {} : { performs: step.performs }),
    ...(step.expectsRefusal ? { expectsRefusal: true as const } : {}),
    ...(step.businessRefusal ? { businessRefusal: true as const } : {}),
    ...(step.ways === undefined ? {} : { ways: step.ways }),
    ...(step.legacy ? { legacy: true as const } : {}),
  };
  if (step.systems === undefined || step.systems.length === 0) {
    return { text: step.text, role: step.role, semantic: step.semantic, ...extras };
  }
  const byKey = new Map<string, GherkinSystem>();
  for (const system of step.systems) {
    const prev = byKey.get(system.key);
    if (prev === undefined || provesMoreThan(system, prev)) byKey.set(system.key, system);
  }
  return { text: step.text, role: step.role, semantic: step.semantic, systems: [...byKey.values()], ...extras };
}

function provesMoreThan(system: GherkinSystem, kept: GherkinSystem): boolean {
  if (kept.absent === true) return system.absent !== true;
  return kept.reading === 'state' && system.reading === 'change';
}
