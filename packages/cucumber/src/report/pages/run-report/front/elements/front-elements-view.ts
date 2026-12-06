import type { CardRun, PageElementCard } from '../../../../../model/judgements/project/front-facet';
import { unusedTextOf, type ElementUseRun } from '../pages/front-pages-view';
import { listed, catalogText, type Listed, type ViewText, type CatalogText } from '../../../../../support/view-text';

export interface CatalogEntry {
  readonly route: string;
  readonly key: string;
  readonly description?: string;
  readonly used?: number;
  readonly onlyAbsent?: true;
  readonly landmarks?: number;
  readonly neverShown?: true;
}

export interface CatalogPageReading {
  readonly regions?: readonly { readonly key: string; readonly selector: string; readonly locator?: string }[];
  readonly targets?: readonly { readonly key: string; readonly locator: string }[];
  readonly elements?: readonly { readonly key: string; readonly scenarios: readonly string[]; readonly shot?: unknown }[];
}

export interface DeclaredItem {
  readonly element: CatalogEntry;
  readonly family: string;
  readonly type: string;
  readonly css?: string;
  readonly shot?: unknown;
  readonly locator: string;
  readonly region: boolean;
  readonly scenarios: readonly string[];
}

export interface ElementView {
  readonly name: string;
  readonly type: string;
  readonly route?: string;
  readonly codes: readonly string[];
  readonly note?: string;
  readonly declared: boolean;
  readonly touch: boolean;
  readonly scenarios: readonly string[];
  readonly shot?: unknown;
  readonly css?: string;
}

export interface UndeclaredReading {
  readonly name: string;
  readonly type: string;
  readonly route?: string;
  readonly locator?: string;
  readonly description?: string;
  readonly declared: boolean;
  readonly family: string;
  readonly scenarios: readonly string[];
  readonly shot?: unknown;
  readonly css?: string;
  readonly members?: readonly { readonly scenarios: readonly string[] }[];
}

export function elementsLedeOf(declared: { readonly total: number; readonly shared: number }): { readonly declared: CatalogText; readonly shared?: CatalogText } {
  return {
    declared: { key: 'front.catalog.declared', params: { count: declared.total } },
    ...(declared.shared ? { shared: { key: 'front.elements.shared' as const, params: { count: declared.shared } } } : {}),
  };
}

export function elementsSearchCountOf(text: string, shown: number, total: number): CatalogText | null {
  return text.trim() ? { key: 'front.search.shownOf', params: { count: shown, total } } : null;
}

export function emptyFamilyOf(family: string, text: string, hasCoverage: boolean, ofAPart: boolean): CatalogText {
  if (text.trim()) return { key: 'front.search.noElement', params: { text: text.trim() } };
  if (family === 'undeclared' && ofAPart) return { key: 'front.catalog.empty.undeclaredOfAPart' };
  return { key: `front.catalog.empty.${family === 'undeclared' && !hasCoverage ? 'undeclaredWithoutRun' : family}` as CatalogText['key'] };
}

export function declaredItemOf(
  element: CatalogEntry,
  page: CatalogPageReading,
  family: string,
  type: string,
  cssOfLocator: (locator: string) => string | undefined,
  scenariosOf: (element: CatalogEntry, region: boolean) => readonly string[],
): DeclaredItem {
  const region = (page.regions || []).find((candidate) => candidate.key === element.key);
  const target = (page.targets || []).find((candidate) => candidate.key === element.key);
  const evidence = (page.elements || []).find((candidate) => candidate.key === element.key);
  return {
    element,
    family,
    type,
    css: region ? region.selector : cssOfLocator(target!.locator),
    shot: evidence && evidence.shot,
    locator: target ? target.locator : (region && (region.locator ?? region.selector)) || '',
    region: Boolean(region),
    scenarios: scenariosOf(element, Boolean(region)),
  };
}

/** Read, acted on or waited for: a declared element the tests use. */
export function employed(element: Pick<CatalogEntry, 'used' | 'landmarks'>): boolean {
  return Boolean(element.used) || Boolean(element.landmarks);
}

export function declaredUseOf(element: CatalogEntry, family: string, run: ElementUseRun): CatalogText {
  if (!run.executed) return { key: 'front.noRun' };
  if (element.used && element.onlyAbsent) return { key: 'front.catalog.usedOnlyAbsent', params: { count: element.used } };
  if (element.used) return { key: 'front.catalog.usedBy', params: { count: element.used } };
  if (element.landmarks) return { key: 'front.element.landmarkFor', params: { count: element.landmarks } };
  return unusedTextOf(family, run, element.neverShown === true);
}

// A stack may hold touched and untouched labels: it says how many, never « touched » for all of them.
export function undeclaredUseOf(card: UndeclaredReading): { readonly text: CatalogText; readonly touched: boolean } {
  if (card.members) {
    const touched = card.members.filter((member) => member.scenarios.length).length;
    return { text: { key: 'front.catalog.labelsTouched', params: { touched, total: card.members.length } }, touched: touched === card.members.length };
  }
  return card.scenarios.length
    ? { text: { key: 'front.catalog.touchedBy', params: { count: card.scenarios.length } }, touched: true }
    : { text: { key: 'front.catalog.neverTouched' }, touched: false };
}

// One window for every element of the report, declared or only seen on screen: what it is, where, who employs it.
export function declaredViewOf(item: DeclaredItem): ElementView {
  const { element } = item;
  return {
    name: element.description || element.key,
    type: item.type,
    route: element.route,
    codes: [element.key, item.locator].filter(Boolean),
    declared: true,
    touch: item.family === 'touch',
    scenarios: item.scenarios,
    shot: item.shot,
    css: item.css,
  };
}

export function undeclaredViewOf(card: UndeclaredReading): ElementView {
  return {
    name: card.name,
    type: card.type,
    route: card.route,
    codes: [card.locator].filter((code): code is string => Boolean(code)),
    note: card.description,
    declared: card.declared,
    touch: card.family === 'touch',
    scenarios: card.scenarios,
    shot: card.shot,
    css: card.css,
  };
}

export function elementSheetOf(
  view: ElementView,
  index: number,
  neighbours: number,
  scenarios: number,
  run: ElementUseRun,
  offersPage: boolean,
): { readonly toPage: boolean; readonly heading: CatalogText; readonly noImage: CatalogText; readonly position: string; readonly first: boolean; readonly last: boolean } {
  const heading: CatalogText = scenarios
    ? { key: 'front.element.usedByHeading' }
    : { key: !run.executed ? 'front.element.noRunHeading' : `front.element.${run.ofAPart ? 'noScenarioPlayed' : 'noScenario'}${view.touch ? 'Acts' : 'Reads'}` as CatalogText['key'] };
  return {
    toPage: offersPage && view.route !== undefined && view.route !== '*',
    heading,
    noImage: { key: run.executed ? 'front.element.noImage' : 'front.element.noRunNoCapture' },
    position: `${index + 1} / ${neighbours}`,
    first: index === 0,
    last: index === neighbours - 1,
  };
}

/** The icon of each type of element the report knows; its label is `front.elementType.<type>`. */
export const ELEMENT_ICONS: Readonly<Record<string, string>> = {
  TOASTER: '🔔',
  DIALOG: '▭',
  LIST: '☰',
  TABLE: '▦',
  ALERT: '⚠',
  TOOLTIP: '💬',
  SECTION: '▤',
  ELEMENT: '▢',
  DROPDOWN: '▾',
  TABS: '⇆',
  MENU: '≡',
  DISCLOSURE: '⌄',
  button: '👆',
  link: '🔗',
  field: '✎',
  checkbox: '☑',
  radio: '◉',
  option: '•',
  untyped: '?',
};

/** A type of element as the report shows it: its icon, `•` when unknown, and its label, the type as written when unknown. */
export function elementTypeOf(type: string): { readonly icon: string; readonly label: ViewText } {
  return type in ELEMENT_ICONS ? { icon: ELEMENT_ICONS[type]!, label: { key: `front.elementType.${type}` } as CatalogText } : { icon: '•', label: type };
}

export type ElementFamily = 'read' | 'touch' | 'undeclared';

/** An undeclared element's card (`undeclaredCards`), or a stack of them (`stackCards`): its place is its own route, or its first label's. */
export type ElementCardReading = PageElementCard & { readonly route?: string; readonly members?: readonly ElementCardReading[] };

export interface FrontElementsInput {
  readonly declared: { readonly total: number; readonly shared: number };
  readonly catalog: readonly { readonly family: string; readonly type: string; readonly elements: readonly CatalogEntry[] }[];
  readonly retained: readonly { readonly family: string; readonly type: string; readonly items: readonly DeclaredItem[] }[];
  readonly undeclaredTotal: number;
  readonly undeclared: readonly ElementCardReading[];
  readonly runs: readonly CardRun[];
  readonly stacked: readonly ElementCardReading[];
  readonly family: ElementFamily;
  readonly text: string;
  readonly executed: boolean;
  readonly ofAPart: boolean;
  readonly hasCoverage: boolean;
  readonly shotsShown: boolean;
}

export interface DeclaredCardScreen {
  readonly index: number;
  readonly name: string;
  readonly place: ViewText;
  readonly key: string;
  readonly use: CatalogText;
  readonly used: boolean;
  readonly layout: boolean;
  readonly noImage: CatalogText | null;
}

export interface UndeclaredCardScreen {
  readonly index: number;
  readonly name: string;
  readonly place: ViewText;
  readonly use: CatalogText;
  readonly touched: boolean;
  readonly layout: boolean;
  readonly stacked: boolean;
  readonly noImage: CatalogText | null;
}

export type ElementsBodyScreen =
  | { readonly kind: 'empty'; readonly text: CatalogText }
  | {
      readonly kind: 'declared';
      readonly sub: CatalogText;
      readonly groups: readonly { readonly type: string; readonly icon: string; readonly label: ViewText; readonly count: number; readonly cards: readonly DeclaredCardScreen[] }[];
    }
  | {
      readonly kind: 'undeclared';
      readonly sub: CatalogText;
      readonly runs: readonly { readonly band: { readonly slot: string; readonly label: CatalogText } | null; readonly cards: readonly UndeclaredCardScreen[] }[];
    };

export interface FrontElementsScreen {
  readonly title: CatalogText;
  readonly lede: Listed;
  readonly searchCount: CatalogText | null;
  readonly families: readonly { readonly name: ElementFamily; readonly label: CatalogText; readonly count: number; readonly on: boolean }[];
  readonly body: ElementsBodyScreen;
}

export interface ElementSheetScreen {
  readonly title: CatalogText;
  readonly position: string;
  readonly first: boolean;
  readonly last: boolean;
  readonly hint: CatalogText;
  readonly meta: {
    readonly type: ViewText;
    readonly undeclared: { readonly label: CatalogText; readonly hint: CatalogText } | null;
    readonly place: ViewText | null;
    readonly note: string | null;
    readonly codes: readonly string[];
    readonly seeInPage: CatalogText | null;
  };
  readonly heading: CatalogText;
  readonly scenarios: readonly { readonly status: { readonly status: string; readonly label: ViewText } | null; readonly name: string }[];
  readonly noImage: CatalogText | null;
}

export function frontElementsScreenOf(input: FrontElementsInput, labels: { readonly placeName: (route: string) => ViewText }): FrontElementsScreen {
  const lede = elementsLedeOf(input.declared);
  const allDeclared = input.catalog.reduce((sum, group) => sum + group.elements.length, 0);
  const countOf = (family: string): number => input.retained.filter((group) => group.family === family).reduce((sum, group) => sum + group.items.length, 0);
  const counts: Readonly<Record<ElementFamily, number>> = { read: countOf('read'), touch: countOf('touch'), undeclared: input.undeclared.length };
  const placeOfCard = (card: ElementCardReading): ViewText => {
    const route = (card.members ? card.members[0]! : card).route ?? '';
    const place = labels.placeName(route);
    if (card.members) return catalogText('front.catalog.placeStacked', { place, count: card.members.length });
    return card.description ? catalogText('front.catalog.placeDescribed', { place, description: card.description }) : place;
  };
  const undeclaredCardOf = (card: ElementCardReading): UndeclaredCardScreen => {
    const use = undeclaredUseOf(card as unknown as UndeclaredReading);
    return {
      index: input.stacked.indexOf(card),
      name: card.name,
      place: placeOfCard(card),
      use: use.text,
      touched: use.touched,
      layout: (card.members ? card.members[0]! : card).route === '*',
      stacked: Boolean(card.members),
      noImage: card.shot && input.shotsShown ? null : { key: 'front.element.noRunImage' },
    };
  };
  let rank = 0;
  const body: ElementsBodyScreen = !counts[input.family]
    ? { kind: 'empty', text: emptyFamilyOf(input.family, input.text, input.hasCoverage, input.ofAPart) }
    : input.family === 'undeclared'
      ? {
          kind: 'undeclared',
          sub: { key: 'front.catalog.undeclaredSub' },
          runs: input.runs.map((run) =>
            'band' in run
              ? {
                  band: { slot: run.band.slot, label: { key: 'front.stack.labels', params: { name: run.band.name, count: run.band.cards.length } } },
                  cards: run.band.cards.map((card) => undeclaredCardOf(card as ElementCardReading)),
                }
              : { band: null, cards: [undeclaredCardOf(run.card as ElementCardReading)] },
          ),
        }
      : {
          kind: 'declared',
          sub: { key: input.family === 'read' ? 'front.catalog.readSub' : 'front.catalog.touchSub' },
          groups: input.retained
            .filter((group) => group.family === input.family)
            .map((group) => ({
              type: group.type,
              icon: elementTypeOf(group.type).icon,
              label: elementTypeOf(group.type).label,
              count: group.items.length,
              cards: group.items.map((item): DeclaredCardScreen => ({
                index: rank++,
                name: item.element.description || item.element.key,
                place: labels.placeName(item.element.route),
                key: item.element.key,
                use: declaredUseOf(item.element, item.family, input),
                used: !input.executed || input.ofAPart || employed(item.element),
                layout: item.element.route === '*',
                noImage: item.shot && input.shotsShown ? null : { key: input.executed ? 'front.element.noRunImage' : 'front.noRun' },
              })),
            })),
        };
  return {
    title: { key: 'tab.elements' },
    lede: listed([lede.declared, ...(lede.shared ? [lede.shared] : [])], 'dots'),
    searchCount: elementsSearchCountOf(input.text, counts.read + counts.touch + input.undeclared.length, allDeclared + input.undeclaredTotal),
    families: (['read', 'touch', 'undeclared'] as const).map((name) => ({ name, label: { key: `front.catalog.family.${name}` } as CatalogText, count: counts[name], on: name === input.family })),
    body,
  };
}

export function elementSheetScreenOf<S>(
  sheet: {
    readonly view: ElementView;
    readonly index: number;
    readonly neighbours: number;
    readonly scenarios: readonly S[];
    readonly run: ElementUseRun;
    readonly scope: CatalogText;
    readonly offersPage: boolean;
    readonly shotShown: boolean;
  },
  labels: {
    readonly placeName: (route: string) => ViewText;
    readonly scenarioName: (scenario: S) => string;
    readonly statusOf: (scenario: S) => string | undefined;
    readonly statusSaid: (status: string) => ViewText;
  },
): ElementSheetScreen {
  const { view } = sheet;
  const told = elementSheetOf(view, sheet.index, sheet.neighbours, sheet.scenarios.length, sheet.run, sheet.offersPage);
  return {
    title: catalogText('front.element.sheetTitle', { icon: elementTypeOf(view.type).icon, name: view.name }),
    position: told.position,
    first: told.first,
    last: told.last,
    hint: { key: 'front.element.navHint', params: { scope: sheet.scope } },
    meta: {
      type: elementTypeOf(view.type).label,
      undeclared: view.declared ? null : { label: { key: 'front.element.undeclared' }, hint: { key: 'front.element.undeclaredHint' } },
      place: view.route === undefined ? null : labels.placeName(view.route),
      note: view.note ?? null,
      codes: view.codes,
      seeInPage: told.toPage ? { key: 'front.element.seeInPage' } : null,
    },
    heading: told.heading,
    scenarios: sheet.scenarios.map((scenario) => {
      const status = labels.statusOf(scenario);
      return { status: status ? { status, label: labels.statusSaid(status) } : null, name: labels.scenarioName(scenario) };
    }),
    noImage: sheet.shotShown ? null : told.noImage,
  };
}
