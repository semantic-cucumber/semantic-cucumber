import type { CardRun, PageElementCard, PageSection } from '../../../../../model/judgements/project/front-facet';
import { listed, catalogText, type Listed, type ViewText, type CatalogText } from '../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { actionCountLinesOf, type ActionCountLine, type CountedActions } from './action-counts';

export interface GridPage {
  readonly route: string;
  readonly description?: string;
  readonly role?: string;
  readonly scenarios: readonly string[];
  readonly regions?: readonly unknown[];
  readonly targets?: readonly unknown[];
}

export interface CrossingScenario {
  readonly actors: readonly string[];
  readonly inputs: readonly { readonly family: string; readonly system: string }[];
  readonly effects: readonly { readonly family: string; readonly system: string }[];
}

export interface PageCard {
  readonly title: string;
  readonly badge?: string;
  readonly declaredElements: number;
  readonly refusals: readonly string[];
  readonly actors: readonly string[];
  readonly scenarios: number;
  readonly apis: number;
  readonly actions?: CountedActions;
}

export interface CaptureCaption {
  readonly scenario: string;
  readonly frame: number;
  readonly when: CatalogText;
  readonly failed: boolean;
}

export interface ElementTabCard {
  readonly family: string;
  readonly scenarios: readonly string[];
  readonly onlyAbsent?: true;
  readonly landmarkFor?: readonly string[];
  readonly neverShown?: true;
}

export interface PageTabs<C extends ElementTabCard> {
  readonly first: string;
  readonly tabs: readonly { readonly view: 'ignored' | 'used' | 'all' | 'scenarios'; readonly count: number; readonly warn: boolean }[];
  readonly ignored: readonly C[];
  readonly used: readonly C[];
}

export function frontPagesLedeOf(pages: readonly GridPage[], executed: boolean): CatalogText[] {
  return [
    { key: 'front.pages.declared', params: { count: pages.length } },
    ...(executed ? [{ key: 'front.pages.crossed' as const, params: { count: pages.filter((page) => page.scenarios.length).length } }] : []),
  ];
}

// Who may see a page is declared, run or not. An empty section says something, but the pages that declare nothing
// only come from a model written before they did: shown when there are some, never as an empty promise.
export function frontPageGridSectionsOf(sections: readonly PageSection[]): { readonly kind: string; readonly routes: readonly string[] }[] {
  return sections
    .filter((section) => section.kind !== 'unestablished' || section.routes.length > 0)
    .map((section) => ({ kind: section.kind, routes: section.routes }));
}

export function frontPageCardOf(
  page: GridPage,
  crossing: readonly CrossingScenario[],
  coverage: CountedActions | undefined,
  refusals: readonly string[],
): PageCard {
  const ROLE_BADGE: Readonly<Record<string, string>> = { UNAUTHENTICATED: '🔑 401', FORBIDDEN: '🔒 403', NOT_FOUND: '❓ 404' };
  const badge = page.role === undefined ? undefined : ROLE_BADGE[page.role];
  const partners = new Set(
    crossing.flatMap((scenario) => [...scenario.inputs, ...scenario.effects].filter((system) => system.family === 'partner').map((system) => system.system)),
  );
  return {
    title: page.description || page.route,
    ...(badge ? { badge } : {}),
    declaredElements: (page.regions || []).length + (page.targets || []).length,
    refusals,
    actors: [...new Set(crossing.flatMap((scenario) => scenario.actors))],
    scenarios: crossing.length,
    apis: partners.size,
    ...(coverage ? { actions: { declared: coverage.declared, undeclared: coverage.undeclared } } : {}),
  };
}

// Where a capture comes from: its scenario, the step around it, and whether that scenario passed.
export function captureCaptionOf(
  at: { readonly scenario: string; readonly frame: number } | undefined,
  frame: { readonly step?: number; readonly moment?: string } | undefined,
  scenario: { readonly gherkin?: readonly { readonly text: string }[] } | undefined,
  runStatus: string | undefined,
): CaptureCaption | null {
  if (!at || !frame || !scenario) return null;
  const step = frame.step !== undefined ? (scenario.gherkin || [])[frame.step] : undefined;
  const when: CatalogText = !step
    ? { key: 'front.capture.atArrival' }
    : { key: frame.moment === 'outcome' ? 'front.capture.afterCheck' : 'front.capture.beforeGesture', params: { step: step.text } };
  return { scenario: at.scenario, frame: at.frame, when, failed: runStatus === 'failed' };
}

export interface ElementUseRun {
  readonly executed: boolean;
  readonly ofAPart: boolean;
}

// `elements` asks for the page's default: what tests leave aside when there is some, else what they use. After a part
// of the suite no element is said left aside: the scenarios that use it may be among those the run left out.
export function pageTabsOf<C extends ElementTabCard>(cards: readonly C[], run: ElementUseRun, view: string, scenariosTab: boolean, scenarios: number): PageTabs<C> {
  const { executed } = run;
  const usedOrIgnored = executed && !run.ofAPart;
  const employed = (card: C): boolean => card.scenarios.length > 0 || (card.landmarkFor?.length ?? 0) > 0;
  const ignored = cards.filter((card) => !employed(card));
  const used = cards.filter(employed);
  const first = view === 'elements' ? (!usedOrIgnored ? 'all' : ignored.length ? 'ignored' : 'used') : view;
  const tabs: PageTabs<C>['tabs'][number][] = usedOrIgnored
    ? [
        { view: 'ignored', count: ignored.length, warn: ignored.length > 0 },
        { view: 'used', count: used.length, warn: false },
      ]
    : [{ view: 'all', count: cards.length, warn: false }];
  if (executed && scenariosTab) tabs.push({ view: 'scenarios', count: scenarios, warn: false });
  return { first, tabs, ignored, used };
}

export function elementUseOf(card: ElementTabCard, run: ElementUseRun): CatalogText {
  if (!run.executed) return { key: 'front.noRun' };
  const read = card.family === 'read';
  if (!card.scenarios.length && card.landmarkFor?.length) return { key: 'front.element.landmarkFor', params: { count: card.landmarkFor.length } };
  if (!card.scenarios.length) return unusedTextOf(card.family, run, card.neverShown === true);
  if (read && card.onlyAbsent) return { key: 'front.element.readOnlyAbsent', params: { count: card.scenarios.length } };
  return { key: 'front.element.usedBy', params: { count: card.scenarios.length } };
}

/** What a card says of a declared element no scenario used: after a part of the suite, only that this run did not. */
export function unusedTextOf(family: string, run: ElementUseRun, neverShown: boolean): CatalogText {
  const read = family === 'read';
  if (run.ofAPart) return { key: read ? 'front.element.notReadByThisRun' : 'front.element.notActedByThisRun' };
  if (neverShown) return { key: 'front.element.neverShown' };
  return { key: read ? 'front.element.neverRead' : 'front.element.neverActed' };
}

export function emptyTabOf(tab: string): CatalogText {
  return { key: tab === 'ignored' ? 'front.elements.emptyIgnored' : tab === 'used' ? 'front.elements.emptyUsed' : 'front.elements.empty' };
}

export function employedCardsOf<C extends ElementTabCard>(cards: readonly C[], scenarioKey: string): C[] {
  return cards.filter((card) => card.scenarios.includes(scenarioKey));
}

export function captureLegendOf(tab: string, shown: number, framed: number): { readonly framed?: CatalogText; readonly absent?: CatalogText; readonly nothing?: CatalogText } {
  const absent = shown - framed;
  if (tab === 'scenario') {
    if (!shown) return { nothing: { key: 'front.capture.scenarioUsesNothing' } };
    return {
      framed: { key: 'front.capture.framedByScenario', params: { count: framed } },
      ...(absent ? { absent: { key: 'front.capture.absent' as const, params: { count: absent } } } : {}),
    };
  }
  const framedKey = tab === 'ignored' ? 'front.capture.framedIgnored' : tab === 'used' ? 'front.capture.framedUsed' : 'front.capture.framedAll';
  return { framed: { key: framedKey, params: { count: framed } }, ...(absent ? { absent: { key: 'front.capture.absentShownBelow' as const, params: { count: absent } } } : {}) };
}

export interface CaptionScreen {
  readonly scenario: string;
  readonly frame: number;
  readonly failed: boolean;
  readonly title: CatalogText;
  readonly name: string;
  readonly when: CatalogText;
  readonly failedLabel: CatalogText | null;
}

export interface GridPageReading extends GridPage {
  readonly crossing: readonly CrossingScenario[];
  readonly coverage: CountedActions | undefined;
  readonly refusals: readonly string[];
  readonly caption: CaptionScreen | null;
}

export interface GridCardScreen {
  readonly index: number;
  readonly title: string;
  readonly badge: string | null;
  readonly route: string;
  readonly declaredElements: CatalogText | null;
  readonly caption: CaptionScreen | null;
  readonly refusals: { readonly label: CatalogText; readonly items: readonly CatalogText[] } | null;
  readonly seenBy: CatalogText | null;
  readonly actors: readonly string[];
  readonly noScenario: CatalogText | null;
  readonly scenarios: CatalogText | null;
  readonly apis: CatalogText | null;
  readonly actions: readonly ActionCountLine[];
}

export interface FrontPagesGridScreen {
  readonly title: CatalogText;
  readonly lede: Listed;
  readonly reserve: CatalogText | null;
  readonly sections: readonly {
    readonly kind: string;
    readonly title: CatalogText;
    readonly count: number | null;
    readonly hint: CatalogText | null;
    readonly empty: CatalogText | null;
    readonly cards: readonly GridCardScreen[];
  }[];
}

export interface FrontPageScreen {
  readonly crumb: CatalogText;
  readonly title: string;
  readonly badge: string | null;
  readonly route: string;
  readonly open: CatalogText;
  readonly captureShown: boolean;
  readonly noCapture: CatalogText | null;
  readonly caption: CaptionScreen | null;
  readonly tabs: readonly { readonly view: string; readonly label: CatalogText; readonly count: number; readonly warn: boolean; readonly on: boolean }[];
  readonly scenarios: {
    readonly heading: CatalogText;
    readonly items: readonly { readonly status: { readonly status: string; readonly label: ViewText } | null; readonly name: string }[];
    readonly none: CatalogText | null;
    readonly pick: CatalogText;
  };
}

export type PageCardReading = PageElementCard & { readonly members?: readonly PageElementCard[] };

export interface PageElementCardScreen {
  readonly index: number;
  readonly name: string;
  readonly locator: string | null;
  readonly stacked: boolean;
  readonly noImage: CatalogText | null;
  readonly where: ViewText | null;
  readonly use: CatalogText;
  readonly unused: boolean;
  readonly undeclared: { readonly label: CatalogText; readonly hint: CatalogText } | null;
}

export interface PageElementsScreen {
  readonly empty: CatalogText | null;
  readonly groups: readonly {
    readonly type: string;
    readonly icon: string;
    readonly label: ViewText;
    readonly count: number;
    readonly runs: readonly { readonly band: { readonly slot: string; readonly label: CatalogText } | null; readonly cards: readonly PageElementCardScreen[] }[];
  }[];
}

export interface CaptureLegendScreen {
  readonly nothing: CatalogText | null;
  readonly framed: CatalogText | null;
  readonly absent: CatalogText | null;
}

export function frontPagesGridScreenOf(
  pages: readonly GridPageReading[],
  sections: readonly { readonly kind: string; readonly routes: readonly string[] }[],
  executed: boolean,
  reserve: CatalogText | null,
): FrontPagesGridScreen {
  const cardOf = (route: string): GridCardScreen => {
    const index = pages.findIndex((page) => page.route === route);
    const page = pages[index]!;
    const card = frontPageCardOf(page, page.crossing, page.coverage, page.refusals);
    const head = { index, title: capitalizeFirst(card.title), badge: card.badge ?? null, route: page.route };
    if (!executed)
      return { ...head, declaredElements: { key: 'front.page.declaredElements', params: { count: card.declaredElements } }, caption: null, refusals: null, seenBy: null, actors: [], noScenario: null, scenarios: null, apis: null, actions: [] };
    return {
      ...head,
      declaredElements: null,
      caption: page.caption,
      refusals: card.refusals.length
        ? { label: { key: 'front.page.refusals', params: { count: card.refusals.length } }, items: card.refusals.map((refusal) => ({ key: `front.page.refusal.${refusal}` }) as CatalogText) }
        : null,
      seenBy: { key: 'front.page.seenBy' },
      actors: card.actors.map((actor) => capitalizeFirst(actor)),
      noScenario: card.actors.length ? null : { key: 'front.page.noScenario' },
      scenarios: { key: 'front.page.scenarios', params: { count: card.scenarios } },
      apis: { key: 'front.page.apisCalled', params: { count: card.apis } },
      actions: actionCountLinesOf(card.actions),
    };
  };
  return {
    title: { key: 'tab.pages' },
    lede: listed(frontPagesLedeOf(pages, executed), 'dots'),
    reserve,
    sections: sections.map((section) => {
      const title = { key: `front.section.${section.kind}.title` } as CatalogText;
      return section.routes.length
        ? { kind: section.kind, title, count: section.routes.length, hint: { key: `front.section.${section.kind}.hint` } as CatalogText, empty: null, cards: section.routes.map(cardOf) }
        : { kind: section.kind, title, count: null, hint: null, empty: { key: `front.section.${section.kind}.empty` } as CatalogText, cards: [] };
    }),
  };
}

export function captureCaptionScreenOf<S extends { readonly gherkin?: readonly { readonly text: string }[] }>(
  at: { readonly scenario: string; readonly frame: number } | undefined,
  frame: { readonly step?: number; readonly moment?: string } | undefined,
  scenario: S | undefined,
  runStatus: string | undefined,
  scenarioName: (scenario: S) => string,
): CaptionScreen | null {
  const caption = captureCaptionOf(at, frame, scenario, runStatus);
  if (!caption) return null;
  return {
    scenario: caption.scenario,
    frame: caption.frame,
    failed: caption.failed,
    title: { key: 'front.capture.openReplay' },
    name: scenarioName(scenario!),
    when: caption.when,
    failedLabel: caption.failed ? { key: 'front.capture.failed' } : null,
  };
}

export function frontPageScreenOf<S>(
  page: GridPage,
  context: {
    readonly executed: boolean;
    readonly ofAPart: boolean;
    readonly crossing: readonly S[];
    readonly cards: readonly ElementTabCard[];
    readonly view: string;
    readonly scenariosTab: boolean;
    readonly capturable: boolean;
    readonly caption: CaptionScreen | null;
  },
  labels: { readonly scenarioName: (scenario: S) => string; readonly statusOf: (scenario: S) => string | undefined; readonly statusSaid: (status: string) => ViewText },
): FrontPageScreen {
  const title = page.description || page.route;
  const tabs = pageTabsOf(context.cards, context, context.view, context.scenariosTab, context.crossing.length);
  return {
    crumb: { key: 'front.page.crumb' },
    title: capitalizeFirst(title),
    badge: frontPageCardOf(page, [], undefined, []).badge ?? null,
    route: page.route,
    open: { key: 'front.pageSheet.open' },
    captureShown: context.executed,
    noCapture: context.capturable ? null : { key: 'front.capture.none' },
    caption: context.caption,
    tabs: tabs.tabs.map((tab) => ({ view: tab.view, label: { key: `front.page.tab.${tab.view}` } as CatalogText, count: tab.count, warn: tab.warn, on: tab.view === tabs.first })),
    scenarios: {
      heading: { key: 'front.pageSheet.scenarios', params: { count: context.crossing.length } },
      items: context.crossing.map((scenario) => {
        const status = labels.statusOf(scenario);
        return { status: status ? { status, label: labels.statusSaid(status) } : null, name: labels.scenarioName(scenario) };
      }),
      none: context.crossing.length ? null : { key: 'front.page.noScenarioCrosses' },
      pick: { key: 'front.page.scenario' },
    },
  };
}

export function pageElementsScreenOf(
  input: {
    readonly shown: readonly PageCardReading[];
    readonly groups: readonly { readonly type: string; readonly runs: readonly CardRun[]; readonly count: number }[];
    readonly tab: string;
    readonly run: ElementUseRun;
    readonly shotsShown: boolean;
  },
  elementType: (type: string) => { readonly icon: string; readonly label: ViewText },
): PageElementsScreen {
  const cardOf = (card: PageCardReading): PageElementCardScreen => ({
    index: input.shown.indexOf(card),
    name: card.name,
    locator: card.locator ?? null,
    stacked: Boolean(card.members),
    noImage: card.shot && input.shotsShown ? null : { key: input.run.executed ? 'front.element.noRunImage' : 'front.noRun' },
    where: card.description ? (card.members ? catalogText('front.element.whereUnfold', { description: card.description }) : card.description) : null,
    use: elementUseOf(card, input.run),
    unused: input.run.executed && !input.run.ofAPart && !card.scenarios.length && !card.landmarkFor?.length,
    undeclared: card.declared ? null : { label: { key: 'front.element.undeclared' }, hint: { key: 'front.element.undeclaredHint' } },
  });
  return {
    empty: input.shown.length ? null : emptyTabOf(input.tab),
    groups: input.groups.map((group) => ({
      type: group.type,
      icon: elementType(group.type).icon,
      label: elementType(group.type).label,
      count: group.count,
      runs: group.runs.map((run) =>
        'band' in run
          ? {
              band: { slot: run.band.slot, label: { key: 'front.stack.labels', params: { name: run.band.name, count: run.band.cards.length } } as CatalogText },
              cards: run.band.cards.map((card) => cardOf(card as PageCardReading)),
            }
          : { band: null, cards: [cardOf(run.card as PageCardReading)] },
      ),
    })),
  };
}

export function captureLegendScreenOf(tab: string, shown: number, framed: number): CaptureLegendScreen {
  const legend = captureLegendOf(tab, shown, framed);
  return { nothing: legend.nothing ?? null, framed: legend.framed ?? null, absent: legend.absent ?? null };
}

