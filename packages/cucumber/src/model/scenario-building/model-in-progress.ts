import type { StepOccurrence } from '../../analysis/sources/feature-corpus';
import type { UseCaseTagRefusal } from '../events/event-use-case';
import type { TriggerChoice, TriggerRefusal } from '../triggers/trigger-choice';
import type { OperationKind } from '../../analysis/phrases/operations';
import type { SemanticFacts } from '../../vocabulary/steps/convention';
import { dependencyRole } from '../dependencies/dependency-role';
import type { ActorSetting, GherkinStep, GherkinSystem, OutboundEffect, Performance, ScenarioModel, StateEffect } from '../scenario-model';

export interface ModelInProgress {
  feature: string;
  scenario: string;
  line: number;
  key: string;
  rule?: string;
  exampleLine?: number;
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
  /** Each setting of an actor is kept by the name the phrase gives them, resolved to their type at freeze. */
  rolesByActor: Map<string, readonly string[]>;
  accessByActor: Map<string, Set<string>>;
  factsByActor: Map<string, Set<string>>;
  authenticationsByActor: Map<string, Set<string>>;
  resourceScope: Set<string>;
  resourceScopeExplicit: boolean;
  writes: Map<string, OutboundEffect>;
  stateChanges: Map<string, StateEffect>;
  absences: Map<string, OutboundEffect>;
  dependencies: Map<string, { system: string; failing: boolean; answered: boolean; emits: boolean; description?: string; family?: string; key?: string; kind?: OperationKind; tables?: string[] }>;
  steps: number;
  semanticSteps: number;
  gherkin: GherkinStep[];
}

export function startedModel({ feature, scenario, scenarioLine, key, rule, exampleLine }: StepOccurrence): ModelInProgress {
  return {
    feature,
    scenario,
    line: scenarioLine,
    key,
    ...(rule === undefined ? {} : { rule }),
    ...(exampleLine === undefined ? {} : { exampleLine }),
    actors: new Set(),
    types: new Map(),
    actions: new Set(),
    performances: [],
    events: new Set(),
    triggered: new Set(),
    triggerChoices: [],
    outcomes: new Set(),
    entities: new Set(),
    rolesByActor: new Map(),
    accessByActor: new Map(),
    factsByActor: new Map(),
    authenticationsByActor: new Map(),
    resourceScope: new Set(),
    resourceScopeExplicit: false,
    writes: new Map(),
    stateChanges: new Map(),
    absences: new Map(),
    dependencies: new Map(),
    steps: 0,
    semanticSteps: 0,
    gherkin: [],
  };
}

// `{actorName}` names an actor being introduced, who does not exist yet; for the model both name the same symbol.
export function designatedActorOf(facts: SemanticFacts): string | undefined {
  return facts.actorName ?? facts.actor;
}

function typeOf(model: ModelInProgress, name: string): string {
  return model.types.get(name) ?? name;
}

export function absorb(model: ModelInProgress, facts: SemanticFacts, action: string | undefined): void {
  const designated = designatedActorOf(facts);
  if (designated !== undefined) model.actors.add(designated);

  // Without it, the matrix would open one column per first name and stop comparing what is comparable.
  if (designated !== undefined && facts.actorType !== undefined) {
    model.types.set(designated, facts.actorType);
  }

  if (action !== undefined) model.actions.add(action);
  if (action !== undefined && designated !== undefined) model.performances.push({ designated, action });
  if (facts.entity !== undefined) model.entities.add(facts.entity);
}

function resolvedPerformances(model: ModelInProgress): Performance[] {
  const byKey = new Map<string, Performance>();
  for (const { designated, action } of model.performances) {
    const actor = typeOf(model, designated);
    byKey.set(`${actor}|${action}`, { actor, action });
  }
  return [...byKey.values()].sort((a, b) => `${a.actor}|${a.action}`.localeCompare(`${b.actor}|${b.action}`));
}

export function freeze(
  model: ModelInProgress,
  defaultRoles: ReadonlyMap<string, readonly string[]>,
): ScenarioModel {
  const sorted = (values: Iterable<string>) => [...new Set(values)].sort();
  const namesByType = namesByTypeOf(model);

  return {
    feature: model.feature,
    scenario: model.scenario,
    line: model.line,
    key: model.key,
    ...(model.rule === undefined ? {} : { rule: model.rule }),
    ...(model.exampleLine === undefined ? {} : { exampleLine: model.exampleLine }),
    actors: sorted(namesByType.keys()),
    actions: sorted(model.actions),
    performances: resolvedPerformances(model),
    events: sorted(model.events),
    triggered: sorted(model.triggered),
    ...(model.useCaseRefusal === undefined ? {} : { useCaseRefusal: model.useCaseRefusal }),
    triggerChoices: model.triggerChoices,
    ...(model.triggerRefusal === undefined ? {} : { triggerRefusal: model.triggerRefusal }),
    outcomes: sorted(model.outcomes),
    entities: sorted(model.entities),
    actorSettings: [...namesByType]
      .map(([type, names]) => actorSettingOf(type, names, model, defaultRoles))
      .sort((left, right) => left.actor.localeCompare(right.actor)),
    resourceScope: sorted(model.resourceScope),
    resourceScopeExplicit: model.resourceScopeExplicit,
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

// « a customer calls… » and « Alice calls… » after a Given introducing Alice say the same thing, and names of one
// type share a column of the matrix: their settings merge.
function namesByTypeOf(model: ModelInProgress): Map<string, string[]> {
  const namesByType = new Map<string, string[]>();
  for (const name of model.actors) {
    const type = typeOf(model, name);
    namesByType.set(type, [...(namesByType.get(type) ?? []), name]);
  }
  return namesByType;
}

function actorSettingOf(type: string, names: readonly string[], model: ModelInProgress, defaultRoles: ReadonlyMap<string, readonly string[]>): ActorSetting {
  const rolesExplicit = names.some((name) => model.rolesByActor.has(name));
  return {
    actor: type,
    // Roles set on purpose replace the defaults, never add to them: `['customerRestricted']` replaces `['customer']`.
    roles: rolesExplicit ? labelsOfNames(names, model.rolesByActor) : [...(defaultRoles.get(type) ?? [])].sort(),
    rolesExplicit,
    access: labelsOfNames(names, model.accessByActor),
    facts: labelsOfNames(names, model.factsByActor),
    authentications: labelsOfNames(names, model.authenticationsByActor),
  };
}

function labelsOfNames(names: readonly string[], labelsByActor: ReadonlyMap<string, Iterable<string>>): string[] {
  return [...new Set(names.flatMap((name) => [...(labelsByActor.get(name) ?? [])]))].sort();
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
    ...(step.pattern === undefined ? {} : { pattern: step.pattern }),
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
