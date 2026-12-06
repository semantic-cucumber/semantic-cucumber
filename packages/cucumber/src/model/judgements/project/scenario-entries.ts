import type { PageDeclaration } from '../../../analysis/declarations/pages';
import type { FeatureDomains } from '../../../analysis/sources/feature-domains';
import { parseVariantName } from '../../../configuration/project/variant-names';
import type { HttpAccess } from '../../../vocabulary/outcome-kind';
import { accessAttemptsOf, journeyOf, visitedUrls, visitsOf } from '../../facts/project/pages';
import { buildScenarios, type ScenarioEntry } from '../../facts/project/scenarios';
import { runKey, type ScenarioRun } from '../../facts/run/execution';
import type { ScenarioModel } from '../../scenario-model';
import { scenarioCaseOf } from './cases/scenario-cases';
import type { ScenarioScope } from './cases/scope-reading';
import type { EmittedSignals } from './emitted-signals';
import type { UiCaseKind } from './cases/ui-checklists';
import type { EventCaseKind } from '../../events/event-kind';
import type { RunsOf } from './run/run-reading';
import { systemsOfUnverifiedOrigin } from './use-cases/dependencies';

export interface ScenarioReading {
  readonly models: readonly ScenarioModel[];
  readonly featureDomains: FeatureDomains;
  readonly runs: readonly ScenarioRun[];
  readonly signals: EmittedSignals;
  readonly pages: readonly PageDeclaration[];
  readonly scopes: ReadonlyMap<string, ScenarioScope>;
  readonly accessByName: ReadonlyMap<string, HttpAccess>;
  readonly casesWithoutStatusCodeOf: (model: ScenarioModel) => readonly (UiCaseKind | EventCaseKind)[] | undefined;
  readonly runsOf: RunsOf;
}

/** Each scenario as the report shows it: what it plays and emits, the pages it goes through, the case it tests. */
export function buildScenarioEntries({ models, featureDomains, runs, signals, pages, scopes, accessByName, casesWithoutStatusCodeOf, runsOf }: ScenarioReading): ScenarioEntry[] {
  const scenarios = buildScenarios(models, (feature) => featureDomains.of(feature), runs, signals.emittedFrom);
  return withInputOrigins(withScenarioCases(withJourneys(scenarios, pages, runs), models, scopes, accessByName, casesWithoutStatusCodeOf), models, runsOf);
}

function withInputOrigins(scenarios: readonly ScenarioEntry[], models: readonly ScenarioModel[], runsOf: RunsOf): ScenarioEntry[] {
  const unverifiedByKey = new Map(models.map((model) => [model.key, systemsOfUnverifiedOrigin(model, runsOf([model]))]));
  return scenarios.map((scenario) => {
    const unverified = unverifiedByKey.get(scenario.key);
    if (unverified === undefined || unverified.size === 0) return scenario;
    return { ...scenario, inputs: scenario.inputs.map((input) => (unverified.has(input.system) ? { ...input, unverifiedOrigin: true as const } : input)) };
  });
}

/** What the replay of each scenario shows the pages: its frames, whether it passed, its steps. */
export function pageRunsOf(runs: readonly ScenarioRun[], scenarios: readonly ScenarioEntry[]) {
  return runs.map((run) => {
    const key = runKey(run);
    const gherkin = scenarios.find((s) => s.key === key)?.gherkin;
    return { key, frames: run.replay ?? [], passed: run.status === 'passed', ...(gherkin === undefined ? {} : { gherkin }), ...(run.landmarks === undefined ? {} : { landmarks: run.landmarks }) };
  });
}

/**
 * Each scenario's trail through the declared pages, read from its replay frames: the pages it went
 * through, and the ones it asked for by address with where the app took it. Only a corpus that
 * declares pages gets one: a back scenario has no page to go through.
 */
function withJourneys(scenarios: readonly ScenarioEntry[], pages: readonly PageDeclaration[], runs: readonly ScenarioRun[]): ScenarioEntry[] {
  const routes = pages.flatMap((page) => (page.route === undefined ? [] : [page.route]));
  if (routes.length === 0) return [...scenarios];
  const runsByKey = new Map(runs.map((run) => [runKey(run), run]));
  const variantsByKey = new Map<string, { way: string; journey: string[] }[]>();
  for (const run of runs) {
    const { scenario, way } = parseVariantName(run.scenario);
    if (way === undefined) continue;
    const key = runKey(run, scenario);
    variantsByKey.set(key, [...(variantsByKey.get(key) ?? []), { way, journey: journeyOf(visitedUrls(run.replay ?? []), routes) }]);
  }
  return scenarios.map((scenario) => {
    const key = scenario.key;
    const run = runsByKey.get(key);
    const frames = run?.replay ?? [];
    const ways = variantsByKey.get(key);
    const visits = visitsOf(frames, routes);
    return {
      ...scenario,
      journey: journeyOf(visitedUrls(frames), routes),
      ...(ways !== undefined ? { ways } : {}),
      ...(visits.length > 0 ? { visits } : {}),
      access: accessAttemptsOf(frames, pages, routes, run?.refusal),
      ...(run?.acts !== undefined && run.acts.length > 0 ? { acts: run.acts } : {}),
    };
  });
}

/**
 * Each scenario that plays an action, told the case it tests and where it stood against the scopes — the
 * same reading the action's checklist counts, so that a scenario and its action never disagree. A use case of the
 * screen or one a message triggers has no status code: its own checklist reads the case instead.
 */
function withScenarioCases(
  scenarios: readonly ScenarioEntry[],
  models: readonly ScenarioModel[],
  scopes: ReadonlyMap<string, ScenarioScope>,
  accessOf: ReadonlyMap<string, HttpAccess>,
  casesWithoutStatusCodeOf: ScenarioReading['casesWithoutStatusCodeOf'],
): ScenarioEntry[] {
  const playing = new Map(models.filter((model) => model.actors.length > 0 && model.actions.length > 0).map((model) => [model.key, model]));
  return scenarios.map((scenario) => {
    const model = playing.get(scenario.key);
    if (model === undefined) return scenario;
    const caseOfStatusCodes = scenarioCaseOf(scenario.outcomes, scopes.get(scenario.key), sharedAccess(model.actions, accessOf));
    const casesWithoutStatusCode = casesWithoutStatusCodeOf(model);
    return { ...scenario, ...caseOfStatusCodes, ...(casesWithoutStatusCode === undefined ? {} : { cases: casesWithoutStatusCode }) };
  });
}

/** The access of a scenario's acts, when they all declare the same: otherwise a code is read as on any route. */
function sharedAccess(actions: readonly string[], accessOf: ReadonlyMap<string, HttpAccess>): HttpAccess | undefined {
  const accesses = new Set(actions.map((action) => accessOf.get(action)));
  return accesses.size === 1 ? [...accesses][0] : undefined;
}
