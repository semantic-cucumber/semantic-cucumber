import type { MessageKey, Translator } from '../../../i18n';
import type { FindingKind } from '../runs/run-findings';
import { isFailure } from '../runs/case-badges';
import type { IndexedScenario } from './scenario-index';
import type { FacetGroup, ScenarioQuery, ScenarioRanking, ScenarioSearchView, SearchDefects } from '../protocol';
import { durationOf, revealLink, translateOr } from '../views/view-texts';

const RANKINGS: readonly { readonly ranking: ScenarioRanking; readonly fromRun: boolean }[] = [
  { ranking: 'all', fromRun: false },
  { ranking: 'defects', fromRun: false },
  { ranking: 'complex', fromRun: false },
  { ranking: 'notMigrated', fromRun: false },
  { ranking: 'failed', fromRun: true },
  { ranking: 'slowest', fromRun: true },
];

const FACETS: readonly { readonly group: FacetGroup; readonly fromRun: boolean }[] = [
  { group: 'kind', fromRun: false },
  { group: 'system', fromRun: false },
  { group: 'actor', fromRun: false },
  { group: 'action', fromRun: false },
  { group: 'migration', fromRun: false },
  { group: 'case', fromRun: true },
  { group: 'status', fromRun: true },
  { group: 'effect', fromRun: true },
];

/** A finding that says something is wrong, not merely that the run could not judge; steps not migrated have their ranking. */
const DEFECTS: readonly FindingKind[] = ['uncalledStub', 'silentEffect', 'possibleLeak'];

/** An effect nothing checks is one defect, said on the scenario or on the Then that only reads it as it stands. */
const SAID_AS: Partial<Record<FindingKind, FindingKind>> = { writeReadAsState: 'silentEffect' };

/**
 * The scenarios a query finds, ranked, each with the reason of its rank; and the facets to narrow it, each value counted
 * on what the other groups leave, so that picking one never empties the list unannounced.
 */
export function searchScenarios(index: readonly IndexedScenario[], query: ScenarioQuery, translate: Translator): ScenarioSearchView {
  const hasRun = index.some((scenario) => scenario.run !== undefined);
  const textual = index.filter((scenario) => matchesText(scenario, query.text));
  const facets = FACETS.map(({ group, fromRun }) => {
    const others = textual.filter((scenario) => matchesFilters(scenario, query.filters, translate, group));
    const counts = new Map<string, number>();
    for (const scenario of others) for (const value of valuesOf(scenario, group, translate)) counts.set(value, (counts.get(value) ?? 0) + 1);
    const picked = query.filters[group] ?? [];
    for (const value of picked) if (!counts.has(value)) counts.set(value, 0);
    const values = [...counts]
      .map(([value, count]) => ({ value, label: labelOf(group, value, translate), count, picked: picked.includes(value) }))
      .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
    return { group, label: translate(`editor.search.facet.${group}`), enabled: !fromRun || hasRun, values };
  });
  const ranked = rank(textual.filter((scenario) => matchesFilters(scenario, query.filters, translate)), query.ranking, translate);
  const results = ranked.map(({ scenario, reason, defects }) => ({
    scenario: { text: scenario.name, link: revealLink(scenario.file, scenario.line, linesToShow(scenario, query.filters, translate)) },
    file: scenario.relative,
    reason,
    ...(scenario.run?.badge === undefined ? {} : { badge: scenario.run.badge }),
    systems: scenario.systems.map(({ name, kind }) => ({ name, kind, kindLabel: kindLabelOf(kind, translate) })),
    ...(defects === undefined ? {} : { defects }),
  }));
  return {
    placeholder: translate('editor.search.placeholder'),
    count: translate('editor.search.count', { shown: results.length, count: index.length }),
    rankings: RANKINGS.map(({ ranking, fromRun }) => ({
      ranking,
      label: translate(`editor.search.ranking.${ranking}`),
      description: translate(`editor.search.ranking.${ranking}.description`),
      enabled: !fromRun || hasRun,
    })),
    facets,
    results,
    ...(results.length === 0
      ? { empty: translate('editor.search.empty') }
      : { run: { title: translate('editor.search.run'), command: 'semanticCucumber.runScenarios', arguments: [{ targets: ranked.map(({ scenario }) => `${scenario.relative}:${scenario.line + 1}`) }] } }),
  };
}

/**
 * Narrowed to systems or to kinds, the steps touching one of them stand out; narrowed to effects, the When that had them
 * and the Thens checking a system of their kind, a Given posing a state, not producing it. The other steps are dimmed.
 */
function linesToShow(scenario: IndexedScenario, filters: ScenarioQuery['filters'], translate: Translator): { highlighted: readonly number[]; dimmed: readonly number[] } | undefined {
  const systems = filters.system ?? [];
  const kinds = filters.kind ?? [];
  const effects = filters.effect ?? [];
  if (systems.length + kinds.length + effects.length === 0) return undefined;
  const touching = scenario.systems.filter((system) => systems.includes(system.name) || kinds.includes(kindLabelOf(system.kind, translate))).flatMap((system) => system.lines);
  const checking = scenario.systems.filter((system) => effects.includes(system.kind)).flatMap((system) => system.lines);
  const roleOf = (line: number) => scenario.stepLines.find((step) => step.line === line)?.role;
  const acting = effects.length === 0 ? [] : scenario.stepLines.filter((step) => step.role === 'action').map((step) => step.line);
  const highlighted = new Set([...touching, ...acting, ...checking.filter((line) => roleOf(line) === 'outcome')]);
  const byLine = (left: number, right: number) => left - right;
  return {
    highlighted: [...highlighted].sort(byLine),
    dimmed: scenario.stepLines.map((step) => step.line).filter((line) => !highlighted.has(line)).sort(byLine),
  };
}

function kindLabelOf(kind: string, translate: Translator): string {
  return translateOr(translate, `editor.systemKind.${kind}`, kind);
}

function matchesText(scenario: IndexedScenario, text: string): boolean {
  const haystack = `${scenario.text}\n${scenario.relative.toLowerCase()}`;
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term));
}

function matchesFilters(scenario: IndexedScenario, filters: ScenarioQuery['filters'], translate: Translator, except?: FacetGroup): boolean {
  return (Object.entries(filters) as [FacetGroup, readonly string[]][]).every(([group, picked]) => {
    if (group === except || picked.length === 0) return true;
    const values = valuesOf(scenario, group, translate);
    return picked.some((value) => values.includes(value));
  });
}

function valuesOf(scenario: IndexedScenario, group: FacetGroup, translate: Translator): string[] {
  switch (group) {
    case 'kind':
      return [...new Set(scenario.systems.map((system) => kindLabelOf(system.kind, translate)))];
    case 'system':
      return scenario.systems.map((system) => system.name);
    case 'actor':
      return [...scenario.actors];
    case 'action':
      return [...scenario.actions];
    case 'case':
      return [...(scenario.run?.cases ?? [])];
    case 'status':
      return [scenario.run?.status ?? 'notPlayed'];
    case 'migration':
      return [migrationOf(scenario)];
    case 'effect':
      return [...(scenario.run?.effects ?? [])];
  }
}

function migrationOf(scenario: IndexedScenario): string {
  if (scenario.plainSteps + scenario.undefinedSteps === 0) return 'migrated';
  return scenario.semanticSteps === 0 ? 'notMigrated' : 'partly';
}

function labelOf(group: FacetGroup, value: string, translate: Translator): string {
  if (group === 'case') return translateOr(translate, `case.${value}`, value);
  if (group === 'migration') return translate(`editor.search.migration.${value}` as MessageKey);
  if (group === 'status') return translateOr(translate, `editor.status.${value}`, value);
  if (group === 'effect') return translateOr(translate, `editor.search.effect.${value}`, kindLabelOf(value, translate));
  return value;
}

interface Ranked {
  readonly scenario: IndexedScenario;
  readonly reason: string;
  readonly defects?: SearchDefects;
}

function rank(scenarios: readonly IndexedScenario[], ranking: ScenarioRanking, translate: Translator): Ranked[] {
  switch (ranking) {
    case 'all':
      return byFile(scenarios).map((scenario) => ({ scenario, reason: shapeOf(scenario, translate) }));
    case 'defects':
      return scenarios
        .map((scenario) => ({ scenario, defects: defectsOf(scenario, translate) }))
        .filter(({ defects }) => defects.count > 0)
        .sort((left, right) => right.defects.count - left.defects.count || order(left.scenario, right.scenario))
        .map(({ scenario, defects }) => ({ scenario, reason: defects.items.map((item) => `${item.count} ${item.label}`).join(' · '), defects }));
    case 'complex':
      return [...scenarios].sort((left, right) => complexity(right) - complexity(left) || order(left, right)).map((scenario) => ({ scenario, reason: shapeOf(scenario, translate) }));
    case 'notMigrated':
      return scenarios
        .filter((scenario) => scenario.plainSteps + scenario.undefinedSteps > 0)
        .sort((left, right) => right.plainSteps + right.undefinedSteps - (left.plainSteps + left.undefinedSteps) || order(left, right))
        .map((scenario) => ({ scenario, reason: notMigratedReason(scenario, translate) }));
    case 'failed':
      return byFile(scenarios.filter((scenario) => isFailure(scenario.run?.status))).map((scenario) => ({
        scenario,
        reason: translate('editor.search.reason.failed', { status: translateOr(translate, `editor.status.${scenario.run?.status ?? ''}`, scenario.run?.status ?? '') }),
      }));
    case 'slowest':
      return scenarios
        .filter((scenario) => scenario.run?.durationMs !== undefined)
        .sort((left, right) => (right.run?.durationMs ?? 0) - (left.run?.durationMs ?? 0) || order(left, right))
        .map((scenario) => ({ scenario, reason: durationOf(scenario.run?.durationMs ?? 0) }));
  }
}

function defectsOf(scenario: IndexedScenario, translate: Translator): SearchDefects {
  const items: SearchDefects['items'][number][] = [];
  const add = (count: number, key: MessageKey, intention: 'failed' | 'warning' = 'warning') => {
    if (count > 0) items.push({ count, label: translate(key, { count }), intention });
  };
  if (scenario.run?.status === 'failed') add(1, 'editor.search.defect.failure', 'failed');
  for (const kind of DEFECTS) add(scenario.run?.findings.filter((finding) => (SAID_AS[finding] ?? finding) === kind).length ?? 0, `editor.search.defect.${kind}` as MessageKey);
  add(scenario.undefinedSteps, 'editor.search.defect.undefinedStep');
  return { count: items.reduce((total, item) => total + item.count, 0), intention: items.some((item) => item.intention === 'failed') ? 'failed' : 'warning', items };
}

/** A system weighs more than a step: each brings its own state to set up and check. */
function complexity(scenario: IndexedScenario): number {
  return scenario.steps + 2 * scenario.systems.length + scenario.actors.length + scenario.tableRows;
}

function shapeOf(scenario: IndexedScenario, translate: Translator): string {
  const parts = [
    translate('editor.count.steps', { count: scenario.steps }),
    translate('editor.count.systems', { count: scenario.systems.length }),
    translate('editor.count.actors', { count: scenario.actors.length }),
  ];
  if (scenario.tableRows > 0) parts.push(translate('editor.count.tableRows', { count: scenario.tableRows }));
  return parts.join(' · ');
}

function notMigratedReason(scenario: IndexedScenario, translate: Translator): string {
  const reason = translate('editor.search.reason.notMigrated', { count: scenario.plainSteps + scenario.undefinedSteps, total: scenario.steps });
  return scenario.undefinedSteps === 0 ? reason : `${reason} ${translate('editor.search.reason.undefined', { count: scenario.undefinedSteps })}`;
}

function byFile(scenarios: readonly IndexedScenario[]): IndexedScenario[] {
  return [...scenarios].sort(order);
}

function order(left: IndexedScenario, right: IndexedScenario): number {
  return left.relative.localeCompare(right.relative) || left.line - right.line;
}
