import { referenceKeyOf } from '../../../../facts/run/execution';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import type { MeasuredChange } from '../../outputs/operation-output';
import { effectsCheckedByUseCase, holeEffectKeyOf, useCaseHolesOf, type HoleExecution, type HoleScenario, type UseCaseHoles } from '../../migration/use-case-holes';
import { runGapsOf, type GapRun, type ScenarioGap } from './gaps-by-scenario';
import { isFrontCorpus } from '../../front-facet';

/** The use cases a model knows, for the end of the run and `check` to count the effects as its report does. */
export interface UseCasesOfTheModel {
  readonly scenariosWithOneAct: readonly HoleScenario[];
  readonly scenariosOfSeveralActs: readonly Pick<HoleScenario, 'key' | 'feature' | 'scenario'>[];
  readonly execution: HoleExecution | null;
}

/** Never added up: the holes are effects of a use case, the others scenarios, each named in its own unit. */
export interface UnverifiedEffectsByUseCase {
  readonly holes: readonly UseCaseHoles[];
  readonly checkedElsewhere: readonly ScenarioGap[];
  readonly severalUseCases: readonly ScenarioGap[];
  /** Left as the run found them, scenario by scenario: nothing in the model tells for sure where they belong. */
  readonly unsorted: readonly ScenarioGap[];
}

type EffectPlace = 'hole' | 'checkedElsewhere' | 'severalUseCases' | 'unsorted';
type MeasuredRun = GapRun & { readonly silentEffects?: readonly MeasuredChange[] };

// A front shows its effects scenario by scenario, with no screen of holes: its outputs keep the count by scenario.
export function useCasesOfTheModel(model: Partial<UseCasesOfTheModel> & { readonly pages?: Parameters<typeof isFrontCorpus>[0] }): UseCasesOfTheModel | undefined {
  if (isFrontCorpus(model.pages ?? []) || model.scenariosWithOneAct === undefined || model.execution === undefined) return undefined;
  return { scenariosWithOneAct: model.scenariosWithOneAct, scenariosOfSeveralActs: model.scenariosOfSeveralActs ?? [], execution: model.execution };
}

export function unverifiedEffectsByUseCaseOf(runs: readonly MeasuredRun[], useCases: UseCasesOfTheModel, defaultWayOf: (scenarioKey: string) => string): UnverifiedEffectsByUseCase {
  const holes = useCaseHolesOf(useCases.scenariosWithOneAct, useCases.execution);
  const placeOf = effectPlaces(holes, useCases);
  const gapsWhere = (place: EffectPlace): readonly ScenarioGap[] => runGapsOf(runs, defaultWayOf, (run, effect) => placeOf(referenceKeyOf(run), effect) === place).unverifiedEffects;
  return { holes, checkedElsewhere: gapsWhere('checkedElsewhere'), severalUseCases: gapsWhere('severalUseCases'), unsorted: gapsWhere('unsorted') };
}

export function unverifiedEffectCount(found: Pick<UnverifiedEffectsByUseCase, 'holes'>): number {
  return found.holes.reduce((total, holes) => total + holes.gaps.length, 0);
}

function effectPlaces(holes: readonly UseCaseHoles[], useCases: UseCasesOfTheModel): (scenarioKey: string, effect: MeasuredChange) => EffectPlace {
  const holeKeysOf = new Map(holes.map((holes) => [holes.action, new Set(holes.gaps.map(holeEffectKeyOf))]));
  const checkedBy = effectsCheckedByUseCase(useCases.scenariosWithOneAct, useCases.execution);
  const actionOf = new Map(useCases.scenariosWithOneAct.flatMap((scenario) => (scenario.actions?.length === 1 ? [[runKeyOf(scenario), scenario.actions[0]!] as const] : [])));
  const ofSeveralActs = new Set(useCases.scenariosOfSeveralActs.map(runKeyOf));
  return (scenarioKey, effect) => {
    if (ofSeveralActs.has(scenarioKey)) return 'severalUseCases';
    const action = actionOf.get(scenarioKey);
    const key = holeEffectKeyOf(effect);
    if (action === undefined) return 'unsorted';
    if (holeKeysOf.get(action)?.has(key) === true) return 'hole';
    // Read by another way of doing of the same scenario only, it is checked by no other scenario of the use case.
    const readers = [...(checkedBy.get(action)?.get(key) ?? [])];
    return readers.some((reader) => reader !== scenarioKey) ? 'checkedElsewhere' : 'unsorted';
  };
}
