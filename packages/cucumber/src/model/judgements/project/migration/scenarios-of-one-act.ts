import type { ScenarioEntry } from '../../../facts/project/scenarios';
import type { ScenarioModel } from '../../../scenario-model';
import { actsOf } from '../../../acts';
import type { JudgedCorpus } from './incomplete-scenarios';

/** A scenario that plays several acts, with its acts in the order written. */
export interface ScenarioOfSeveralActs extends ScenarioEntry {
  readonly playedActs: readonly string[];
}

/** The lists of scenarios a judged model holds: the whole suite, and the scenarios of one act its judgements read. */
export interface ScenarioLists<Scenario> {
  readonly scenarios?: readonly Scenario[];
  readonly scenariosWithOneAct?: readonly Scenario[];
  readonly scenariosOfSeveralActs?: readonly Scenario[];
}

/** The scenarios of one act of a model; one judged before any was set apart holds them all among its scenarios. */
export function scenariosWithOneActOf<Scenario>(model: {
  readonly scenarios?: readonly Scenario[] | null;
  readonly scenariosWithOneAct?: readonly Scenario[];
}): readonly Scenario[] {
  return model.scenariosWithOneAct ?? model.scenarios ?? [];
}

/**
 * A model judged before its scenarios held the whole suite: from 2026-11-04, those of several When were set apart
 * from them, before that none was.
 */
export function withEveryScenario<Scenario, Model extends ScenarioLists<Scenario>>(model: Model): Model {
  if (model.scenariosWithOneAct !== undefined || model.scenarios === undefined) return model;
  return { ...model, scenarios: [...model.scenarios, ...(model.scenariosOfSeveralActs ?? [])], scenariosWithOneAct: model.scenarios };
}

/**
 * The suite in its order, and apart the scenarios of one act its judgements read. A scenario of several acts carries
 * them in both lists it is in: the Box of one opened from any list gives way to its acts.
 */
export function scenarioListsOf(
  entries: readonly ScenarioEntry[],
  models: readonly ScenarioModel[],
  counted: readonly ScenarioModel[],
  corpus: JudgedCorpus,
): { scenarios: ScenarioEntry[]; scenariosWithOneAct: ScenarioEntry[]; scenariosOfSeveralActs: ScenarioOfSeveralActs[] } {
  const countedKeys = new Set(counted.map((model) => model.key));
  const modelOf = new Map(models.map((model) => [model.key, model]));
  const apart = new Map(
    entries
      .filter((entry) => !countedKeys.has(entry.key))
      .map((entry): [string, ScenarioOfSeveralActs] => [entry.key, { ...entry, playedActs: actsOf(modelOf.get(entry.key) ?? {}, corpus).map((act) => act.text) }]),
  );
  return {
    scenarios: entries.map((entry) => apart.get(entry.key) ?? entry),
    scenariosWithOneAct: entries.filter((entry) => countedKeys.has(entry.key)),
    scenariosOfSeveralActs: [...apart.values()],
  };
}
