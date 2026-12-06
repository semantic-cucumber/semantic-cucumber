import { isDecidable } from '../../packages/cucumber/src/model/judgements/project/cases/case-applicability';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { scenariosWithOneActOf } from '../../packages/cucumber/src/model/judgements/project/migration/scenarios-of-one-act';
import { apiMocksOf, apisInputOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/apis/api-view';
import { holeEffectKeyOf, useCaseHolesOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/holes/use-case-holes';

/** What the APIs view says of the mocks of each scenario, by its key: read through the view, a command by its outputs, a query by its inputs. */
export function evidenceByScenario(model: ReportModel): Map<string, Set<string>> {
  const input = apisInputOf(model);
  const said = new Map<string, Set<string>>();
  for (const endpoint of input.apis.flatMap((api) => api.endpoints)) {
    for (const mock of apiMocksOf(input, endpoint, endpoint.kind)) {
      const evidence = said.get(mock.scenario.key) ?? new Set<string>();
      evidence.add(mock.evidence);
      said.set(mock.scenario.key, evidence);
    }
  }
  return said;
}

/** The holes of each use case, as `use case ## effect`, sorted: what the home's track and the holes page count. */
export function holesOf(model: ReportModel): string[] {
  return useCaseHolesOf(scenariosWithOneActOf(model), model.execution ?? null)
    .flatMap((holes) => holes.gaps.map((gap) => `${holes.action} ## ${holeEffectKeyOf(gap)}`))
    .sort();
}

/**
 * The cases a scenario writes that the run did not play, by use case: those the coverage counts, an expected case of a
 * route that applies to it, of an event or of a screen (synthesis.ts, the count of the cases not played).
 */
export function notPlayedCasesOf(model: ReportModel): (readonly [useCase: string, kind: string, trigger?: string])[] {
  return model.actions
    .flatMap((action) =>
      [...action.cases.filter(isDecidable), ...[...(action.eventCases ?? []), ...(action.uiCases ?? [])].filter((entry) => entry.expected)]
        .filter((entry) => entry.written === true && entry.proof === 'notPlayed')
        .map((entry): readonly [string, string, string?] => ('trigger' in entry && entry.trigger !== undefined ? [action.name, entry.kind, entry.trigger] : [action.name, entry.kind])),
    )
    .sort(([one, oneKind, oneTrigger = ''], [other, otherKind, otherTrigger = '']) => one.localeCompare(other) || oneKind.localeCompare(otherKind) || oneTrigger.localeCompare(otherTrigger));
}
