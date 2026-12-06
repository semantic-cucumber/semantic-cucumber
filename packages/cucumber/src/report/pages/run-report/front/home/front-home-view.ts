import { guidanceText } from '../../shared/guidance/guidance-sheet-view';
import type { AccessRow, FrontSynthesis, PageSection } from '../../../../../model/judgements/project/front-facet';
import type { SynthesisCheck, SynthesisCheckKey } from '../../../../../model/judgements/project/front/front-checks';
import { ELEMENT_ICONS } from '../elements/front-elements-view';
import type { Tier } from '../../back/home/header/home-header-view';
import { unmeasuredReserveOf } from '../unmeasured-reserve';
import { listed, catalogText, type Listed, type ViewText, type CatalogText } from '../../../../../support/view-text';

const CARDS_IN_VIEW = 8;
import type { WayCardShown, WaysScreen } from '../../shared/way/way-view';
import { frontGaugesScreenOf, frontHealthOf, type FrontGaugeScreen } from './front-health';
import { percentOf } from '../../../../../model/judgements/project/coverage/percent';
import { LAYOUT_ROUTE, weakPagesOf } from '../../../../../model/judgements/project/coverage/action-coverage';
import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { actionBreakdownOf, type CountedActions } from '../pages/action-counts';
import { seenOnlyDisabledLeadOf, type CrossingLead, type LeadAction } from '../pages/page-crossing';

export interface FrontHomeHead {
  readonly title?: string;
  readonly inventory: readonly CatalogText[];
}

export interface FrontTodoCard {
  readonly key: SynthesisCheckKey;
  readonly missing: number;
  readonly title: CatalogText;
  readonly unit: CatalogText;
  readonly sentence: CatalogText;
  readonly defect: boolean;
}

/** The action coverage as the home reads it. */
export interface HomeActionCoverage {
  readonly pages: readonly (CountedActions & { readonly route: string; readonly touched: number; readonly total: number; readonly actions: readonly HomeAction[] })[];
  readonly toStrengthen: readonly string[];
  readonly unmeasuredScenarios?: number;
  readonly untracedGestures?: number;
  readonly seenOnlyDisabled?: readonly (LeadAction & { readonly route: string })[];
  readonly inShadow?: readonly { readonly route: string; readonly count: number }[];
}

export interface HomeAction {
  readonly touched: boolean;
}

export interface FrontActionCard {
  readonly route: string;
  readonly name: string;
  readonly untouched: number;
  readonly touched: number;
  readonly total: number;
  readonly percent: number;
  readonly hidden: boolean;
  readonly narrow: boolean;
  readonly toPage: boolean;
  /** What its count adds: the declared actions and the others, whose count is an estimate. */
  readonly breakdown: Listed | null;
  /** Its actions seen only disabled: on the card of the layout, which has no sheet to list them on. */
  readonly seenOnlyDisabled: CrossingLead | null;
  readonly actions: readonly { readonly label: ViewText; readonly touched: boolean }[];
}

export interface FrontActions {
  readonly count: number;
  readonly notes: readonly CatalogText[];
  readonly cards: readonly FrontActionCard[];
  readonly seeAll?: CatalogText;
}

export interface InventoryScenario {
  readonly actors: readonly string[];
  readonly gherkin?: readonly { readonly role?: string; readonly semantic?: boolean }[];
}

export interface FrontInventory {
  readonly pages: number;
  readonly elements: number;
  readonly shared: number;
  readonly types: readonly { readonly type: string; readonly count: number }[];
  readonly scenarios: number;
  readonly actors: readonly { readonly actor: string; readonly count: number }[];
  readonly ways: number;
  readonly drafts: readonly { readonly index: number; readonly rawAssertions: number }[];
}

export interface RightsGroup {
  readonly actor: string;
  readonly anonymous: boolean;
  readonly split: boolean;
  readonly columns: readonly { readonly roles: string; readonly invalid?: string }[];
}

export interface RightsCell {
  readonly reached: number;
  readonly refusals: readonly string[];
  readonly kind: 'refused' | 'yes' | 'gap' | 'no' | 'contradiction';
  readonly gap?: 'reserved' | 'anonymous';
}

export interface RightsMatrixView {
  readonly groups: readonly RightsGroup[];
  readonly sections: readonly {
    readonly kind: string;
    readonly rows: readonly { readonly route: string; readonly name: string; readonly badge?: string; readonly cells: readonly RightsCell[] }[];
  }[];
  readonly footer: readonly string[];
}

export function frontHomeHeadOf(project: string | undefined, synthesis: Pick<FrontSynthesis, 'executed' | 'pages' | 'elements'>): FrontHomeHead {
  const inventory: CatalogText[] = !synthesis.executed
    ? []
    : [
        { key: 'front.health.pages', params: { count: synthesis.pages } },
        { key: 'front.health.elements', params: { count: synthesis.elements.total } },
        ...(synthesis.elements.shared ? [{ key: 'front.elements.shared' as const, params: { count: synthesis.elements.shared } }] : []),
      ];
  return { ...(project ? { title: project } : {}), inventory };
}

export function frontTodoCardsOf(checks: { readonly todo: readonly SynthesisCheck[]; readonly held: readonly SynthesisCheckKey[] }): {
  readonly todo: readonly FrontTodoCard[];
  readonly held: readonly CatalogText[];
} {
  const textOf = (key: SynthesisCheckKey, part: string): CatalogText => ({
    key: `front.check.${key.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())}.${part}` as CatalogText['key'],
  });
  const todo = checks.todo.map(
    (check): FrontTodoCard => ({
      key: check.key,
      title: textOf(check.key, 'title'),
      missing: check.missing,
      unit: guidanceText(check.key, 'unit', { count: check.missing }),
      sentence: guidanceText(check.key, 'sentence', { count: check.missing, codes: (check.codes || []).join(', ') }),
      defect: check.key === 'failing-ways' || check.key === 'access-contradictions' || check.key === 'anonymous-admitted',
    }),
  );
  return { todo, held: checks.held.map((key) => textOf(key, 'held')) };
}

export function frontActionsOf(coverage: HomeActionCoverage | null | undefined, nameOf: (route: string) => string, labelOf: (action: HomeAction) => ViewText): FrontActions | null {
  if (!coverage) return null;
  const weak = coverage.toStrengthen;
  const unmeasured = unmeasuredReserveOf(coverage);
  const inShadow = coverage.inShadow ?? [];
  const disabledOnTheLayout = (coverage.seenOnlyDisabled ?? []).filter((action) => action.route === LAYOUT_ROUTE);
  const notes: CatalogText[] = [
    ...(unmeasured === null ? [] : [unmeasured]),
    ...(coverage.untracedGestures ? [{ key: 'front.actions.untraced' as const, params: { count: coverage.untracedGestures } }] : []),
    ...(inShadow.length > 0 ? [{ key: 'front.actions.inShadowOnPages' as const, params: { count: inShadow.length, most: Math.max(...inShadow.map((page) => page.count)) } }] : []),
  ];
  const cards = weak.map((route, index): FrontActionCard => {
    const page = coverage.pages.find((candidate) => candidate.route === route)!;
    return {
      route,
      name: nameOf(route),
      untouched: page.total - page.touched,
      touched: page.touched,
      total: page.total,
      percent: page.total ? percentOf(page.touched, page.total) : 0,
      hidden: index >= CARDS_IN_VIEW,
      narrow: page.actions.length <= 6,
      toPage: route !== LAYOUT_ROUTE,
      breakdown: actionBreakdownOf(page),
      seenOnlyDisabled: route === LAYOUT_ROUTE ? seenOnlyDisabledLeadOf(disabledOnTheLayout, labelOf as unknown as (action: LeadAction) => ViewText) : null,
      actions: page.actions.map((action) => ({ label: labelOf(action), touched: action.touched })),
    };
  });
  const pages = weakPagesOf(weak).length;
  return { count: pages, notes, cards, ...(weak.length > CARDS_IN_VIEW ? { seeAll: { key: 'front.actions.seeAll' } } : {}) };
}

// A step that acts or asserts outside the library's operations: the analysis cannot read what it checks.
export function frontInventoryOf(
  synthesis: Pick<FrontSynthesis, 'pages' | 'elements'>,
  catalog: readonly { readonly type: string; readonly elements: readonly unknown[] }[],
  scenarios: readonly InventoryScenario[],
  ways: number,
): FrontInventory {
  const tally = new Map<string, number>();
  scenarios.flatMap((scenario) => scenario.actors).forEach((actor) => tally.set(actor, (tally.get(actor) || 0) + 1));
  const rawAssertionsOf = (scenario: InventoryScenario): number =>
    (scenario.gherkin || []).filter((step) => (step.role === 'action' || step.role === 'outcome') && !step.semantic).length;
  return {
    pages: synthesis.pages,
    elements: synthesis.elements.total,
    shared: synthesis.elements.shared,
    types: catalog.map((group) => ({ type: group.type, count: group.elements.length })),
    scenarios: scenarios.length,
    actors: [...tally].map(([actor, count]) => ({ actor, count })),
    ways,
    drafts: scenarios.flatMap((scenario, index) => (rawAssertionsOf(scenario) > 0 ? [{ index, rawAssertions: rawAssertionsOf(scenario) }] : [])),
  };
}

// One column group per actor, one sub-column per role it was given: the back's rights matrix reads the same way.
export function rightsMatrixOf(
  synthesis: Pick<FrontSynthesis, 'matrix' | 'untestedOnReserved'>,
  sections: readonly PageSection[],
  nameOf: (route: string) => string,
): RightsMatrixView {
  const { contexts, rows, tested } = synthesis.matrix;
  const grouped: { actor: string; contexts: (typeof contexts)[number][] }[] = [];
  contexts.forEach((context) => {
    const last = grouped[grouped.length - 1];
    if (last && last.actor === context.actor) last.contexts.push(context);
    else grouped.push({ actor: context.actor, contexts: [context] });
  });
  const groups = grouped.map((group): RightsGroup => {
    const first = group.contexts[0]!;
    return {
      actor: group.actor,
      anonymous: first.anonymous === true,
      split: group.contexts.length > 1 || first.roles.length > 0 || Boolean(first.invalid),
      columns: group.contexts.map((context) => ({ roles: context.roles.join(', '), ...(context.invalid ? { invalid: context.invalid } : {}) })),
    };
  });
  const REFUSAL_MARK: Readonly<Record<string, string>> = { UNAUTHENTICATED: '🔑 401', FORBIDDEN: '🔒 403' };
  const ROLE_BADGE: Readonly<Record<string, string>> = { UNAUTHENTICATED: '🔑 401', FORBIDDEN: '🔒 403', NOT_FOUND: '❓ 404' };
  const anonymousAt = contexts.findIndex((context) => context.anonymous);
  const rowByRoute = new Map(rows.map((row) => [row.route, row]));
  // The signed-out case a page's access expects: getting in on a public page, a refusal on a reserved one, which an
  // arrival does not prove. The 403 a reserved page expects names no role: no other cell owes it.
  const cellOf = (cell: AccessRow['cells'][number], row: AccessRow, index: number): RightsCell => {
    const refusals = cell.refused.map((refusal) => REFUSAL_MARK[refusal] || refusal);
    if (row.contradiction?.contexts.includes(index)) return { reached: cell.reached, refusals, kind: 'contradiction' };
    if (index === anonymousAt && row.signedOut?.proven === false) return { reached: cell.reached, refusals, kind: 'gap', gap: row.access === 'public' ? 'anonymous' : 'reserved' };
    if (cell.refused.length) return { reached: cell.reached, refusals, kind: 'refused' };
    if (cell.reached) return { reached: cell.reached, refusals, kind: 'yes' };
    return { reached: cell.reached, refusals, kind: 'no' };
  };
  return {
    groups,
    sections: sections
      .filter((section) => section.kind !== 'outcome' && section.routes.length)
      .map((section) => ({
        kind: section.kind,
        rows: section.routes.map((route) => {
          const row = rowByRoute.get(route)!;
          return {
            route,
            name: nameOf(route),
            ...(ROLE_BADGE[row.role] ? { badge: ROLE_BADGE[row.role] } : {}),
            cells: row.cells.map((cell, index) => cellOf(cell, row, index)),
          };
        }),
      })),
    footer: tested.map((count) => `${count}/${rows.length}`),
  };
}

export interface FrontHomeInput {
  readonly project: string | undefined;
  readonly synthesis: FrontSynthesis;
  readonly played: { readonly passed: number; readonly total: number };
  readonly coverage: HomeActionCoverage | null | undefined;
  /** Null, as the coverage of the actions, after a run of a part chosen by hand: both are measured on the whole suite. */
  readonly rights: { readonly done: number; readonly total: number } | null;
  readonly useCaseCases: { readonly covered: number; readonly total: number };
  readonly checks: { readonly todo: readonly SynthesisCheck[]; readonly held: readonly SynthesisCheckKey[] };
  readonly catalog: readonly { readonly type: string; readonly elements: readonly unknown[] }[];
  readonly scenarios: readonly InventoryScenario[];
  readonly ways: number;
  readonly waysScreen: WaysScreen | null;
  readonly sections: readonly PageSection[];
}

/** The names the screen reads from the report's pages and scenarios, and the tier of a measure. */
export interface FrontHomeLabels {
  readonly pageName: (route: string) => string;
  readonly scenarioName: (scenario: InventoryScenario) => string;
  readonly actionLabel: (action: HomeAction) => ViewText;
  readonly tierOf: (percent: number) => Tier;
}


export interface FrontFactScreen {
  readonly count: number;
  readonly label: CatalogText;
  readonly detail: Listed | null;
}

export interface FrontInventoryScreen {
  readonly banner: CatalogText;
  readonly title: CatalogText;
  readonly sub: CatalogText;
  readonly facts: readonly FrontFactScreen[];
  readonly migrate: {
    readonly title: CatalogText;
    readonly count: number | null;
    readonly sub: CatalogText;
    readonly drafts: readonly { readonly scenario: number; readonly name: string; readonly count: CatalogText }[];
  };
}

export interface FrontTodoScreen {
  readonly title: CatalogText;
  readonly count: CatalogText;
  readonly cards: readonly {
    readonly key: SynthesisCheckKey;
    readonly defect: boolean;
    readonly title: CatalogText;
    readonly missing: number;
    readonly unit: CatalogText;
    readonly sentence: CatalogText;
  }[];
}

export interface FrontWaysSectionScreen {
  readonly title: CatalogText;
  readonly steps: CatalogText;
  readonly intro: readonly CatalogText[];
  readonly more: { readonly summary: CatalogText; readonly body: CatalogText };
  readonly cards: readonly WayCardShown[];
}

export interface FrontActionCardScreen {
  readonly route: string;
  readonly name: ViewText;
  readonly untouched: CatalogText;
  readonly bar: { readonly percent: number; readonly label: CatalogText; readonly breakdown: Listed | null };
  readonly hidden: boolean;
  readonly narrow: boolean;
  readonly actions: readonly { readonly label: ViewText; readonly touched: boolean }[];
  readonly seenOnlyDisabled: CrossingLead | null;
  readonly fold: CatalogText | null;
  readonly seeOnPage: CatalogText | null;
}

export interface FrontActionsScreen {
  readonly title: CatalogText;
  readonly count: number | null;
  readonly sub: CatalogText;
  readonly more: { readonly summary: CatalogText; readonly body: CatalogText };
  readonly notes: readonly CatalogText[];
  readonly none: CatalogText | null;
  readonly cards: readonly FrontActionCardScreen[];
  readonly seeAll: { readonly more: CatalogText; readonly less: CatalogText } | null;
}

export interface FrontRightsCellScreen {
  readonly kind: RightsCell['kind'];
  readonly marks: readonly { readonly text: string; readonly title: CatalogText }[];
  readonly gap: { readonly label: CatalogText; readonly why: CatalogText } | null;
  readonly never: CatalogText | null;
}

export interface FrontRightsScreen {
  readonly title: CatalogText;
  readonly sub: CatalogText;
  readonly reserve: CatalogText | null;
  readonly more: { readonly summary: CatalogText; readonly body: CatalogText };
  readonly groups: readonly {
    readonly label: ViewText;
    readonly split: boolean;
    readonly hint: CatalogText | null;
    readonly columns: readonly { readonly roles: string | null; readonly invalid: { readonly text: string; readonly hint: CatalogText } | null; readonly noRole: CatalogText | null }[];
  }[];
  readonly sections: readonly {
    readonly kind: string;
    readonly title: CatalogText;
    readonly rows: readonly { readonly route: string; readonly name: string; readonly badge: string | null; readonly cells: readonly FrontRightsCellScreen[] }[];
  }[];
  readonly footer: { readonly label: CatalogText; readonly hint: CatalogText; readonly counts: readonly string[] };
}

export interface FrontHomeScreen {
  readonly head: { readonly title: string | null; readonly inventory: Listed | null };
  readonly gauges: readonly FrontGaugeScreen[] | null;
  readonly inventory: FrontInventoryScreen | null;
  readonly todo: FrontTodoScreen | null;
  readonly held: readonly CatalogText[];
  readonly ways: FrontWaysSectionScreen | null;
  readonly actions: FrontActionsScreen | null;
  readonly rights: FrontRightsScreen | null;
}

const ELEMENT_TYPES: readonly string[] = Object.keys(ELEMENT_ICONS);

export function frontHomeScreenOf(input: FrontHomeInput, labels: FrontHomeLabels): FrontHomeScreen {
  const executed = input.synthesis.executed;
  const head = frontHomeHeadOf(input.project, input.synthesis);
  const checks = frontTodoCardsOf(input.checks);
  const actions = frontActionsOf(input.coverage, (route) => route, labels.actionLabel);
  const inventory = frontInventoryOf(input.synthesis, input.catalog, input.scenarios, input.ways);
  const matrix = rightsMatrixOf(input.synthesis, input.sections, labels.pageName);
  const dotsOrNull = (parts: readonly ViewText[]): Listed | null => (parts.length ? listed(parts, 'dots') : null);
  const typeSaid = (type: string): ViewText => (ELEMENT_TYPES.includes(type) ? ({ key: `front.elementType.${type}` } as CatalogText) : type);
  return {
    head: { title: head.title ?? null, inventory: dotsOrNull(head.inventory) },
    gauges: executed ? frontGaugesScreenOf(frontHealthOf(input.played, input.coverage, input.useCaseCases, input.rights), labels.tierOf) : null,
    inventory: executed
      ? null
      : {
          banner: { key: 'front.noRun.banner' },
          title: { key: 'front.inventory.title' },
          sub: { key: 'front.inventory.sub' },
          facts: [
            { count: inventory.pages, label: { key: 'front.inventory.pages', params: { count: inventory.pages } }, detail: null },
            {
              count: inventory.elements,
              label: { key: 'front.inventory.elements', params: { count: inventory.elements } },
              detail: dotsOrNull([
                ...(inventory.shared ? [{ key: 'front.elements.shared', params: { count: inventory.shared } } as CatalogText] : []),
                ...inventory.types.map((group) => catalogText('front.inventory.typeCount', { type: typeSaid(group.type), count: String(group.count) })),
              ]),
            },
            {
              count: inventory.scenarios,
              label: { key: 'front.inventory.scenarios', params: { count: inventory.scenarios } },
              detail: dotsOrNull(inventory.actors.map((tally) => `${capitalizeFirst(tally.actor)} ${tally.count}`)),
            },
            ...(inventory.ways ? [{ count: inventory.ways, label: { key: 'front.inventory.ways', params: { count: inventory.ways } } as CatalogText, detail: null }] : []),
          ],
          migrate: {
            title: { key: 'front.migrate.title' },
            count: inventory.drafts.length ? inventory.drafts.length : null,
            sub: { key: inventory.drafts.length ? 'front.migrate.sub' : 'front.migrate.none' },
            drafts: inventory.drafts.map((draft) => ({
              scenario: draft.index,
              name: labels.scenarioName(input.scenarios[draft.index]!),
              count: { key: 'front.migrate.rawAssertions', params: { count: draft.rawAssertions } },
            })),
          },
        },
    todo: checks.todo.length
      ? {
          title: { key: 'cta.title' },
          count: { key: 'cta.count', params: { count: checks.todo.length } },
          cards: checks.todo.map((card) => ({
            key: card.key,
            defect: card.defect,
            title: card.title,
            missing: card.missing,
            unit: card.unit,
            sentence: card.sentence,
          })),
        }
      : null,
    held: checks.held,
    ways: input.waysScreen
      ? {
          title: { key: 'front.ways.title' },
          steps: { key: 'front.ways.steps', params: { count: input.ways } },
          intro: input.waysScreen.intro,
          more: { summary: { key: 'front.more.howPlayed' }, body: { key: 'ways.how' } },
          cards: input.waysScreen.cards,
        }
      : null,
    actions: actions
      ? {
          title: { key: 'front.actions.title' },
          count: actions.count ? actions.count : null,
          sub: { key: 'front.actions.sub' },
          more: { summary: { key: 'front.more.howMeasured' }, body: { key: 'front.actions.how' } },
          notes: actions.notes,
          none: actions.cards.length > 0 ? null : { key: 'front.actions.none' },
          cards: actions.cards.map((card) => ({
            route: card.route,
            name: card.route === LAYOUT_ROUTE ? ({ key: 'front.allPages' } as CatalogText) : labels.pageName(card.route),
            untouched: { key: 'front.actions.neverTouched', params: { count: card.untouched } },
            bar: { percent: card.percent, label: catalogText('front.actions.touchedOf', { touched: String(card.touched), total: String(card.total) }), breakdown: card.breakdown },
            hidden: card.hidden,
            narrow: card.narrow,
            actions: card.actions,
            seenOnlyDisabled: card.seenOnlyDisabled,
            fold: card.toPage ? null : { key: 'front.actions.clickToFold' },
            seeOnPage: card.toPage ? { key: 'front.actions.seeOnPage' } : null,
          })),
          seeAll: actions.seeAll ? { more: actions.seeAll, less: { key: 'common.seeLess' } } : null,
        }
      : null,
    rights: executed && input.rights !== null
      ? {
          title: { key: 'front.rights.title' },
          sub: { key: 'front.rights.sub' },
          reserve: unmeasuredReserveOf(input.coverage),
          more: { summary: { key: 'front.more.howToRead' }, body: { key: 'front.rights.how' } },
          groups: matrix.groups.map((group) => ({
            label: group.anonymous ? ({ key: 'front.rights.anonymous' } as CatalogText) : capitalizeFirst(group.actor),
            split: group.split,
            hint: group.anonymous ? { key: 'front.rights.anonymousHint' } : null,
            columns: group.split
              ? group.columns.map((column) => ({
                  roles: column.roles ? column.roles : null,
                  invalid: column.invalid ? { text: column.invalid, hint: { key: 'front.rights.invalidHint' } as CatalogText } : null,
                  noRole: column.roles || column.invalid ? null : { key: 'front.rights.noRole' },
                }))
              : [],
          })),
          sections: matrix.sections.map((section) => ({
            kind: section.kind,
            title: { key: `front.section.${section.kind}.title` } as CatalogText,
            rows: section.rows.map((row) => ({
              route: row.route,
              name: row.name,
              badge: row.badge ?? null,
              cells: row.cells.map(rightsCellScreenOf),
            })),
          })),
          footer: { label: { key: 'front.rights.pagesTested' }, hint: { key: 'front.rights.pagesTestedHint' }, counts: matrix.footer },
        }
      : null,
  };
}

// A reserved page a signed-out user reached proves no refusal: the cell says the arrival and what is left to test.
export function rightsCellScreenOf(cell: RightsCell): FrontRightsCellScreen {
  const marks = [
    ...(cell.reached ? [{ text: `✓ ${cell.reached}`, title: { key: 'front.rights.reached', params: { count: cell.reached } } as CatalogText }] : []),
    ...cell.refusals.map((refusal) => ({ text: refusal, title: { key: cell.kind === 'contradiction' ? 'front.rights.contradiction' : 'front.rights.refusalObserved' } as CatalogText })),
  ];
  const gap = cell.kind === 'gap' && (!marks.length || cell.reached) ? { label: { key: 'front.rights.toTest' } as CatalogText, why: { key: gapWhyOf(cell) } as CatalogText } : null;
  return { kind: cell.kind, marks, gap, never: !marks.length && !gap ? ({ key: 'front.rights.neverAsked' } as CatalogText) : null };
}

function gapWhyOf(cell: RightsCell): CatalogText['key'] {
  if (cell.gap !== 'reserved') return 'front.rights.gapAnonymous';
  return cell.reached ? 'front.rights.gapReservedReached' : 'front.rights.gapReserved';
}
