import { elementRunOf } from '../element-run';
import { unmeasuredReserveOf } from '../unmeasured-reserve';
import { pageCrossingOf, type CrossedPage, type LeadAction, type PageCrossingScreen, type UncountedOnPage } from './page-crossing';
import type { CountedActions } from './action-counts';
import { actionLabel } from '../../../../../model/judgements/project/front-facet';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import type { MessageKey } from '../../../../../i18n/catalogs';
import type { Translate } from '../../../../../i18n/translate';
import { statusSaidOf } from '../../../../ui/text/case-labels';
import { cardRuns, cardsByType, pageElementCards, pageSections, refusalsOn, stackCards, type PageElementCard } from '../../../../../model/judgements/project/front-facet';
import { elementTypeOf } from '../elements/front-elements-view';
import {
  captureCaptionScreenOf,
  frontPageGridSectionsOf,
  frontPageScreenOf,
  frontPagesGridScreenOf,
  pageElementsScreenOf,
  pageTabsOf,
  type CaptionScreen,
  type ElementUseRun,
  type FrontPageScreen,
  type FrontPagesGridScreen,
  type PageElementsScreen,
} from './front-pages-view';
import type { ReportModel } from '../../../../../model/judgements/project/model';
import type { Translate as ReportTranslate } from '../../../../shell/start/page-context';
import { frontSynthesisOf } from '../home/front-home-input';
import { displayNameOf, runStatusOf, type RunReading } from '../front-runs';
import { scenariosWithOneActOf } from '../../../../../model/judgements/project/migration/scenarios-of-one-act';
import { actionCoverageShownOf, measuresOfTheSuiteLeftOut } from '../../../../../model/judgements/project/run/coverage-shown';

type Scenario = ReportModel['scenarios'][number];

/** A page of a front as its Pages read it: the scenarios crossing it, its capture, the actions the screens showed on it. */
interface ShownPage {
  readonly route: string;
  readonly kind: string;
  readonly description?: string;
  readonly role?: string;
  readonly scenarios: readonly string[];
  readonly capture?: { readonly scenario: string; readonly frame: number };
}

interface CaptureFrame {
  readonly snapshot?: unknown;
  readonly step?: number;
  readonly moment?: string;
}

interface CapturingRun {
  readonly byScenario: Readonly<Record<string, { readonly status?: string; readonly replay?: { readonly frames: readonly CaptureFrame[] } } | undefined>>;
}

/** What the Pages read of the model, once per model: its pages shown, its scenarios by key, its run. */
export interface PagesReading {
  readonly model: ReportModel;
  readonly pages: readonly ShownPage[];
  readonly byKey: ReadonlyMap<string, Scenario>;
  /** The keys of the scenarios of one act: those a page counts as crossing it. */
  readonly withOneAct: ReadonlySet<string>;
  readonly execution: CapturingRun | null;
  readonly ofAPart: boolean;
  readonly actions: (route: string) => (CrossedPage & CountedActions & { readonly route: string }) | undefined;
  readonly uncounted: (route: string) => UncountedOnPage;
}

interface PagesCoverage {
  readonly pages: readonly { readonly route: string }[];
  readonly outsideScopes: readonly { readonly route: string; readonly actions: NonNullable<UncountedOnPage['outsideScopes']> }[];
  readonly seenOnlyDisabled: readonly (LeadAction & { readonly route: string })[];
  readonly inShadow: readonly { readonly route: string; readonly count: number }[];
}

export function pagesReadingOf(model: ReportModel): PagesReading {
  const coverage = actionCoverageShownOf(model as unknown as { readonly actionCoverage?: PagesCoverage });
  return {
    model,
    pages: ((model.pages ?? []) as unknown as ShownPage[]).filter((page) => page.kind === 'page'),
    byKey: new Map(model.scenarios.map((scenario) => [runKeyOf(scenario), scenario])),
    withOneAct: new Set(scenariosWithOneActOf(model).map(runKeyOf)),
    execution: (model.execution ?? null) as unknown as CapturingRun | null,
    ofAPart: measuresOfTheSuiteLeftOut(model),
    actions: (route) => coverage?.pages.find((page) => page.route === route) as never,
    uncounted: (route) => ({
      outsideScopes: coverage?.outsideScopes.find((screen) => screen.route === route)?.actions ?? [],
      seenOnlyDisabled: coverage?.seenOnlyDisabled.filter((action) => action.route === route) ?? [],
      inShadow: coverage?.inShadow.find((page) => page.route === route)?.count ?? 0,
    }),
  };
}

const crossingOf = (reading: PagesReading, page: ShownPage): Scenario[] =>
  page.scenarios.filter((key) => reading.withOneAct.has(key)).map((key) => reading.byKey.get(key)).filter((scenario): scenario is Scenario => scenario !== undefined);

function frameAt(reading: PagesReading, at: ShownPage['capture']): CaptureFrame | undefined {
  const run = at && reading.execution ? reading.execution.byScenario[at.scenario] : undefined;
  return run?.replay?.frames[at!.frame];
}

/** Where a capture comes from: its scenario, the step around it, and whether that scenario passed. */
export function captionOf(reading: PagesReading, at: ShownPage['capture']): CaptionScreen | null {
  const scenario = at && reading.byKey.get(at.scenario);
  const status = at && reading.execution ? reading.execution.byScenario[at.scenario]?.status : undefined;
  return captureCaptionScreenOf(at, frameAt(reading, at), scenario as never, status, displayNameOf as never);
}

/** Whether a page's capture can be rebuilt: its frame holds a snapshot, and the page carries what rebuilds it. */
export function capturable(reading: PagesReading, route: string, capturesShown: boolean): boolean {
  const page = reading.pages.find((candidate) => candidate.route === route);
  return Boolean(page && frameAt(reading, page.capture)?.snapshot && capturesShown);
}

/** The grid of the Pages: each page shown by who may see it, its capture's origin, what the run did on it. */
export function frontPagesGridOf(reading: PagesReading): FrontPagesGridScreen {
  const synthesis = frontSynthesisOf(reading.model);
  const sections = frontPageGridSectionsOf(pageSections((reading.model.pages ?? []) as never, synthesis));
  return frontPagesGridScreenOf(
    reading.pages.map((page) => ({
      ...page,
      crossing: crossingOf(reading, page),
      coverage: reading.actions(page.route),
      refusals: reading.ofAPart ? [] : refusalsOn(page.route, synthesis),
      caption: captionOf(reading, page.capture),
    })) as never,
    sections,
    Boolean(reading.execution),
    unmeasuredReserveOf(actionCoverageShownOf(reading.model)),
  );
}

/** A page opened: its screen, the scenarios crossing it, its element cards and those its tabs keep apart. */
export interface OpenedPage {
  readonly screen: FrontPageScreen;
  /** The use cases crossing the page beside the actions only gestures touched, when the run measured it. */
  readonly crossingLeads: PageCrossingScreen | null;
  readonly capture: ShownPage['capture'];
  readonly crossing: readonly Scenario[];
  readonly cards: readonly PageElementCard[];
  readonly ofAPart: boolean;
  readonly ignored: readonly PageElementCard[];
  readonly used: readonly PageElementCard[];
}

export function openedPageOf(
  reading: PagesReading,
  route: string,
  view: string,
  scenariosTab: boolean,
  translate: ReportTranslate,
  capturesShown: boolean,
): OpenedPage | null {
  const page = reading.pages.find((candidate) => candidate.route === route);
  if (page === undefined) return null;
  const crossing = crossingOf(reading, page);
  const execution = reading.execution as unknown as RunReading | null;
  const cards = pageElementCards(
    page as never,
    actionsPlayedOn(reading, route) as never,
    scenariosWithOneActOf(reading.model).map((scenario) => ({ ...scenario, key: runKeyOf(scenario) })) as never,
    translate as Translate<MessageKey>,
    elementRunOf(reading.model as never),
  );
  const screen = frontPageScreenOf(
    page as never,
    {
      executed: Boolean(execution),
      ofAPart: reading.ofAPart,
      crossing,
      cards,
      view,
      scenariosTab,
      capturable: capturable(reading, route, capturesShown),
      caption: captionOf(reading, page.capture),
    },
    { scenarioName: displayNameOf as never, statusOf: (scenario) => runStatusOf(scenario as never, execution), statusSaid: statusSaidOf },
  );
  const { ignored, used } = pageTabsOf(cards, { executed: Boolean(execution), ofAPart: reading.ofAPart }, 'elements', false, crossing.length);
  const crossingLeads = pageCrossingOf(reading.actions(route), (action) => actionLabel(action), reading.uncounted(route));
  return { screen, crossingLeads, capture: page.capture, crossing, cards, ofAPart: reading.ofAPart, ignored, used };
}

// After a part of the suite the cards keep what the scenarios played did on the page, their captures and the types
// the screen gave them, but no action left undeclared: that list is made across the suite.
function actionsPlayedOn(reading: PagesReading, route: string): readonly { readonly declared?: boolean }[] {
  const played = (reading.model as unknown as { readonly actionCoverage?: { readonly pages: readonly { readonly route: string; readonly actions: readonly { readonly declared?: boolean }[] }[] } })
    .actionCoverage?.pages.find((page) => page.route === route)?.actions ?? [];
  return reading.ofAPart ? played.filter((action) => action.declared === true) : played;
}

/** The element cards of one tab of a page, by type, with the stacks the reader unfolded. */
export function pageElementsOf(
  cards: readonly PageElementCard[],
  expanded: ReadonlySet<string>,
  tab: string,
  run: ElementUseRun,
  capturesShown: boolean,
  translate: ReportTranslate,
): { readonly screen: PageElementsScreen; readonly shown: readonly PageElementCard[] } {
  const say = translate as Translate<MessageKey>;
  const shown = stackCards(cards, expanded, say);
  const screen = pageElementsScreenOf(
    {
      shown,
      groups: cardsByType(shown).map((group) => ({ type: group.type, count: group.cards.length, runs: cardRuns(group.cards, expanded, say) })),
      tab,
      run,
      shotsShown: capturesShown,
    },
    elementTypeOf,
  );
  return { screen, shown };
}
