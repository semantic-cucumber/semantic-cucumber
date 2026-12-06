import { phraseSlots } from '../../../analysis/phrases/matcher';
import type { SemanticOperation } from '../../../vocabulary/steps/convention';
import type { EditorProject, ResolvedStep, StepMatchFound } from './editor-project';

export interface ScopedResource {
  readonly value: string;
  /** 0-based line of the step that placed it. */
  readonly line: number;
  readonly placedByHoveredStep: boolean;
}

export interface ScopeFolder {
  /** Undefined when the step names no scope. */
  readonly scope?: string;
  readonly resources: readonly ScopedResource[];
  readonly placedByHoveredStep: boolean;
}

/** Where one resource an act targets stands against the hovered grant. */
export interface TargetReach {
  readonly resource: string;
  /** 0-based line of the act that targets it. */
  readonly line: number;
  readonly scopes: readonly string[];
  readonly reach: 'granted' | 'grantedElsewhere' | 'outOfReach' | 'unplaced';
  readonly grantedOn?: number;
}

export interface ActorScopeReading {
  readonly actor?: string;
  readonly scope: string;
  readonly targets: readonly TargetReach[];
}

interface Grant {
  readonly actor?: string;
  readonly scope: string;
  readonly line: number;
}

/** The steps a scenario plays, its background first: a background's own line reads in its first scenario. */
export function scenarioHolding(steps: readonly ResolvedStep[], line: number): ResolvedStep[] {
  const hovered = steps.find((step) => step.line === line);
  if (hovered === undefined) return [];
  const block = hovered.inBackground ? steps.find((step) => !step.inBackground && step.line > line)?.blockLine : hovered.blockLine;
  return steps.filter((step) => step.inBackground || step.blockLine === block);
}

/** How many example rows an outline plays; 1 for a plain scenario. */
export function exampleRowsOf(scenario: readonly ResolvedStep[]): number {
  return Math.max(1, ...scenario.map((step) => step.played.length));
}

/** Every scope the scenario fills, in order, with the resources each `ResourceInScope` step places there. */
export function scopeTree(project: EditorProject, scenario: readonly ResolvedStep[], hoveredLine: number): ScopeFolder[] {
  const folders = new Map<string | undefined, { resources: ScopedResource[]; placedByHoveredStep: boolean }>();
  for (const step of scenario) {
    for (const match of matchesOf(step, 'ResourceInScope')) {
      const hovered = step.line === hoveredLine;
      const scope = slotValue(match, 'scope') ?? match.declaration.scopeLabel;
      const folder = folders.get(scope) ?? { resources: [], placedByHoveredStep: false };
      folder.resources.push(...slotValues(match, 'resource').map((value) => ({ value, line: step.line, placedByHoveredStep: hovered })));
      folder.placedByHoveredStep ||= hovered;
      folders.set(scope, folder);
    }
  }
  return [...folders].map(([scope, folder]) => ({ ...(scope === undefined ? {} : { scope }), ...folder }));
}

/**
 * What an `ActorHasAccessToScope` step does to the scenario's acts: the scope it grants, compared by equality with the
 * scopes the targeted resources were placed in, the rule the run applies. Nothing when the line grants nothing.
 */
export function readActorScope(project: EditorProject, scenario: readonly ResolvedStep[], hoveredLine: number): ActorScopeReading | undefined {
  const grants = scenario.flatMap((step) => grantsOf(project, step));
  const hovered = grants.find((grant) => grant.line === hoveredLine);
  if (hovered === undefined) return undefined;

  const scopesOf = placedScopes(project, scenario);
  const sameActor = (actor: string | undefined) => hovered.actor === undefined || actor === undefined || actor === hovered.actor;
  const targets = scenario.flatMap((step) =>
    targetsOf(project, step)
      .filter((target) => sameActor(target.actor))
      .map(({ resource }): TargetReach => {
        const scopes = scopesOf.get(resource) ?? [];
        if (scopes.length === 0) return { resource, line: step.line, scopes, reach: 'unplaced' };
        if (scopes.includes(hovered.scope)) return { resource, line: step.line, scopes, reach: 'granted' };
        const elsewhere = grants.find((grant) => grant !== hovered && sameActor(grant.actor) && scopes.includes(grant.scope));
        return elsewhere === undefined
          ? { resource, line: step.line, scopes, reach: 'outOfReach' }
          : { resource, line: step.line, scopes, reach: 'grantedElsewhere', grantedOn: elsewhere.line };
      }),
  );
  return { ...(hovered.actor === undefined ? {} : { actor: hovered.actor }), scope: hovered.scope, targets };
}

function grantsOf(project: EditorProject, step: ResolvedStep): Grant[] {
  return matchesOf(step, 'ActorHasAccessToScope').flatMap((match) => {
    const scope = slotValue(match, 'scope') ?? match.declaration.scopeLabel;
    if (scope === undefined) return [];
    const actor = actorOf(project, match);
    return [{ ...(actor === undefined ? {} : { actor }), scope, line: step.line }];
  });
}

function targetsOf(project: EditorProject, step: ResolvedStep): { resource: string; actor?: string }[] {
  return matchesOf(step, 'ActorPerforms').flatMap((match) => {
    const actor = actorOf(project, match);
    return slotValues(match, 'resource').map((resource) => ({ resource, ...(actor === undefined ? {} : { actor }) }));
  });
}

// A resource placed without a scope cannot be judged, as at run time.
function placedScopes(project: EditorProject, scenario: readonly ResolvedStep[]): Map<string, string[]> {
  const scopes = new Map<string, string[]>();
  for (const folder of scopeTree(project, scenario, -1)) {
    if (folder.scope === undefined) continue;
    for (const resource of folder.resources) scopes.set(resource.value, [...(scopes.get(resource.value) ?? []), folder.scope]);
  }
  return scopes;
}

/** An outline is read through its first example row. */
function matchesOf(step: ResolvedStep, operation: SemanticOperation): StepMatchFound[] {
  return (step.played[0]?.matches ?? []).filter((match) => match.declaration.operation === operation);
}

function slotValues(match: StepMatchFound, accept: string | ((typeName: string | undefined) => boolean)): string[] {
  if (typeof match.declaration.pattern !== 'string') return [];
  const accepts = typeof accept === 'string' ? (typeName: string | undefined) => typeName === accept : accept;
  return phraseSlots(match.declaration.pattern).flatMap((slot, index) => {
    const value = match.values[index];
    return accepts(slot.typeName) && value !== undefined ? [value] : [];
  });
}

function slotValue(match: StepMatchFound, typeName: string): string | undefined {
  return slotValues(match, typeName)[0];
}

function actorOf(project: EditorProject, match: StepMatchFound): string | undefined {
  return slotValues(match, (typeName) => project.isActorType(typeName))[0];
}
