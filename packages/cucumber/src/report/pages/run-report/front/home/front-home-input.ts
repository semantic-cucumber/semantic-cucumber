import { elementRunOf } from '../element-run';
import { actionCoverageShownOf, coverageShownOf, measuresOfTheSuiteLeftOut } from '../../../../../model/judgements/project/run/coverage-shown';
import { useCasesOpenToAnonymousOf } from '../../../../../model/judgements/project/use-cases/open-to-anonymous';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import { coverageTier } from '../../back/home/coverage-tier';
import {
  actionLabel,
  elementCatalog,
  frontSynthesis,
  isFrontCorpus,
  type FrontSynthesis,
  pageLabel,
  pageSections,
  rightsTested,
} from '../../../../../model/judgements/project/front-facet';
import { synthesisChecks } from '../../../../../model/judgements/project/front/front-checks';
import { frontHomeScreenOf, type FrontHomeInput, type FrontHomeLabels, type FrontHomeScreen } from './front-home-view';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import { scenariosWithOneActOf } from '../../../../../model/judgements/project/migration/scenarios-of-one-act';
import { waysScreenOf } from '../../shared/way/way-view';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { displayNameOf, runStatusOf, type RunReading } from '../front-runs';

type Parameters = { [K in keyof FrontHomeInput]: unknown };

/** What the run says of each page and each right of a front: one reading, for its home and its Pages. */
export function frontSynthesisOf(model: ReportModel): FrontSynthesis {
  const scenarios = model.scenarios;
  const execution = model.execution as unknown as RunReading | null;
  const byKey = new Map(scenarios.map((scenario) => [runKeyOf(scenario), scenario]));
  const statusOf = (keyed: { readonly key: string }) => {
    const scenario = byKey.get(keyed.key);
    return scenario === undefined ? undefined : runStatusOf(scenario, execution);
  };
  const keyed = (listed: readonly (typeof scenarios)[number][]) => listed.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })) as never;
  return frontSynthesis((model.pages ?? []) as never, keyed(scenariosWithOneActOf(model)), statusOf as never, keyed(scenarios));
}

/** What the front home reads in the model of the page: the run's health, what the corpus left untested, its ways. */
export function frontHomeInputOf(model: ReportModel): FrontHomeInput {
  const pages = model.pages ?? [];
  const scenarios = model.scenarios;
  const execution = model.execution as unknown as RunReading | null;
  const synthesis = frontSynthesisOf(model);
  const ways = model.ways ?? [];
  const shown = coverageShownOf(model);
  const { score } = shown.synthesis;
  const acrossTheSuite = !measuresOfTheSuiteLeftOut(model);
  const input: Parameters = {
    project: model.project,
    synthesis,
    played: execution?.summary?.scenarios ?? synthesis,
    coverage: actionCoverageShownOf(model) ?? null,
    rights: acrossTheSuite ? rightsTested(synthesis) : null,
    useCaseCases: { covered: score.coveredCases, total: score.totalCases },
    checks: acrossTheSuite ? synthesisChecks(synthesis, (actionCoverageShownOf(model) ?? null) as never, (execution ? ways : []) as never, useCasesOpenToAnonymousOf(model.actions ?? [])) : { todo: [], held: [] },
    catalog: elementCatalog(pages as never, elementRunOf(model)),
    scenarios,
    ways: ways.length,
    waysScreen: waysScreenOf({
      ways: ways as never,
      executed: Boolean(execution),
      summary: (execution?.summary ?? null) as never,
      scenarios: scenarios as never,
    }),
    sections: pageSections(pages as never, synthesis),
  };
  return input as FrontHomeInput;
}

/** The names the front home reads from the report: its pages by their description, its scenarios by their label. */
export function frontHomeLabelsOf(model: ReportModel): FrontHomeLabels {
  const pages = (model.pages ?? []) as never;
  return {
    pageName: (route) => capitalizeFirst(pageLabel(route, pages)),
    scenarioName: (scenario) => displayNameOf(scenario as { label?: string }),
    actionLabel: (action) => actionLabel(action as never),
    tierOf: coverageTier,
  };
}

/** What the front home is drawn from: its screen, and where its links lead (the page it never saw, its scenarios to migrate). */
export interface FrontHomePageView {
  readonly screen: FrontHomeScreen;
  readonly unvisitedPage: string | null;
  readonly draftKeys: readonly string[];
}

/** The front home's view, computed once by the server; none for a corpus that declares no page. */
export function frontHomePageViewOf(model: ReportModel): FrontHomePageView | null {
  if (!isFrontCorpus((model.pages ?? []) as never)) return null;
  const input = frontHomeInputOf(model);
  const screen = frontHomeScreenOf(input, frontHomeLabelsOf(model));
  return {
    screen,
    unvisitedPage: input.synthesis.unvisitedPages[0] ?? null,
    draftKeys: (screen.inventory?.migrate.drafts ?? []).map((draft) => runKeyOf(model.scenarios[draft.scenario]!)),
  };
}
