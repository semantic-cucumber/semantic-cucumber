import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { scenariosWithOneActOf } from '../../packages/cucumber/src/model/judgements/project/migration/scenarios-of-one-act';
import { useCaseHolesOf } from '../../packages/cucumber/src/model/judgements/project/migration/use-case-holes';
import { holeScenariosScreenOf, type HolesScreen } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/holes/use-case-holes';
import { guidanceSheetOf } from '../../packages/cucumber/src/report/pages/run-report/shared/guidance/guidance-sheet';
import { upgradedModelOf } from '../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { runKeyOf } from '../../packages/cucumber/src/vocabulary/scenario-identity';
import { reportScreensOf } from '../report-views/screens';
import { showsSystem, testGapsOfferedOn } from './expectations';
import { unverifiedEffectsInCheck } from './printed-outputs';

/** A block of the holes screen: its use case and the effects it shows, as the reader sees them. */
export interface UseCaseHolesShown {
  readonly useCase: string;
  readonly effects: readonly string[];
}

/** The blocks of the holes screen, in the order it draws them, from what the page receives. */
export function holesScreenShown(model: ReportModel): UseCaseHolesShown[] {
  const screen = reportScreensOf(model, new Date(0)).holes as HolesScreen | { readonly thrown: string };
  if ('thrown' in screen) throw new Error(`The holes screen could not be drawn: ${screen.thrown}`);
  return screen.blocks.map((block) => {
    if (block.count !== block.gaps.length) throw new Error(`The block of "${block.action}" counts ${block.count} effects and shows ${block.gaps.length}.`);
    return { useCase: block.action, effects: block.gaps.map((gap) => gap.system) };
  });
}

/** The effects the holes screen shows for a use case the model declares; none when it shows no block for it. */
export function holeEffectsShown(model: ReportModel, useCase: string): readonly string[] {
  if (!(model.actions ?? []).some((action) => action.name === useCase)) throw new Error(`The model declares no use case "${useCase}".`);
  return holesScreenShown(model).find((block) => block.useCase === useCase)?.effects ?? [];
}

/** Whether a list of names as the report shows them names the system: a table, an operation, a topic. */
export function showsEffect(shown: readonly string[], expected: string): boolean {
  return shown.some((name) => showsSystem(expected, name));
}

/** The use cases the sheet « Fill the holes » lists, each with the effects it names. */
export function holesSheetShown(model: ReportModel): UseCaseHolesShown[] {
  return guidanceSheetOf(upgradedModelOf(model), 'holes').items.map((item) => ({ useCase: textOf(item.label), effects: effectsNamedBy(item.detail) }));
}

/** The scenarios the dialog « See the scenarios » of a use case marks as producing one of its holes. */
export function holeProducersShown(model: ReportModel, useCase: string): string[] {
  const upgraded = upgradedModelOf(model);
  const scenarios = scenariosWithOneActOf(upgraded);
  const holes = useCaseHolesOf(scenarios, upgraded.execution ?? null);
  const dialog = holeScenariosScreenOf(useCase, holes, scenarios, (scenario) => upgraded.execution?.byScenario[runKeyOf(scenario)], {
    typeSaid: (family) => family,
    statusOf: () => undefined,
    statusSaid: (status) => status,
    scriptOf: (scenario) => scenario.label ?? scenario.scenario,
  });
  return dialog.cards.filter((card) => card.produces !== null).map((card) => card.script);
}

/** The effects the home's way forward « Fill the holes » counts, whether it gives them first or beside another reason. */
export function holesCountedOnTheHome(model: ReportModel): number {
  const count = testGapsOfferedOn(model).find(([reason]) => reason === 'holes')?.[1] ?? 0;
  if (typeof count !== 'number') throw new Error(`The home counts the holes as ${JSON.stringify(count)}.`);
  return count;
}

/** Whether `check` names the scenario among those that left an effect unchecked, with that effect. */
export function checkNamesUnchecked(check: string, scenario: string, system: string): boolean {
  return showsEffect(unverifiedEffectsInCheck(check).named.get(scenario) ?? [], system);
}

function textOf(text: unknown): string {
  if (typeof text !== 'string') throw new Error(`Expected a text written as is, not ${JSON.stringify(text)}.`);
  return text;
}

function effectsNamedBy(detail: unknown): string[] {
  if (detail === null || typeof detail !== 'object' || !('list' in detail)) throw new Error(`Expected the list of the effects, not ${JSON.stringify(detail)}.`);
  return (detail as { readonly list: readonly unknown[] }).list.map(textOf);
}
