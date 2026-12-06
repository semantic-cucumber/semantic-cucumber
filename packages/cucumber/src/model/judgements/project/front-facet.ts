import type { MessageKey, Translate } from '../../../i18n';
import { elementUseOf, NO_RUN, type ElementRun, type ElementUse, type GherkinOf } from './element-use';
import type { ViewText, CatalogText } from '../../../support/view-text';
import {
  accessRowOf,
  ANONYMOUS_CONTEXT,
  contextKey,
  contextsOf,
  outcomesIn,
  reachedIn,
  type AccessCell,
  type AccessContext,
  type AccessRow,
  type ContextualScenario,
  type PageCase,
} from './access-contexts';
import type { PageAccess } from '../../../vocabulary/outcome-kind';
import { ACCESS_REFUSAL_ROLES } from '../../../vocabulary/page-access';
import { sameLocator } from '../../facts/project/locator-identity';
import { testIdSelector } from '../../../vocabulary/plain-css';
import { LOCATOR_WRITTEN } from '../../../vocabulary/page-spelling';
import { nameOfVariants } from './coverage/numbered-names';
import { READ_KINDS } from './coverage/declarations/page-declarations';

export type { AccessCell, AccessContext, AccessRow, DeclarationContradiction, PageCase, PageCaseProof } from './access-contexts';

/**
 * The front facet of the report: its pillars are the page and the scenario, not the action.
 */

export interface FacetPage {
  readonly kind: string;
  readonly route?: string;
  readonly description?: string;
}

interface FacetScenario {
  readonly actors: readonly string[];
  readonly domain: string;
}

/** A corpus that declares at least one page gets the front facet. */
export function isFrontCorpus(pages: readonly FacetPage[]): boolean {
  return pages.some((page) => page.kind === 'page');
}

/** How a route reads in a journey: its page's description, or the route itself when undeclared. */
export function pageLabel(route: string, pages: readonly FacetPage[]): string {
  return pages.find((page) => page.route === route)?.description ?? route;
}

const PLAIN_LOCATOR = new RegExp(String.raw`^${LOCATOR_WRITTEN.replaceAll('.', String.raw`\.`)}(testId|css)\(\s*(['"\x60])((?:\\.|(?!\2).)*)\2\s*\)$`, 'u');

/**
 * The CSS that finds a target on a capture, for the locators that say it plainly (`UI.by.testId`,
 * `UI.by.css`). A role or text locator is resolved by the browser's accessibility tree, which a
 * capture does not have: guessing it would frame the wrong element, so it is not framed at all.
 */
export function cssOfLocator(locator: string): string | undefined {
  const argument = PLAIN_LOCATOR.exec(locator.trim());
  if (argument === null) return undefined;
  const value = (argument[3] ?? '').replace(/\\(.)/gu, '$1');
  return argument[1] === 'testId' ? testIdSelector(value) : value;
}

interface SynthesisPage extends FacetPage {
  readonly role?: string;
  readonly access?: PageAccess;
  readonly regions?: readonly { readonly key: string }[];
  /** What the run showed of each element: the scenarios that read it or acted on it. */
  readonly elements?: readonly { readonly key: string; readonly scenarios: readonly string[] }[];
  readonly targets?: readonly { readonly key: string }[];
  readonly scenarios?: readonly string[];
}

interface SynthesisScenario extends FacetScenario, GherkinOf, ContextualScenario {
  readonly key: string;
}


/** The access outcomes a front can have, the page role that shows each. */
const ACCESS_OUTCOMES = ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'] as const;

const CODE_OF_ACCESS_OUTCOME: Readonly<Record<string, string>> = { UNAUTHENTICATED: '401', FORBIDDEN: '403', NOT_FOUND: '404' };

/** The HTTP code a page's access outcome stands for, as a back would answer it; any other outcome as written. */
export function codeOfAccessOutcome(outcome: string): string {
  return CODE_OF_ACCESS_OUTCOME[outcome] ?? outcome;
}

export interface FrontSynthesis {
  /** Whether a run gave any scenario a status: without one, nothing below that a run measures is known. */
  readonly executed: boolean;
  readonly passed: number;
  readonly total: number;
  readonly pages: number;
  readonly elements: DeclaredElements;
  /** Declared pages no scenario went through. */
  readonly unvisitedPages: readonly string[];
  /** Each access outcome the front owes a page to: tested when a scenario lands on a page of that role, missing when no page declares it. */
  readonly access: readonly { readonly role: string; readonly route?: string; readonly tested: boolean }[];
  /** Access contexts × pages: what was reached, what was refused — the front's rights matrix. */
  readonly matrix: {
    readonly contexts: readonly AccessContext[];
    readonly rows: readonly AccessRow[];
    /** Per context, the pages it reached or was refused — the column's footer. */
    readonly tested: readonly number[];
    /** Cells where the context neither reached nor was refused the page. */
    readonly holes: number;
  };
  /** On a reserved page, the signed-in cases nothing proves: getting in, or a refusal (403) whatever the role. */
  readonly untestedOnReserved: readonly { readonly route: string; readonly missing: PageCase }[];
  /**
   * Pages whose signed-out case nothing proves: getting in on a public page, a refusal on a reserved one. Only once a
   * run measured the acts: without one, anonymity is unknown, not absent.
   */
  readonly untestedAnonymous: readonly string[];
  /** Whether the run measured who presented credentials — the anonymous column exists only then. */
  readonly anonymityMeasured: boolean;
  /** The pages declared public that the application refused someone on. */
  readonly contradictions: readonly { readonly route: string; readonly refusals: readonly string[] }[];
}

const REFUSALS = ACCESS_REFUSAL_ROLES;

export interface DeclaredElements {
  readonly total: number;
  /** Those of the layout, counted once though every page shows them. */
  readonly shared: number;
}

/** The one count of declared elements the home, its inventory and the elements view all give. */
export function declaredElements(
  pages: readonly { readonly kind: string; readonly regions?: readonly unknown[]; readonly targets?: readonly unknown[] }[],
): DeclaredElements {
  const countOf = (page: (typeof pages)[number]): number => (page.regions ?? []).length + (page.targets ?? []).length;
  return {
    total: pages.reduce((sum, page) => sum + countOf(page), 0),
    shared: pages.filter((page) => page.kind === 'layout').reduce((sum, page) => sum + countOf(page), 0),
  };
}

/**
 * What the front home can say without inventing: the run's health, then what the corpus left
 * untested — pages never visited, access outcomes never reached. Only
 * facts read from the model; the coherence lenses wait for the intention verbs. The pages and the rights read the
 * scenarios of one act, the health of the run every scenario of the suite.
 */
export function frontSynthesis(
  pages: readonly SynthesisPage[],
  scenarios: readonly SynthesisScenario[],
  statusOf: (scenario: SynthesisScenario) => string | undefined,
  suite: readonly SynthesisScenario[],
): FrontSynthesis {
  const shown = pages.filter((page) => page.kind === 'page' && page.route !== undefined);
  const measured = scenarios.some((scenario) => (scenario.acts ?? []).length > 0);
  // A scenario the run skipped asked for no page, whatever its actors and its pages say.
  const asking = scenarios.filter((scenario) => statusOf(scenario) !== 'skipped');
  const byKey = new Map(asking.map((scenario) => [scenario.key, scenario]));
  const through = (page: SynthesisPage) => (page.scenarios ?? []).flatMap((key) => byKey.get(key) ?? []);
  // Once acts are measured, a run with no anonymous act leaves this column to fill: dropped, the gauge would say done.
  const anonymousToTest: AccessContext[] = measured ? [ANONYMOUS_CONTEXT] : [];
  const contexts = [...new Map([...anonymousToTest, ...asking.flatMap(contextsOf)].map((context) => [contextKey(context), context])).values()]
    .sort((a, b) => contextKey(a).localeCompare(contextKey(b)));
  const cellOf = (page: SynthesisPage, context: AccessContext): AccessCell => ({
    reached: through(page).filter((scenario) => reachedIn(scenario, page.route as string, context)).length,
    refused: [...new Set(asking.flatMap((scenario) => outcomesIn(scenario, page.route as string, context, REFUSALS)))],
  });
  // An access outcome page (401/403/404) is where a refusal lands, not a page anyone asks for: it
  // builds the refused cells, it is no row of its own.
  const isHole = (cell: AccessCell): boolean => cell.reached === 0 && cell.refused.length === 0;
  const rows = shown
    .filter((page) => !ACCESS_OUTCOMES.some((role) => role === page.role))
    .map((page) => accessRowOf(page, contexts.map((context) => cellOf(page, context)), contexts));
  return {
    executed: suite.some((scenario) => statusOf(scenario) !== undefined),
    passed: suite.filter((scenario) => statusOf(scenario) === 'passed').length,
    total: suite.length,
    pages: shown.length,
    elements: declaredElements(pages),
    unvisitedPages: shown.filter((page) => through(page).length === 0).map((page) => page.route as string),
    access: owedAccessOutcomes(shown).map((role) => {
      const page = shown.find((candidate) => candidate.role === role);
      return page === undefined
        ? { role, tested: false }
        : { role, route: page.route as string, tested: through(page).length > 0 };
    }),
    matrix: {
      contexts,
      rows,
      tested: contexts.map((_, i) => rows.filter((row) => row.cells[i] !== undefined && !isHole(row.cells[i])).length),
      holes: rows.reduce((sum, row) => sum + row.cells.filter(isHole).length, 0),
    },
    untestedOnReserved: rows
      .filter((row) => row.access === 'authenticated' || row.access === 'restricted')
      .flatMap((row) => row.cases.filter((kase) => !kase.proven && kase.kind !== 'unauthenticated').map((kase) => ({ route: row.route, missing: kase.kind }))),
    anonymityMeasured: measured,
    contradictions: rows.flatMap((row) => (row.contradiction === undefined ? [] : [{ route: row.route, refusals: row.contradiction.refusals }])),
    untestedAnonymous: measured ? rows.filter((row) => row.signedOut?.proven === false).map((row) => row.route) : [],
  };
}

/**
 * How a page is reached, as it declares it — never deduced from a run: an anonymous act reaching a page says nothing
 * of who may see its content. A page that declares nothing comes from a model written before pages declared it.
 */
export type PageSectionKind = 'public' | 'protected' | 'unestablished' | 'outcome';

export interface PageSection {
  readonly kind: PageSectionKind;
  readonly routes: readonly string[];
}

// What the run established first, the refusal pages completing it, what is left to establish last.
const SECTION_ORDER: readonly PageSectionKind[] = ['public', 'protected', 'outcome', 'unestablished'];

/**
 * A front can only give the refusals its pages ask for: asked a page for a 401 or a 403 none of its pages can answer,
 * a project had nothing to declare. A refusal it declares a page for stays owed, so that the page stays to reach.
 */
function owedAccessOutcomes(shown: readonly SynthesisPage[]): string[] {
  const hasPageAskingToSignIn = shown.some((page) => page.access === 'authenticated' || page.access === 'restricted');
  const hasRestrictedPage = shown.some((page) => page.access === 'restricted');
  const canBeGiven: Readonly<Record<(typeof ACCESS_OUTCOMES)[number], boolean>> = { UNAUTHENTICATED: hasPageAskingToSignIn, FORBIDDEN: hasRestrictedPage, NOT_FOUND: true };
  return ACCESS_OUTCOMES.filter((role) => canBeGiven[role] || shown.some((page) => page.role === role));
}

/**
 * The declared pages grouped by access regime, then by how many scenarios go through them — the
 * most exercised first, ties by label so that the order does not move from one run to the next.
 * Every regime comes, a page or none: an empty one says something too — no refusal ever tested.
 */
export function pageSections(
  pages: readonly (SynthesisPage & { readonly scenarios?: readonly string[] })[],
  synthesis: Pick<FrontSynthesis, 'matrix'>,
): PageSection[] {
  const regimeOf = (route: string): PageSectionKind => {
    const row = synthesis.matrix.rows.find((candidate) => candidate.route === route);
    if (row === undefined) return 'outcome';
    if (row.access === 'public') return 'public';
    return row.access === 'authenticated' || row.access === 'restricted' ? 'protected' : 'unestablished';
  };
  const shown = pages.filter((page) => page.kind === 'page' && page.route !== undefined);
  const byWeight = (a: SynthesisPage, b: SynthesisPage): number =>
    (b.scenarios ?? []).length - (a.scenarios ?? []).length ||
    pageLabel(a.route as string, pages).localeCompare(pageLabel(b.route as string, pages));
  return SECTION_ORDER.map((kind) => ({
    kind,
    routes: shown
      .filter((page) => regimeOf(page.route as string) === kind)
      .sort(byWeight)
      .map((page) => page.route as string),
  }));
}

/**
 * The refusals the run saw on a page, whoever was refused: what a protected page proves it checks — a signed-out user
 * turned away (401), or one refused though signed in (403), for a role or for data not theirs, which a 403 alone
 * does not tell apart.
 */
export function refusalsOn(route: string, synthesis: Pick<FrontSynthesis, 'matrix'>): string[] {
  const row = synthesis.matrix.rows.find((candidate) => candidate.route === route);
  return REFUSALS.filter((refusal) => row?.cells.some((cell) => cell.refused.includes(refusal)) === true);
}

/** The cases the pages' declared accesses expect, and how many the run proved: the same count the checks read. */
export function rightsTested(synthesis: Pick<FrontSynthesis, 'matrix'>): { readonly done: number; readonly total: number } {
  const cases = synthesis.matrix.rows.flatMap((row) => row.cases);
  return { done: cases.filter((kase) => kase.proven).length, total: cases.length };
}

/** What the reader reads, then what they act on — the two families of the elements view. */
const TOUCH_TYPES = ['DROPDOWN', 'TABS', 'MENU', 'DISCLOSURE', 'button', 'link', 'field', 'checkbox', 'radio', 'option'];

/** The type an element seen on screen belongs to, by its role — the groups a declaration would give it. */
const ROLE_TYPES: Readonly<Record<string, string>> = {
  button: 'button',
  link: 'link',
  textbox: 'field',
  searchbox: 'field',
  spinbutton: 'field',
  slider: 'field',
  combobox: 'DROPDOWN',
  listbox: 'DROPDOWN',
  tab: 'TABS',
  menuitem: 'MENU',
  checkbox: 'checkbox',
  switch: 'checkbox',
  radio: 'radio',
  option: 'option',
};

/** The type a declared element is listed under: a button, a link, a textbox, a checkbox or a radio group is acted on, like the ones the screen shows. */
const ACTED_ON_TYPES: Readonly<Record<string, string>> = { BUTTON: 'button', LINK: 'link', TEXTBOX: 'field', CHECKBOX: 'checkbox', RADIOGROUP: 'radio' };

function regionType(kind: string): string {
  return ACTED_ON_TYPES[kind] ?? kind;
}

/** Where a type stands among the groups: what is read, then what is acted on, then anything else, untyped last. */
function typeRank(type: string): number {
  const known = [...READ_KINDS, ...TOUCH_TYPES].indexOf(type);
  return known === -1 ? (type === 'untyped' ? 1000 : 500) : known;
}

interface CatalogPage {
  readonly kind: string;
  readonly route?: string;
  readonly regions?: readonly { readonly key: string; readonly kind: string; readonly description?: string; readonly selector?: string; readonly locator?: string }[];
  readonly targets?: readonly {
    readonly key: string;
    readonly locator: string;
    readonly type?: string;
    readonly serialized?: { readonly kind: string };
  }[];
  readonly elements?: readonly { readonly key: string; readonly scenarios: readonly string[]; readonly shot?: object }[];
}

export interface CatalogElement {
  /** The page route, `*` for the layout. */
  readonly route: string;
  readonly key: string;
  readonly description?: string;
  /** The scenarios that read it or acted on it, as the run showed it. */
  readonly used: number;
  /** Read only by checks that it is not there: its locator was never seen to find anything. */
  readonly onlyAbsent?: true;
  /** The scenarios that waited for it without acting on it. */
  readonly landmarks?: number;
  /** A declared action no screen of its page showed. */
  readonly neverShown?: true;
}

export interface CatalogGroup {
  readonly family: 'read' | 'touch';
  /** A kind (`LIST`), or what a target is (`button`, `field`, a role, `untyped`). */
  readonly type: string;
  readonly elements: readonly CatalogElement[];
}

/**
 * Every declared element, grouped by what it is, across pages: the kinds read first, then
 * what is acted on. Within a type, the most used first; unused ones sink to the bottom, where the
 * eye looks for what is missing. A target says what it is only when declared so (`UI.components.button`,
 * `UI.by.role`); a field is found by its label; anything else is `untyped`.
 */
export function elementCatalog(pages: readonly CatalogPage[], run: ElementRun = NO_RUN): CatalogGroup[] {
  const entries = pages.flatMap((page) => {
    const route = page.route ?? '*';
    const usedOf = (key: string, region: boolean) => {
      const use = elementUseOf(page, key, region, run);
      return { used: use.scenarios.length, ...(use.onlyAbsent ? { onlyAbsent: true as const } : {}), ...(use.landmarkFor ? { landmarks: use.landmarkFor.length } : {}), ...(use.neverShown ? { neverShown: true as const } : {}) };
    };
    const regions = (page.regions ?? []).map((region) => ({
      type: regionType(region.kind),
      element: { route, key: region.key, ...(region.description === undefined ? {} : { description: region.description }), ...usedOf(region.key, true) },
    }));
    const targets = (page.targets ?? []).map((target) => ({
      type: target.type ?? (target.serialized?.kind === 'label' ? 'field' : 'untyped'),
      element: { route, key: target.key, ...usedOf(target.key, false) },
    }));
    return [...regions, ...targets];
  });
  const types = [...new Set(entries.map((entry) => entry.type))];
  return types
    .sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b))
    .map((type) => ({
      family: READ_KINDS.includes(type) ? ('read' as const) : ('touch' as const),
      type,
      elements: entries
        .filter((entry) => entry.type === type)
        .map((entry) => entry.element)
        .sort((a, b) => b.used - a.used || (b.landmarks ?? 0) - (a.landmarks ?? 0) || a.key.localeCompare(b.key)),
    }));
}

interface CardPage {
  readonly kind: string;
  readonly route?: string;
  readonly regions?: readonly { readonly key: string; readonly kind: string; readonly description?: string; readonly selector?: string; readonly locator?: string }[];
  readonly targets?: readonly { readonly key: string; readonly locator: string; readonly type?: string; readonly serialized?: { readonly kind: string } }[];
  readonly elements?: readonly { readonly key: string; readonly scenarios: readonly string[]; readonly shot?: object }[];
}

interface CardAction {
  readonly role: string;
  readonly name: string;
  readonly container?: string;
  readonly copies: number;
  readonly structure?: string;
  readonly scenarios: readonly string[];
  readonly declared: boolean;
  readonly declaredAs?: { readonly route: string; readonly key: string };
  readonly shot?: object;
  readonly onCapture?: readonly number[];
}

/** One element of a page as its detail shows it: a declaration, what the screen showed, or both. */
export interface PageElementCard {
  /** Unique on the page: the declared key, or the action's rank among the page's actions. */
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly type: string;
  readonly family: 'read' | 'touch';
  /** Named by a page declaration — or by a dialog's own confirm or dismiss. */
  readonly declared: boolean;
  /** The scenarios that read it or acted on it. */
  readonly scenarios: readonly string[];
  /** Read only by checks that it is not there: its locator was never seen to find anything. */
  readonly onlyAbsent?: true;
  /** The scenarios that waited for it without acting on it. */
  readonly landmarkFor?: readonly string[];
  /** A declared action no screen of its page showed. */
  readonly neverShown?: true;
  readonly locator?: string;
  /** How the capture finds it when no node says it: a region's selector, a target's CSS. */
  readonly css?: string;
  readonly shot?: object;
  /** Its nodes on the page's capture. */
  readonly nodeIds?: readonly number[];
  /** Seen on screen without a declaration: its role, context and place — what stacks the labels seen there. */
  readonly slot?: string;
  /** A stack: the cards of one place whose label changed from a screen to the next. */
  readonly members?: readonly PageElementCard[];
}

// A target is acted on or waited for: whether it is absent is a region's question.
function landmarksOf(use: ElementUse): Pick<PageElementCard, 'scenarios' | 'landmarkFor'> {
  return { scenarios: use.scenarios, ...(use.landmarkFor !== undefined ? { landmarkFor: use.landmarkFor } : {}) };
}

/**
 * The elements of a page, each once: a declared region or target, merged with the action
 * the screen showed for it; then the actions no declaration names. Typed by their factory, else by
 * the role the screen gave them — the reader looks for « the untested buttons », not for how the
 * corpus happened to declare them.
 */
export function pageElementCards<S extends GherkinOf & { readonly key: string }>(
  page: CardPage,
  actions: readonly CardAction[],
  scenarios: readonly S[],
  translate: Translate<MessageKey>,
  run: ElementRun = NO_RUN,
): PageElementCard[] {
  const useOf = (key: string, region: boolean) => elementUseOf(page, key, region, { ...run, actions: run.actions ?? actions, scenarios });
  const route = page.route ?? '*';
  const evidenceOf = (key: string) => (page.elements ?? []).find((element) => element.key === key);
  const actionsOf = (key: string) => actions.filter((action) => action.declaredAs !== undefined && action.declaredAs.route === route && action.declaredAs.key === key);
  const merged = (key: string) => {
    const own = actionsOf(key);
    const nodeIds = own.flatMap((action) => action.onCapture ?? []);
    return {
      scenarios: own.flatMap((action) => action.scenarios),
      shot: own.find((action) => action.shot !== undefined)?.shot,
      role: own[0]?.role,
      ...(nodeIds.length > 0 ? { nodeIds } : {}),
    };
  };
  const familyOf = (type: string): 'read' | 'touch' => (READ_KINDS.includes(type) ? 'read' : 'touch');
  const regions = (page.regions ?? []).map((region): PageElementCard => {
    const evidence = evidenceOf(region.key);
    const screen = merged(region.key);
    const shot = evidence?.shot ?? screen.shot;
    return {
      id: `region:${region.key}`,
      name: region.key,
      ...(region.description !== undefined ? { description: region.description } : {}),
      type: regionType(region.kind),
      family: familyOf(regionType(region.kind)),
      declared: true,
      ...useOf(region.key, true),
      ...(region.selector !== undefined ? { locator: region.locator ?? region.selector, css: region.selector } : region.locator !== undefined ? { locator: region.locator } : {}),
      ...(shot !== undefined ? { shot } : {}),
      ...(screen.nodeIds !== undefined ? { nodeIds: screen.nodeIds } : {}),
    };
  });
  const targets = (page.targets ?? []).map((target): PageElementCard => {
    const evidence = evidenceOf(target.key);
    const screen = merged(target.key);
    const declaredType = target.type === undefined ? undefined : (ROLE_TYPES[target.type] ?? target.type);
    const type = declaredType ?? (target.serialized?.kind === 'label' ? 'field' : screen.role !== undefined ? (ROLE_TYPES[screen.role] ?? screen.role) : 'untyped');
    const css = cssOfLocator(target.locator);
    const shot = evidence?.shot ?? screen.shot;
    return {
      id: `target:${target.key}`,
      name: target.key,
      type,
      family: familyOf(type),
      declared: true,
      ...landmarksOf(useOf(target.key, false)),
      locator: target.locator,
      ...(css !== undefined ? { css } : {}),
      ...(shot !== undefined ? { shot } : {}),
      ...(screen.nodeIds !== undefined ? { nodeIds: screen.nodeIds } : {}),
    };
  });
  const declaredKeys = new Set([...(page.regions ?? []), ...(page.targets ?? [])].map((element) => element.key));
  const seen = actions
    .map((action, rank) => ({ action, rank }))
    .filter(({ action }) => action.declaredAs === undefined || action.declaredAs.route !== route || !declaredKeys.has(action.declaredAs.key))
    .map(({ action, rank }): PageElementCard => {
      const type = ROLE_TYPES[action.role] ?? action.role;
      const description = [action.container, action.copies > 1 ? translate('front.element.copies', { count: action.copies }) : undefined].filter((part) => part !== undefined).join(' · ');
      return {
        id: `action:${rank}`,
        name: action.name === '' ? unnamedCardName(action.role, translate) : action.name,
        ...(description !== '' ? { description } : {}),
        type,
        family: familyOf(type),
        declared: action.declared,
        scenarios: action.scenarios,
        ...(action.shot !== undefined ? { shot: action.shot } : {}),
        ...(action.onCapture !== undefined ? { nodeIds: action.onCapture } : {}),
        ...(action.structure !== undefined ? { slot: `${action.role}|${action.container ?? ''}|${action.structure}` } : {}),
      };
    });
  return [...regions, ...targets, ...seen];
}

/**
 * The actions seen on screen that no declaration names, across pages, as cards: what the corpus
 * has not modelled yet. Their place carries the page, so that a stack never mixes two pages.
 */
export function undeclaredCards(
  pages: readonly { readonly route: string; readonly actions: readonly (CardAction & { readonly touched?: boolean })[] }[],
  translate: Translate<MessageKey>,
): (PageElementCard & { readonly route: string })[] {
  return pages.flatMap((page) =>
    page.actions
      .map((action, rank) => ({ action, rank }))
      .filter(({ action }) => !action.declared)
      .map(({ action, rank }) => {
        const type = ROLE_TYPES[action.role] ?? action.role;
        const description = [action.container, action.copies > 1 ? translate('front.element.copies', { count: action.copies }) : undefined].filter((part) => part !== undefined).join(' · ');
        return {
          id: `action:${page.route}:${rank}`,
          route: page.route,
          name: action.name === '' ? unnamedCardName(action.role, translate) : action.name,
          ...(description !== '' ? { description } : {}),
          type,
          family: READ_KINDS.includes(type) ? ('read' as const) : ('touch' as const),
          declared: false,
          scenarios: action.scenarios,
          ...(action.shot !== undefined ? { shot: action.shot } : {}),
          ...(action.structure !== undefined ? { slot: `${page.route}|${action.role}|${action.container ?? ''}|${action.structure}` } : {}),
        };
      }),
  );
}

/**
 * The cards of one place stacked into one: a button whose label holds data (« Box 9999-0001-0003 »)
 * is seen under a new name in each scenario. For display only: the coverage counts as one action only the names that
 * differ by a number and were never seen together (numbered-names), so that two commands sharing a place by mistake
 * never hide an untested one. `expanded` names the stacks shown as their cards.
 */
export function stackCards(cards: readonly PageElementCard[], expanded: ReadonlySet<string>, translate: Translate<MessageKey>): PageElementCard[] {
  const bySlot = new Map<string, PageElementCard[]>();
  for (const card of cards) if (card.slot !== undefined) bySlot.set(card.slot, [...(bySlot.get(card.slot) ?? []), card]);
  const stacked: PageElementCard[] = [];
  const done = new Set<string>();
  for (const card of cards) {
    const members = card.slot === undefined ? undefined : bySlot.get(card.slot);
    if (members === undefined || members.length < 2) {
      stacked.push(card);
      continue;
    }
    if (done.has(card.slot as string)) continue;
    done.add(card.slot as string);
    // Unfolded, the labels stay together where the stack stood: scattered by name, they would no longer read as one place.
    if (expanded.has(`stack:${card.slot}`)) stacked.push(...members);
    else stacked.push(stackOf(card.slot as string, members, translate));
  }
  return stacked;
}

/** A card on its own, or the labels of one unfolded stack, framed together under the stack's name. */
export type CardRun =
  | { readonly card: PageElementCard }
  | { readonly band: { readonly slot: string; readonly name: string; readonly description: string; readonly cards: readonly PageElementCard[] } };

/**
 * Cuts a stacked list (`stackCards`) into what the grid shows: single cards, and one band per
 * unfolded stack — its labels framed as one place, as they read folded.
 */
export function cardRuns(cards: readonly PageElementCard[], expanded: ReadonlySet<string>, translate: Translate<MessageKey>): CardRun[] {
  const runs: CardRun[] = [];
  for (const card of cards) {
    const unfolded = card.slot !== undefined && expanded.has(`stack:${card.slot}`);
    const last = runs[runs.length - 1];
    if (unfolded && last !== undefined && 'band' in last && last.band.slot === card.slot) {
      (last.band.cards as PageElementCard[]).push(card);
      continue;
    }
    runs.push(unfolded ? { band: { slot: card.slot as string, name: '', description: '', cards: [card] } } : { card });
  }
  // A single label left unfolded is no stack: nothing to frame.
  return runs.map((run) => {
    if (!('band' in run)) return run;
    if (run.band.cards.length < 2) return { card: run.band.cards[0] as PageElementCard };
    const { name, description } = stackOf(run.band.slot, run.band.cards, translate);
    return { band: { ...run.band, name, description: description as string } };
  });
}

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export type Point = readonly [number, number];

/**
 * The outline of a union of rectangles, as closed loops of corners, clockwise — one per separate
 * piece. Cards laid in a grid give a staircase when a group wraps: the frame follows the cards, never
 * the bounding box.
 */
export function envelopeOf(rects: readonly Rect[]): Point[][] {
  const xs = [...new Set(rects.flatMap((r) => [r.left, r.left + r.width]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap((r) => [r.top, r.top + r.height]))].sort((a, b) => a - b);
  const covered = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const x = ((xs[i] as number) + (xs[i + 1] as number)) / 2;
    const y = ((ys[j] as number) + (ys[j + 1] as number)) / 2;
    return rects.some((r) => x > r.left && x < r.left + r.width && y > r.top && y < r.top + r.height);
  };
  // Each uncovered side of a covered cell is a boundary edge, oriented so that the inside lies on its right.
  const edges = new Map<string, Point[]>();
  const key = (point: Point): string => `${point[0]},${point[1]}`;
  const add = (from: Point, to: Point): void => {
    edges.set(key(from), [...(edges.get(key(from)) ?? []), to]);
  };
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      if (!covered(i, j)) continue;
      const [x0, x1, y0, y1] = [xs[i] as number, xs[i + 1] as number, ys[j] as number, ys[j + 1] as number];
      if (!covered(i, j - 1)) add([x0, y0], [x1, y0]);
      if (!covered(i + 1, j)) add([x1, y0], [x1, y1]);
      if (!covered(i, j + 1)) add([x1, y1], [x0, y1]);
      if (!covered(i - 1, j)) add([x0, y1], [x0, y0]);
    }
  }
  const loops: Point[][] = [];
  for (const [startKey, targets] of edges) {
    while (targets.length > 0) {
      const start = startKey.split(',').map(Number) as unknown as Point;
      const path: Point[] = [start];
      let next = targets.shift() as Point;
      while (key(next) !== startKey) {
        path.push(next);
        next = (edges.get(key(next)) as Point[]).shift() as Point;
      }
      loops.push(corners(path));
    }
  }
  return loops;
}

/** Keeps only the turns of an outline, starting from its top-left corner so that a loop reads the same every time. */
function corners(path: readonly Point[]): Point[] {
  const turns = path.filter((point, i) => {
    const before = path[(i - 1 + path.length) % path.length] as Point;
    const after = path[(i + 1) % path.length] as Point;
    const straight = (before[0] === point[0] && point[0] === after[0]) || (before[1] === point[1] && point[1] === after[1]);
    return !straight;
  });
  const topLeft = turns.reduce((best, point, i) => {
    const current = turns[best] as Point;
    return point[1] < current[1] || (point[1] === current[1] && point[0] < current[0]) ? i : best;
  }, 0);
  return [...turns.slice(topLeft), ...turns.slice(0, topLeft)];
}

/** An SVG path through a loop of corners, each rounded by at most `radius` (less on a short side). */
export function roundedPath(loop: readonly Point[], radius: number): string {
  const toward = (from: Point, to: Point, distance: number): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const ratio = length === 0 ? 0 : distance / length;
    return [from[0] + (to[0] - from[0]) * ratio, from[1] + (to[1] - from[1]) * ratio];
  };
  const turns = loop.map((corner, i) => {
    const before = loop[(i - 1 + loop.length) % loop.length] as Point;
    const after = loop[(i + 1) % loop.length] as Point;
    const r = Math.min(radius, Math.hypot(corner[0] - before[0], corner[1] - before[1]) / 2, Math.hypot(after[0] - corner[0], after[1] - corner[1]) / 2);
    return { corner, enter: toward(corner, before, r), leave: toward(corner, after, r) };
  });
  const at = (point: Point): string => `${+point[0].toFixed(2)} ${+point[1].toFixed(2)}`;
  const first = turns[0];
  if (first === undefined) return '';
  return `M ${at(first.leave)} ${turns.slice(1).concat(first).map((turn) => `L ${at(turn.enter)} Q ${at(turn.corner)} ${at(turn.leave)}`).join(' ')} Z`;
}

function stackOf(slot: string, members: readonly PageElementCard[], translate: Translate<MessageKey>): PageElementCard {
  const first = members[0] as PageElementCard;
  const nodeIds = members.flatMap((member) => member.nodeIds ?? []);
  const shot = members.find((member) => member.shot !== undefined)?.shot;
  return {
    id: `stack:${slot}`,
    name: nameOfVariants(members.map((member) => member.name)),
    description: translate('front.stack.seenHere', { count: members.length }),
    type: first.type,
    family: first.family,
    declared: members.every((member) => member.declared),
    scenarios: [...new Set(members.flatMap((member) => member.scenarios))],
    ...(shot !== undefined ? { shot } : {}),
    ...(nodeIds.length > 0 ? { nodeIds } : {}),
    slot,
    members,
  };
}

/** Cards grouped by type, what is read first, the groups and their cards in a stable order. */
export function cardsByType<C extends Pick<PageElementCard, 'type' | 'name'>>(cards: readonly C[]): { readonly type: string; readonly cards: readonly C[] }[] {
  const types = [...new Set(cards.map((card) => card.type))].sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b));
  return types.map((type) => ({ type, cards: cards.filter((card) => card.type === type).sort((a, b) => a.name.localeCompare(b.name)) }));
}

interface GesturePage {
  readonly regions?: readonly {
    readonly key: string;
    readonly kind: string;
    readonly description?: string;
    readonly serialized?: object;
    readonly confirm?: object;
    readonly dismiss?: object;
  }[];
}

interface GestureLocator {
  readonly kind: string;
  readonly role?: string;
  readonly name?: string;
  readonly within?: object;
}

/**
 * A click the journey can tell by its intent: confirming a declared dialog, choosing a tab of a declared tab
 * bar, toggling a disclosure. Read from the page declarations and the recorded locator, never guessed.
 */
export function elementGesture(
  locator: GestureLocator | undefined,
  pages: readonly GesturePage[],
  translate: Translate<MessageKey>,
): { readonly verb: string; readonly target: string } | undefined {
  if (locator === undefined) return undefined;
  const canonical = (value: object): string => JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  const regions = pages.flatMap((page) => page.regions ?? []);
  // A click on a disclosure's trigger toggles it: the recorded gesture does not say which way.
  const trigger = regions.find((candidate) => candidate.kind === 'DISCLOSURE' && candidate.serialized !== undefined && canonical(candidate.serialized) === canonical(locator));
  if (trigger !== undefined) return { verb: translate('front.gesture.toggle'), target: translate('front.gesture.named', { name: trigger.description ?? trigger.key }) };
  if (locator.within === undefined) return undefined;
  const within = canonical(locator.within);
  const region = regions.find((candidate) => candidate.serialized !== undefined && canonical(candidate.serialized) === within);
  if (region === undefined) return undefined;
  const named = region.description ?? region.key;
  if (region.kind === 'DIALOG') {
    const { within: _within, ...inside } = locator;
    if (region.confirm !== undefined && sameLocator(region.confirm, inside)) return { verb: translate('front.gesture.confirm'), target: translate('front.gesture.dialog', { name: named }) };
    if (region.dismiss !== undefined && sameLocator(region.dismiss, inside)) return { verb: translate('front.gesture.dismiss'), target: translate('front.gesture.dialog', { name: named }) };
  }
  if (region.kind === 'TABS' && locator.name !== undefined) return { verb: translate('front.gesture.chooseTab'), target: translate('front.gesture.named', { name: locator.name }) };
  return undefined;
}

export interface LabelledAction {
  readonly role: string;
  readonly name: string;
  readonly container?: string;
  /** Absent for an action the coverage does not count: read as one. */
  readonly copies?: number;
}

/**
 * How an action reads in the report: its name, the role when the name alone would not say what
 * it is, the copies of a repeated one, and where it acts — « button « Save » · dialog « Edit task » ».
 */
export function actionLabel(action: LabelledAction): ViewText {
  const role = roleWord(action.role);
  const named: CatalogText = { key: action.name === '' ? 'front.action.unnamed' : 'front.action.named', params: { role, name: action.name } };
  const copies = action.copies ?? 1;
  const counted: ViewText = copies > 1 ? { key: 'front.action.copies', params: { name: named, count: String(copies) } } : named;
  return action.container === undefined ? counted : { key: 'front.action.inContainer', params: { name: counted, container: action.container } };
}

const NAMED_ROLES = ['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'tab', 'menuitem', 'switch', 'option'];

function roleWord(role: string): string | CatalogText {
  return NAMED_ROLES.includes(role) ? ({ key: `front.role.${role}` } as CatalogText) : role;
}

function unnamedCardName(role: string, translate: Translate<MessageKey>): string {
  const word = roleWord(role);
  return translate('front.element.unnamed', { role: typeof word === 'string' ? word : translate(word.key as MessageKey) });
}
