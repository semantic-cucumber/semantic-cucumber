import type { ApiEndpoint, ApiSystem } from '../../analysis/phrases/operations';
import { dependencyRole } from './dependency-role';
import type { Dependency, GherkinStep, ScenarioModel } from '../scenario-model';

/**
 * The families whose failure a suite owes a test: the systems outside the service — a partner over HTTP,
 * a mail provider. Its own database, cache and bus are dependencies too, shown with whether their failure
 * is tested, but asking for them down would drown the one question that matters under questions nobody acts on.
 * Its push channel neither: the service sends without an answer, nothing can put it down; a push
 * provider called over HTTP is a partner.
 */
export const FAILURE_OWED_FAMILIES: readonly string[] = ['partner', 'mail'];

export interface SystemDown {
  readonly system: string;
  readonly family: string;
  /** Absent from a model frozen before the report read the runs for it. */
  readonly outage?: OutageState;
}

/** A dependency of unknown family is taken for a partner, as everywhere the report reads one. */
export function isFailureOwed(family: string | undefined): boolean {
  return FAILURE_OWED_FAMILIES.includes(family ?? 'partner');
}

export function isOutageOwed(dependency: { readonly family: string | undefined; readonly failureSuggested?: true }): boolean {
  return isFailureOwed(dependency.family) && dependency.failureSuggested !== true;
}

/** An outage a scenario poses and no run has judged yet is posed, not verified: never said untested (d27). */
export function isOutageNeverTested(dependency: { readonly family: string | undefined; readonly failureSuggested?: true; readonly failureTested: boolean; readonly failurePosed?: 'missed' | 'unverified' }): boolean {
  return isOutageOwed(dependency) && !dependency.failureTested && dependency.failurePosed !== 'unverified';
}

/** A failure posed and never met tests nothing; without a run, nothing tells it was met (d27). */
export type OutageState = 'met' | 'missed' | 'unverified';

export interface OutageReading {
  readonly consumedQueries?: readonly { readonly system: string }[];
  readonly uncalledStubs?: readonly string[];
  readonly outages?: readonly { readonly system: string; readonly met: readonly string[]; readonly missed?: readonly string[]; readonly unknown?: true }[];
}

export function isFailureTested(dependency: { readonly failing: boolean; readonly outage?: OutageState }): boolean {
  return dependency.failing && dependency.outage === 'met';
}

/** A scenario none of whose failures posed was met: whatever it did besides, it played no outage. */
export function posedFailureNeverMet(scenario: { readonly dependencies: readonly { readonly failing: boolean; readonly outage?: OutageState }[] }): boolean {
  return !scenario.dependencies.some(isFailureTested);
}

/**
 * A whole API put down counts for the operations the act met only: it becomes those operations, and the step that put
 * it down points at them, so that an operation the act never called is not taken for tested.
 */
export function withOutagesMet(
  model: ScenarioModel,
  runs: readonly OutageReading[],
  apis: readonly ApiSystem[],
  isOutbound: (system: string) => boolean,
): ScenarioModel {
  const metBySystem = new Map<string, readonly string[]>();
  const dependencies = model.dependencies.flatMap((dependency): Dependency[] => {
    if (!dependency.failing) return [dependency];
    if (dependency.key !== undefined) return [{ ...dependency, outage: operationOutage(dependency.key, dependency.system, runs) }];
    const outage = wholeSystemOutage(dependency.system, runs);
    if (typeof outage === 'string') return [{ ...dependency, outage }];
    metBySystem.set(dependency.system, outage);
    return outage.map((key) => operationMet(dependency, key, apis, isOutbound));
  });
  return {
    ...model,
    dependencies: mergedByKey(dependencies),
    ...(model.gherkin === undefined ? {} : { gherkin: model.gherkin.map((step) => pointedAtMet(step, metBySystem)) }),
  };
}

// Only a call the run saw proves the failure met: the run tells the stubs never called from the first When on, so a
// run stopped before the act, or one that could not read a stub again, says nothing of it.
function operationOutage(key: string, system: string, runs: readonly OutageReading[]): OutageState {
  if (runs.some((run) => metIn(run, key))) return 'met';
  return runs.some((run) => (run.uncalledStubs ?? []).includes(key) || missedOutagesOf(run).some((missed) => missed === key || missed === system)) ? 'missed' : 'unverified';
}

// A run that tells the outage judged it on the calls it served: a call of the operation for other params, answered by
// another stub, is consumed without meeting it.
function metIn(run: OutageReading, key: string): boolean {
  const outages = run.outages ?? [];
  if (outages.some((outage) => outage.met.includes(key) || (outage.missed ?? []).includes(key))) return outages.some((outage) => outage.met.includes(key));
  return (run.consumedQueries ?? []).some((call) => call.system === key);
}

export function missedOutagesOf(run: OutageReading): string[] {
  return (run.outages ?? []).flatMap((outage) => outage.missed ?? []);
}

function wholeSystemOutage(system: string, runs: readonly OutageReading[]): OutageState | readonly string[] {
  const told = runs.flatMap((run) => (run.outages ?? []).filter((outage) => outage.system === system));
  const met = [...new Set(told.flatMap((outage) => outage.met))];
  if (met.length > 0) return met;
  return told.length > 0 && told.every((outage) => outage.unknown !== true) ? 'missed' : 'unverified';
}

function operationMet(whole: Dependency, key: string, apis: readonly ApiSystem[], isOutbound: (system: string) => boolean): Dependency {
  const endpoint = apis.find((api) => api.system === whole.system)?.endpoints.find((candidate) => candidate.key === key);
  return { ...operationDependency(whole, key, endpoint, { failing: true, emits: isOutbound(whole.system) }), outage: 'met' };
}

export function operationDependency(
  whole: Pick<Dependency, 'name' | 'system' | 'family'>,
  key: string,
  endpoint: ApiEndpoint | undefined,
  use: { readonly failing: boolean; readonly emits: boolean },
): Dependency {
  const role = dependencyRole({ kind: endpoint?.kind, failing: use.failing, answered: false, emits: use.emits });
  return {
    name: `${whole.name}.${endpoint?.operation ?? key.slice(whole.system.length + 1)}`,
    system: whole.system,
    ...(whole.family === undefined ? {} : { family: whole.family }),
    failing: use.failing,
    key,
    ...(endpoint === undefined ? {} : { description: endpoint.description, kind: endpoint.kind }),
    ...(role === undefined ? {} : { role }),
  };
}

function mergedByKey(dependencies: readonly Dependency[]): Dependency[] {
  const merged: Dependency[] = [];
  for (const dependency of dependencies) {
    const index = dependency.key === undefined ? -1 : merged.findIndex((kept) => kept.key === dependency.key);
    const kept = merged[index];
    if (kept === undefined) {
      merged.push(dependency);
      continue;
    }
    const outage = kept.outage === 'met' || dependency.outage === 'met' ? 'met' : (kept.outage ?? dependency.outage);
    merged[index] = { ...kept, failing: kept.failing || dependency.failing, ...(outage === undefined ? {} : { outage }) };
  }
  return merged;
}

function pointedAtMet(step: GherkinStep, metBySystem: ReadonlyMap<string, readonly string[]>): GherkinStep {
  if (step.role !== 'context' || step.systems === undefined || !step.systems.some((system) => metBySystem.has(system.key))) return step;
  return {
    ...step,
    systems: step.systems.flatMap((system) => (system.absent === true ? [system] : (metBySystem.get(system.key)?.map((key) => ({ ...system, key })) ?? [system]))),
  };
}

export function systemsDownAmong(
  dependencies: readonly { readonly system: string; readonly family?: string; readonly failing: boolean; readonly outage?: OutageState }[],
): SystemDown[] {
  const down = dependencies.filter((dependency) => dependency.failing);
  const systems = [...new Set(down.map((dependency) => dependency.system))];
  return systems.map((system) => {
    const ofSystem = down.filter((dependency) => dependency.system === system);
    const outage = strongestOutage(ofSystem.flatMap((dependency) => (dependency.outage === undefined ? [] : [dependency.outage])));
    return { system, family: ofSystem[0]?.family ?? 'partner', ...(outage === undefined ? {} : { outage }) };
  });
}

const OUTAGE_STRENGTH: readonly OutageState[] = ['unverified', 'missed', 'met'];

export function strongestOutage(states: readonly OutageState[]): OutageState | undefined {
  return states.reduce<OutageState | undefined>((best, state) => (best === undefined || OUTAGE_STRENGTH.indexOf(state) > OUTAGE_STRENGTH.indexOf(best) ? state : best), undefined);
}

export function systemsShownDown(scenario: {
  readonly inputs: readonly { readonly system: string; readonly family?: string; readonly failing: boolean }[];
  readonly failures?: readonly SystemDown[];
}): readonly SystemDown[] {
  return scenario.failures ?? scenario.inputs.filter((input) => input.failing).map((input) => ({ system: input.system, family: input.family ?? 'partner' }));
}
