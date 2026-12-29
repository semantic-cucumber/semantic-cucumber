import type { SystemFamily } from '../../../../analysis/declarations/families';
import { unionOfRoles, type DependencyRole } from '../../../dependencies/dependency-role';
import { isFailureOwed, isFailureTested, strongestOutage, type OutageState } from '../../../dependencies/dependency-outage';
import type { ScenarioRun } from '../../../facts/run/execution';
import { namesSystem } from '../../../dependencies/system-names';
import { thenStepsAfterTheEvent } from '../../../events/after-the-event';
import { operationFamily, type GherkinStep, type ScenarioModel } from '../../../scenario-model';
import type { ActionDependency } from '../model';
import type { RunsOf } from '../run/run-reading';

/** A dependency only ever seen in `succeedsWith` stays known, its failure a hole. */
export function dependenciesByAction(
  models: readonly ScenarioModel[],
  families: readonly SystemFamily[],
  runsOf: RunsOf,
): Map<string, ActionDependency[]> {
  interface Bucket {
    failureTested: boolean;
    attributed: boolean;
    posed: OutageState[];
    ops: Set<string>;
    roles: (DependencyRole | undefined)[];
  }
  const perAction = new Map<string, Map<string, Bucket>>();

  for (const model of models) {
    const runs = runsOf([{ feature: model.feature, scenario: model.scenario, key: model.key }]);
    for (const action of model.actions) {
      // A message a back receives has no actor: the use case it triggers is still the scenario's.
      const triggered = (model.triggered ?? []).includes(action);
      if (model.actors.length === 0 && !triggered) continue;
      const bySystem = perAction.get(action) ?? new Map<string, Bucket>();
      perAction.set(action, bySystem);
      for (const dependency of dependenciesOfTheUseCase(model, runs, { triggered })) {
        const bucket = bySystem.get(dependency.system) ?? { failureTested: false, attributed: false, posed: [], ops: new Set<string>(), roles: [] };
        bucket.failureTested = bucket.failureTested || isFailureTested(dependency);
        bucket.attributed = bucket.attributed || isAttributedToTheUseCase(model, dependency, { triggered });
        if (dependency.failing) bucket.posed.push(dependency.outage ?? 'unverified');
        bucket.ops.add(dependency.name);
        bucket.roles.push(dependency.role);
        bySystem.set(dependency.system, bucket);
      }
    }
  }

  const result = new Map<string, ActionDependency[]>();
  for (const [action, bySystem] of perAction) {
    result.set(
      action,
      [...bySystem.entries()]
        .map(([system, { failureTested, attributed, posed, ops, roles }]) => {
          const role = unionOfRoles(roles);
          const failurePosed = failureTested ? undefined : strongestOutage(posed);
          const family = operationFamily(system, families).family;
          return {
            system,
            family,
            failureTested,
            ...(failurePosed === undefined || failurePosed === 'met' ? {} : { failurePosed }),
            ...(attributed || !isFailureOwed(family) ? {} : { failureSuggested: true as const }),
            ops: [...ops].sort(),
            ...(role === undefined ? {} : { role }),
          };
        })
        .sort((a, b) => a.system.localeCompare(b.system)),
    );
  }
  return result;
}

type ScenarioDependency = ScenarioModel['dependencies'][number];

interface UseCaseTrigger {
  readonly triggered: boolean;
}

export function dependenciesOfTheUseCase(model: ScenarioModel, runs: readonly ScenarioRun[], { triggered }: UseCaseTrigger): readonly ScenarioDependency[] {
  return model.dependencies.filter((dependency) => isUsedByTheAct(dependency, model, runs, { triggered }));
}

/** What a reaction called during its event, of its observed runs only: a call never seen is never said called. */
export function systemsOfUnverifiedOrigin(model: ScenarioModel, allRuns: readonly ScenarioRun[]): ReadonlySet<string> {
  const runs = allRuns.filter((run) => run.outboundCalls !== undefined);
  if (runs.length === 0) return new Set();
  const trigger = { triggered: model.actions.some((action) => (model.triggered ?? []).includes(action)) };
  const owed = dependenciesOfTheUseCase(model, runs, trigger).filter((dependency) => isFailureOwed(dependency.family));
  const attributed = new Set(owed.filter((dependency) => isAttributedToTheUseCase(model, dependency, trigger)).map((dependency) => dependency.system));
  return new Set(owed.map((dependency) => dependency.system).filter((system) => !attributed.has(system)));
}

export function owesAnOutage(model: ScenarioModel, runs: readonly ScenarioRun[], trigger: UseCaseTrigger): boolean {
  return dependenciesOfTheUseCase(model, runs, trigger).some((dependency) => isFailureOwed(dependency.family) && isAttributedToTheUseCase(model, dependency, trigger));
}

/**
 * Several handlers may hear the same event, some declared by no use case: what a reaction calls is the scenario's use
 * case only when a Then after the event checks that system. A gesture or a call triggers one use case.
 */
export function isAttributedToTheUseCase(model: ScenarioModel, dependency: ScenarioDependency, { triggered }: UseCaseTrigger): boolean {
  if (!triggered) return true;
  return thenStepsAfterTheEvent(model).some((step) => namesSystem(systemsCheckedBy(step), dependency.system, dependency.key));
}

function systemsCheckedBy(step: GherkinStep): readonly string[] {
  return (step.systems ?? []).filter((system) => system.absent !== true).map((system) => system.key);
}

/**
 * What the scenario names, the act called it (its journal), or the scenario puts it down: an outage met too late is in
 * no journal (d27). What no journal measures is presumed: a database, a cache, a run before d20 or one stopped before
 * its act.
 */
function isUsedByTheAct(dependency: ScenarioDependency, model: ScenarioModel, runs: readonly ScenarioRun[], trigger: UseCaseTrigger): boolean {
  if (dependency.failing || !isFailureOwed(dependency.family)) return true;
  if (runs.length === 0 || runs.some((run) => run.outboundCalls === undefined)) return true;
  return runs.some((run) => callsOperationOf(dependency, model, callsOfTheUseCase(run, trigger)));
}

/** A scenario that opens a page then hears a push lends the page's calls to the act before the event, not the reaction. */
function callsOfTheUseCase(run: ScenarioRun, { triggered }: UseCaseTrigger): ReadonlySet<string> {
  const calls = new Set((run.outboundCalls ?? []).filter((call) => call.count > 0).map((call) => call.operation));
  if (triggered) for (const before of run.stubsOfTheActBefore ?? []) calls.delete(before);
  return calls;
}

/**
 * An operation the analysis left unresolved, a state applied to a whole system, has no runtime name: it reads as its
 * resolved siblings. With none, its system may be a variable's name no call bears, and it is presumed.
 */
function callsOperationOf(dependency: ScenarioDependency, model: ScenarioModel, calls: ReadonlySet<string>): boolean {
  if (dependency.key !== undefined) return calls.has(dependency.key);
  const siblings = model.dependencies.flatMap((other) => (other.system === dependency.system && other.key !== undefined ? [other.key] : []));
  return siblings.length === 0 || siblings.some((key) => calls.has(key));
}
