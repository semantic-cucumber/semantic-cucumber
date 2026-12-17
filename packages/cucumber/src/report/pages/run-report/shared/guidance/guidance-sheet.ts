import type { ReportModel } from '../../../../../model/judgements/project/model';
import { scenariosToMigrate } from '../../../../../model/judgements/project/migration/scenarios-to-migrate';
import { onlyNominalUseCasesOf, unwrittenCasesOf } from '../../../../../model/judgements/project/synthesis';
import { actionLabel, pageLabel } from '../../../../../model/judgements/project/front-facet';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { useCaseHolesOf } from '../../../../../model/judgements/project/migration/use-case-holes';
import { backGuidanceSheetOf, type BackGuidanceReading } from '../../back/home/guidance/back-guidance';
import { frontSynthesisOf } from '../../front/home/front-home-input';
import { frontGuidanceSheetOf, type FrontGuidanceReading } from '../../front/home/front-guidance';
import type { GuidanceSheetView } from './guidance-sheet-view';
import { useCasesOpenToAnonymousOf } from '../../../../../model/judgements/project/use-cases/open-to-anonymous';
import { actionCoverageShownOf, coverageShownOf, measuresOfTheSuiteLeftOut } from '../../../../../model/judgements/project/run/coverage-shown';
import { scenariosWithOneActOf } from '../../../../../model/judgements/project/migration/scenarios-of-one-act';

const FRONT_CARDS = [
  'unvisited-pages',
  'scope-not-found',
  'never-enabled',
  'access-pages',
  'access-outcomes',
  'reserved-rights',
  'access-contradictions',
  'anonymous-admitted',
  'anonymous-access',
  'failing-ways',
  'unproven-ways',
];

export function isFrontCard(card: string): boolean {
  return FRONT_CARDS.includes(card);
}

/** The sheet of a card of the home, a front's check or a back's way forward, read in the model the page holds. */
export function guidanceSheetOf(model: ReportModel, card: string): GuidanceSheetView {
  return isFrontCard(card) ? frontGuidanceSheetOf(card, frontGuidanceReadingOf(model)) : backGuidanceSheetOf(card, backGuidanceReadingOf(model));
}

function frontGuidanceReadingOf(model: ReportModel): FrontGuidanceReading {
  const pages = (model.pages ?? []) as never;
  return {
    playedOutsideRun: model.execution?.summary.playedOutsideRun === true,
    synthesis: frontSynthesisOf(model),
    coverage: (actionCoverageShownOf(model) ?? null) as FrontGuidanceReading['coverage'],
    ofAPart: measuresOfTheSuiteLeftOut(model),
    ways: model.ways ?? [],
    openToAnonymous: useCasesOpenToAnonymousOf(model.actions ?? []),
    pageName: (route) => capitalizeFirst(pageLabel(route, pages)),
    actionLabel: (action) => actionLabel({ copies: 1, ...action } as never),
  };
}

function backGuidanceReadingOf(model: ReportModel): BackGuidanceReading {
  const execution = model.execution;
  const scenarios = model.scenarios;
  const shown = coverageShownOf(model);
  return {
    ways: model.ways ?? [],
    executed: execution !== null,
    playedOutsideRun: execution?.summary.playedOutsideRun === true,
    migration: execution?.migration ?? null,
    matrix: execution?.matrix ?? null,
    unwrittenCases: unwrittenCasesOf(shown.actions),
    holes: useCaseHolesOf(scenariosWithOneActOf(model), execution),
    untestedRoutes: model.http?.untested ?? [],
    incompleteness: model.incompleteness ?? null,
    toMigrate: model.incompleteness ? scenariosToMigrate(model.incompleteness) : null,
    onlyNominal: onlyNominalUseCasesOf(shown.actions),
    scenarioName: (key) => {
      const scenario = scenarios.find((each) => runKeyOf(each) === key);
      return scenario === undefined ? key : (scenario.label ?? scenario.scenario);
    },
  };
}
