import { writtenKeywordsOf, type WrittenStep } from '../../../../../../../model/written-keywords';
import { inTheseWays } from '../../../../../../../configuration/project/variant-names';
import { NO_DOMAIN } from '../../../../../../../analysis/sources/feature-domains';
import { runKeyOf } from '../../../../../../../vocabulary/scenario-identity';
import type { MessageKey } from '../../../../../../../i18n/catalogs';
import { type CatalogText } from '../../../../../../../support/view-text';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import {
  INCOMPLETENESS_FAMILIES,
  type Incompleteness,
  type IncompletenessFamily,
  type IncompletenessKind,
  type ScenarioProblem,
} from '../../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { domainGroups, type IncompleteOrder, incompleteRows, type IncompleteScenarioReading, shownFamilies, type ShownFamily, type ShownKind } from './incomplete-reading';
import { shownPercent } from '../../../../../../../model/judgements/project/coverage/percent';

export const KIND_FAMILIES: Readonly<Record<IncompletenessFamily, readonly IncompletenessKind[]>> = INCOMPLETENESS_FAMILIES;

export interface IncompleteScreenState {
  readonly family: IncompletenessFamily | '';
  readonly kind: IncompletenessKind | '';
  readonly order: IncompleteOrder;
}

export interface IncompleteSourceScenario {
  readonly key: string;
  readonly label?: string;
  readonly scenario?: string;
  readonly feature: string;
  readonly line: number;
  readonly domain?: string;
  readonly gherkin?: readonly WrittenStep[];
}

export interface SilentEffect {
  readonly system: string;
  readonly samples?: readonly unknown[];
}

export interface IncompleteScreenInput {
  readonly incompleteness: Incompleteness;
  readonly scenarios: readonly IncompleteSourceScenario[];
  readonly runs?: Readonly<Record<string, { readonly silentEffects?: readonly SilentEffect[] }>>;
  readonly runEndedAt?: string | number;
}

export interface IncompleteScope {
  readonly key: MessageKey;
  /** The page writes it in the reader's language and time zone, as the `date` of the text. */
  readonly endedAt?: string | number;
}

export interface FamilyFilter {
  readonly family: IncompletenessFamily;
  readonly name: CatalogText;
  readonly chosenKind?: CatalogText;
  readonly count: number;
  readonly hasMenu: boolean;
  readonly kinds: readonly ShownKind[];
}

export interface ScreenProblem {
  readonly kind: IncompletenessKind;
  readonly line: number;
  readonly detail?: string;
  readonly text: string | CatalogText;
  /** The ways of doing it showed in, after its text, when another way of the scenario did not show it. */
  readonly ways?: string;
  readonly dimmed: boolean;
  readonly peekable: boolean;
  readonly payloads: readonly SilentEffect[];
}

export interface ScreenRow {
  readonly key: string;
  readonly name: string;
  readonly feature: string;
  readonly line: number;
  readonly problems: readonly ScreenProblem[];
  readonly collapsedProblems: readonly ScreenProblem[];
}

export interface ScreenGroup {
  readonly domain: string;
  readonly scenarios: number;
  readonly problems: number;
  readonly densityPercent: number;
  readonly rows: readonly ScreenRow[];
}

export interface IncompleteList {
  readonly title: CatalogText;
  readonly scope: IncompleteScope;
  readonly all: number;
  readonly families: readonly FamilyFilter[];
  readonly filteredKinds?: readonly IncompletenessKind[];
  readonly explanation: CatalogText;
  readonly exampleKind?: IncompletenessKind;
  readonly familyKinds: readonly ShownKind[];
  readonly groups: readonly ScreenGroup[];
}

export interface PeekStep {
  readonly line: number;
  readonly keyword: string;
  readonly text: string;
  readonly current: boolean;
}

/** What the incomplete screen reads in the model the page holds: each scenario under the key its run is filed by. */
export function incompleteInputOf(model: ReportModel): IncompleteScreenInput {
  const execution = model.execution ?? undefined;
  const endedAt = execution?.summary.endedAt;
  return {
    incompleteness: model.incompleteness,
    scenarios: (model.scenarios ?? []).map((scenario) => ({
      ...scenario,
      key: runKeyOf(scenario),
    })),
    ...(execution === undefined ? {} : { runs: execution.byScenario }),
    ...(endedAt ? { runEndedAt: endedAt } : {}),
  };
}

export function offersIncompleteView(incompleteness: Incompleteness | undefined): boolean {
  return incompleteness !== undefined && incompleteness.scenarios.length > 0;
}

/** The view as the reader filtered and ordered it; what is unfolded or open stays with the page. */
export function incompleteListOf(input: IncompleteScreenInput, state: IncompleteScreenState): IncompleteList {
  const { incompleteness } = input;
  const readings = input.scenarios.map(incompleteReadingOf);
  const rows = incompleteRows(incompleteness, readings);
  const filteredKinds = filteredKindsOf(state);
  const explainedKind = explainedKindOf(state);
  const family = shownFamilies(incompleteness).find((shown) => shown.family === state.family);
  const byKey = new Map(input.scenarios.map((scenario) => [scenario.key, scenario]));
  const problemOf =
    (key: string) =>
    (problem: ScenarioProblem): ScreenProblem => ({
      kind: problem.kind,
      line: problem.line,
      ...(problem.detail === undefined ? {} : { detail: problem.detail }),
      text: problemTextOf(problem),
      ...withWays(problemWaysOf(problem)),
      dimmed: filteredKinds !== undefined && !filteredKinds.includes(problem.kind),
      peekable: (byKey.get(key)?.gherkin ?? []).some((step) => step.line === problem.line),
      payloads: payloadsOf(input, key, problem),
    });
  return {
    title: { key: 'incomplete.title', params: { count: incompleteness.total - incompleteness.complete, total: incompleteness.total } },
    scope: incompleteScopeOf(input),
    all: rows.length,
    families: shownFamilies(incompleteness).map((shownFamily) => familyFilterOf(shownFamily, shownFamily.family === state.family ? state.kind : '')),
    ...(filteredKinds === undefined ? {} : { filteredKinds }),
    explanation: explanationOf(state, explainedKind),
    ...(explainedKind === undefined ? {} : { exampleKind: explainedKind }),
    familyKinds: explainedKind === undefined && family !== undefined ? family.kinds : [],
    groups: domainGroups(rows, readings, filteredKinds, state.order).map((group) => ({
      domain: group.domain,
      scenarios: group.rows.length,
      problems: group.problems,
      densityPercent: shownPercent(group.density * 100),
      rows: group.rows.map((row) => {
        const problems = row.problems.map(problemOf(row.key));
        return {
          key: row.key,
          name: row.name,
          feature: row.feature,
          line: row.line,
          problems,
          collapsedProblems: problems.filter((problem) => state.kind === '' || problem.kind === state.kind),
        };
      }),
    })),
  };
}

function incompleteReadingOf(scenario: IncompleteSourceScenario): IncompleteScenarioReading {
  return {
    key: scenario.key,
    label: scenario.label || scenario.scenario || '',
    feature: scenario.feature,
    line: scenario.line,
    domain: scenario.domain || NO_DOMAIN,
    steps: (scenario.gherkin ?? []).length,
  };
}

function kindsOfFamily(family: IncompletenessFamily | ''): readonly IncompletenessKind[] {
  return family === '' ? [] : KIND_FAMILIES[family];
}

function filteredKindsOf(state: Pick<IncompleteScreenState, 'family' | 'kind'>): readonly IncompletenessKind[] | undefined {
  if (state.kind !== '') return [state.kind];
  return state.family === '' ? undefined : kindsOfFamily(state.family);
}

function explainedKindOf(state: Pick<IncompleteScreenState, 'family' | 'kind'>): IncompletenessKind | undefined {
  return state.kind === '' ? undefined : state.kind;
}

function explanationOf(state: IncompleteScreenState, explainedKind: IncompletenessKind | undefined): CatalogText {
  if (explainedKind !== undefined) return { key: `incomplete.explain.${explainedKind}` as MessageKey };
  return state.family === '' ? { key: 'incomplete.explain.all' } : { key: `incomplete.familyExplain.${state.family}` as MessageKey };
}

function incompleteScopeOf(input: IncompleteScreenInput): IncompleteScope {
  if (!input.incompleteness.measuredWithRun) return { key: 'incomplete.scope.noRun' };
  return input.runEndedAt ? { key: 'incomplete.scope.run', endedAt: input.runEndedAt } : { key: 'incomplete.scope.runUndated' };
}

/** A kind chosen in the menu takes the place of its family's count: the button says what the list shows. */
function familyFilterOf(family: ShownFamily, chosenKind: IncompletenessKind | ''): FamilyFilter {
  const chosen = family.kinds.find((each) => each.kind === chosenKind);
  return {
    family: family.family,
    name: { key: `incomplete.family.${family.family}` as MessageKey },
    ...(chosen === undefined ? {} : { chosenKind: { key: `incomplete.kind.${chosen.kind}` as MessageKey } }),
    count: chosen === undefined ? family.count : chosen.count,
    hasMenu: kindsOfFamily(family.family).length > 1,
    kinds: family.kinds,
  };
}

const POSED_BY: Partial<Record<IncompletenessKind, MessageKey>> = { uncalledMock: 'incomplete.posedBy', missedOutage: 'incomplete.downBy' };

export function problemTextOf(problem: ScenarioProblem): string | CatalogText {
  if (problem.verb !== undefined && problem.text && problem.detail) return { key: problem.guessed ? 'incomplete.readAsStateGuessed' : 'incomplete.readAsState', params: { detail: problem.detail, step: problem.text, verb: problem.verb } };
  const posedBy = POSED_BY[problem.kind];
  if (posedBy !== undefined && problem.text && problem.detail) return { key: posedBy, params: { detail: problem.detail, step: problem.text } };
  return problem.text || problem.detail || '';
}

export function problemWaysOf(problem: ScenarioProblem): string | undefined {
  return problem.ways === undefined ? undefined : inTheseWays(problem.ways);
}

function withWays(ways: string | undefined): { readonly ways?: string } {
  return ways === undefined ? {} : { ways };
}

function payloadsOf(input: IncompleteScreenInput, key: string, problem: ScenarioProblem): readonly SilentEffect[] {
  if (problem.kind !== 'unassertedEffect' || input.runs === undefined) return [];
  return (input.runs[key]?.silentEffects ?? []).filter((effect) => effect.system === problem.detail && (effect.samples ?? []).length > 0);
}

export function peekOf(scenario: IncompleteSourceScenario, line: number): PeekStep[] {
  const gherkin = scenario.gherkin ?? [];
  const words = writtenKeywordsOf(gherkin, scenario.line);
  const steps = gherkin.flatMap((step, index) =>
    step.line === undefined ? [] : [{ line: step.line, keyword: words[index] ?? '', text: step.text, current: step.line === line }],
  );
  const at = steps.findIndex((step) => step.current);
  return at === -1 ? [] : steps.slice(Math.max(0, at - 2), at + 3);
}

export function incompleteAddressOf(state: Pick<IncompleteScreenState, 'family' | 'kind'>): string {
  return state.kind || state.family;
}

export function incompleteFilterOfAddress(problem: string): Pick<IncompleteScreenState, 'family' | 'kind'> {
  if (problem in KIND_FAMILIES) return { family: problem as IncompletenessFamily, kind: '' };
  const family = (Object.keys(KIND_FAMILIES) as IncompletenessFamily[]).find((each) => (KIND_FAMILIES[each] as readonly string[]).includes(problem));
  return family === undefined ? { family: '', kind: '' } : { family, kind: problem as IncompletenessKind };
}
