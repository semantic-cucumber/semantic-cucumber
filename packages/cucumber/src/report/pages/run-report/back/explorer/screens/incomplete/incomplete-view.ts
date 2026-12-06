import { writtenKeywordsOf } from '../../../../../../../model/written-keywords';
import type { MessageKey } from '../../../../../../../i18n/catalogs';
import { listed, catalogText, type Listed, type ViewText, type CatalogText } from '../../../../../../../support/view-text';
import { type IncompletenessFamily, type IncompletenessKind } from '../../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { capitalizeFirst } from '../../../../../../../support/text/capitalize-first';
import { type IncompleteList, incompleteListOf, type IncompleteScope, type IncompleteScreenInput, type IncompleteScreenState, type IncompleteSourceScenario, type ScreenProblem, type SilentEffect } from './incomplete-list';
import { type IncompleteOrder, stepsWithProblems } from './incomplete-reading';
import { domainText } from '../../../../../../ui/text/domain-label';

export interface IncompletePageState extends IncompleteScreenState {
  readonly expanded: readonly string[];
  readonly folded: readonly string[];
}

export interface IncompleteLabels {
  readonly readableLabel: (identifier: string) => string;
}

export interface IncompleteKindButton {
  readonly kind: IncompletenessKind;
  readonly label: CatalogText;
  readonly count: number;
  readonly needsRun: CatalogText | null;
  readonly pressed: boolean;
}

export interface IncompleteFilterButton {
  readonly family: IncompletenessFamily | '';
  readonly label: ViewText;
  readonly count: number;
  readonly pressed: boolean;
  readonly menu: readonly IncompleteKindButton[] | null;
}

export interface IncompleteChip {
  readonly kind: IncompletenessKind;
  readonly label: CatalogText;
  readonly detail?: string;
  readonly dimmed: boolean;
}

export interface IncompleteProblemShown {
  readonly kind: IncompletenessKind;
  readonly label: CatalogText;
  readonly dimmed: boolean;
  readonly line: string;
  readonly peekable: boolean;
  readonly text: ViewText;
  readonly ways?: string;
  readonly payloads: readonly SilentEffect[];
}

export interface IncompleteGherkinStep {
  readonly line: string;
  readonly keyword: string;
  readonly text: string;
  readonly background: boolean;
  readonly faulty: boolean;
  readonly chips: readonly IncompleteChip[];
}

export interface IncompleteRowShown {
  readonly key: string;
  readonly name: string;
  readonly where: string;
  readonly open: boolean;
  readonly toggle: CatalogText;
  readonly box: CatalogText;
  readonly problems: readonly IncompleteProblemShown[] | null;
  readonly gherkin: { readonly steps: readonly IncompleteGherkinStep[]; readonly onTitle: readonly IncompleteChip[] } | null;
}

export interface IncompleteGroupShown {
  readonly domain: string;
  readonly title: ViewText;
  readonly stats: Listed;
  readonly folded: boolean;
  readonly expandAll: CatalogText;
  readonly rows: readonly IncompleteRowShown[];
}

/** What the incomplete view shows for the state of the page, every text decided; the date of the scope is the page's. */
export interface IncompleteScreen {
  readonly title: CatalogText;
  readonly scope: IncompleteScope;
  readonly filters: readonly IncompleteFilterButton[];
  readonly orders: readonly { readonly value: IncompleteOrder; readonly label: CatalogText }[];
  readonly explanation: CatalogText;
  readonly example: { readonly label: CatalogText; readonly kind: IncompletenessKind | null };
  readonly familyKinds: readonly { readonly kind: IncompletenessKind; readonly label: CatalogText; readonly count: number; readonly example: CatalogText }[];
  readonly groups: readonly IncompleteGroupShown[];
}

export interface IncompleteExample {
  readonly title: CatalogText;
  readonly explain: CatalogText;
  readonly bad: { readonly tag: CatalogText; readonly code: CatalogText };
  readonly ok: { readonly tag: CatalogText; readonly code: CatalogText };
  readonly filter: boolean;
}

const INCOMPLETE_ORDERS: readonly IncompleteOrder[] = ['problemsDesc', 'problemsAsc', 'densityDesc', 'densityAsc'];

function kindLabelOf(kind: IncompletenessKind): CatalogText {
  return { key: `incomplete.kind.${kind}` as MessageKey };
}

function incompleteFiltersOf(list: IncompleteList, state: IncompleteScreenState): IncompleteFilterButton[] {
  return [
    { family: '', label: { key: 'incomplete.all' }, count: list.all, pressed: state.family === '', menu: null },
    ...list.families.map((filter) => ({
      family: filter.family,
      label: filter.chosenKind === undefined ? filter.name : catalogText('incomplete.filter.chosen', { family: filter.name, kind: filter.chosenKind }),
      count: filter.count,
      pressed: filter.family === state.family,
      menu: filter.hasMenu
        ? filter.kinds.map((shown) => ({
            kind: shown.kind,
            label: kindLabelOf(shown.kind),
            count: shown.count,
            needsRun: shown.needsRun ? ({ key: 'incomplete.needsRun' } as CatalogText) : null,
            pressed: shown.kind === state.kind,
          }))
        : null,
    })),
  ];
}

function incompleteChipOf(problem: ScreenProblem): IncompleteChip {
  return { kind: problem.kind, label: kindLabelOf(problem.kind), ...(problem.detail ? { detail: problem.detail } : {}), dimmed: problem.dimmed };
}

function incompleteGherkinOf(scenario: IncompleteSourceScenario | undefined, problems: readonly ScreenProblem[]): NonNullable<IncompleteRowShown['gherkin']> {
  if (scenario === undefined) return { steps: [], onTitle: [] };
  const words = writtenKeywordsOf(scenario.gherkin ?? [], scenario.line);
  const placed = stepsWithProblems(scenario.gherkin ?? [], problems, scenario.line);
  return {
    steps: placed.steps.map((step, index) => ({
      line: step.line === undefined ? '' : `:${step.line}`,
      keyword: words[index] ?? '',
      text: step.text,
      background: step.background,
      faulty: step.problems.length > 0,
      chips: step.problems.map(incompleteChipOf),
    })),
    onTitle: placed.onTitle.map(incompleteChipOf),
  };
}

// readableLabel is given, not imported: the page, which declares this function too, knows no import.
export function incompleteScreenOf(input: IncompleteScreenInput, state: IncompletePageState, labels: IncompleteLabels, locale: string): IncompleteScreen {
  const list = incompleteListOf(input, state);
  const byKey = new Map(input.scenarios.map((scenario) => [scenario.key, scenario]));
  const problemShownOf = (problem: ScreenProblem): IncompleteProblemShown => ({
    kind: problem.kind,
    label: kindLabelOf(problem.kind),
    dimmed: problem.dimmed,
    line: `:${problem.line}`,
    peekable: problem.peekable,
    text: problem.text,
    ...(problem.ways === undefined ? {} : { ways: problem.ways }),
    payloads: problem.payloads,
  });
  return {
    title: list.title,
    scope: list.scope,
    filters: incompleteFiltersOf(list, state),
    orders: INCOMPLETE_ORDERS.map((value) => ({ value, label: { key: `incomplete.order.${value}` as MessageKey } })),
    explanation: list.explanation,
    example: { label: { key: 'incomplete.example.show' }, kind: list.exampleKind ?? null },
    familyKinds: list.familyKinds.map((shown) => ({ kind: shown.kind, label: kindLabelOf(shown.kind), count: shown.count, example: { key: 'incomplete.example.show' } })),
    groups: list.groups.map((group) => ({
      domain: group.domain,
      title: domainText(group.domain, labels.readableLabel),
      stats: listed(
        [
          { key: 'incomplete.group.scenarios', params: { count: group.scenarios } } as CatalogText,
          { key: 'incomplete.group.problems', params: { count: group.problems } },
          { key: 'incomplete.group.density', params: { percent: group.densityPercent.toLocaleString(locale, { maximumFractionDigits: 1 }) } },
        ],
        'dots',
      ),
      folded: state.folded.includes(group.domain),
      expandAll: { key: group.rows.every((row) => state.expanded.includes(row.key)) ? 'incomplete.collapseAll' : 'incomplete.expandAll' },
      rows: group.rows.map((row) => {
        const open = state.expanded.includes(row.key);
        return {
          key: row.key,
          name: capitalizeFirst(row.name),
          where: `${row.feature}:${row.line}`,
          open,
          toggle: { key: open ? 'incomplete.collapse' : 'incomplete.expand' },
          box: { key: 'incomplete.openBox' },
          problems: open ? null : row.collapsedProblems.map(problemShownOf),
          gherkin: open ? incompleteGherkinOf(byKey.get(row.key), row.problems) : null,
        };
      }),
    })),
  };
}

function incompleteExampleShownOf(title: CatalogText, explain: CatalogText, bad: CatalogText, ok: CatalogText, filter: boolean): IncompleteExample {
  return { title, explain, bad: { tag: { key: 'incomplete.example.bad' }, code: bad }, ok: { tag: { key: 'incomplete.example.ok' }, code: ok }, filter };
}

export function incompleteExampleOf(kind: IncompletenessKind, filter: boolean): IncompleteExample {
  const key = (name: string) => ({ key: name as MessageKey });
  return incompleteExampleShownOf(kindLabelOf(kind), key(`incomplete.explain.${kind}`), key(`incomplete.example.${kind}.bad`), key(`incomplete.example.${kind}.ok`), filter);
}

export function domainRuleExampleOf(): IncompleteExample {
  return incompleteExampleShownOf({ key: 'home.domainRule.title' }, { key: 'home.domainRule.explain' }, { key: 'home.domainRule.bad' }, { key: 'home.domainRule.ok' }, false);
}

export function incompleteBoxTitleOf(scenario: Pick<IncompleteSourceScenario, 'label' | 'scenario' | 'feature' | 'line'>): { readonly name: string; readonly where: string } {
  const name = scenario.label || scenario.scenario || '';
  return { name: capitalizeFirst(name), where: `${scenario.feature}:${scenario.line}` };
}
