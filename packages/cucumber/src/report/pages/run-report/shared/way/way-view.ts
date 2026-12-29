import { capitalizeFirst } from '../../../../../support/text/capitalize-first';
import { runKeyOf } from '../../../../../vocabulary/scenario-identity';
import type { CatalogText } from '../../../../../support/view-text';
import type { WayCoverage, WayRun, WayRuns } from '../../../../../model/judgements/project/coverage/way-coverage';
import { scenariosPlayedOf, stepLeftOutOfRun, stoppedByRefusal, unprovenWayIsAFault, wayRunFailed, wayStateOf, type WayState } from '../../../../../model/judgements/project/coverage/way-judgements';

export interface WayCard {
  readonly step: string;
  readonly failing: boolean;
  readonly ways: readonly WayRow[];
}

export interface WayRow {
  readonly name: string;
  readonly isDefault: boolean;
  readonly dot: '' | 'failed' | 'passed';
  readonly count: CatalogText;
  readonly countFails: boolean;
  readonly runs: readonly { readonly key: string; readonly way: string; readonly status?: string; readonly name: string }[];
}

/** A run's summary, as the ways read it: the scenarios it played, each once, beside its executions. */
export interface WaysSummary {
  readonly total: number;
  readonly variants?: number;
  readonly playedOutsideRun?: true;
  /** Absent from a model frozen before 2026-10-17. */
  readonly scenarios?: { readonly total: number };
}

// A model frozen before the run counted its scenarios is told by the scenarios of its suite, as it was then.
export function waysIntroOf(summary: WaysSummary | null | undefined, suiteScenarios: number): CatalogText[] {
  const scenarios = summary?.scenarios?.total ?? suiteScenarios;
  return [
    { key: 'ways.intro' },
    ...(summary && summary.variants ? [{ key: 'ways.runsSummary' as const, params: { scenarios, runs: summary.total, variants: summary.variants } }] : []),
    ...(summary?.playedOutsideRun === true ? [{ key: 'ways.playedOutsideRun' as const }] : []),
  ];
}

const WAY_DOTS: Readonly<Record<WayState, WayRow['dot']>> = { broken: 'failed', proven: 'passed', unproven: '' };

export function wayCardsOf(ways: readonly WayCoverage[], executed: boolean, nameOf: (scenarioKey: string) => string | undefined): WayCard[] {
  const failuresOf = (way: WayRuns): WayRun[] => way.runs.filter((run) => wayRunFailed(run.status));
  const countOf = (way: WayRuns): { count: CatalogText; countFails: boolean } => {
    if (!executed) return { count: way.isDefault ? { key: 'ways.scenarios', params: { count: way.runs.length } } : { key: 'ways.toPlay' }, countFails: false };
    const runs = scenariosPlayedOf(way).length;
    const state = wayStateOf(way);
    if (state === 'unproven') return { count: { key: stoppedByRefusal(way) ? 'ways.stoppedByRefusal' : 'ways.neverPlayed' }, countFails: unprovenWayIsAFault(way) };
    if (state === 'broken') return { count: { key: 'ways.failedOf', params: { failed: failuresOf(way).length, total: runs } }, countFails: true };
    return { count: { key: 'ways.scenarios', params: { count: runs } }, countFails: false };
  };
  // The default way runs everywhere: only its failures are worth a chip, never its twenty greens.
  const rowOf = (way: WayRuns): WayRow => ({
    name: way.way,
    isDefault: way.isDefault,
    dot: WAY_DOTS[wayStateOf(way)],
    ...countOf(way),
    runs: (way.isDefault ? failuresOf(way) : way.runs).map((run) => ({
      key: run.scenarioKey,
      way: way.isDefault ? '' : way.way,
      ...(run.status ? { status: run.status } : {}),
      name: nameOf(run.scenarioKey) ?? run.scenario,
    })),
  });
  const leftOutRowOf = (way: WayRuns): WayRow => ({ name: way.way, isDefault: way.isDefault, dot: '', count: { key: 'ways.notPlayedByThisRun' }, countFails: false, runs: [] });
  // The step as a sentence: optional text kept, parameters named — never the expression's syntax.
  return ways.map((step) => ({
    step: step.step.replace(/\(([^()]*)\)/g, '$1').replace(/\{(\w+)\}/g, '‹$1›'),
    failing: step.ways.some((way) => wayStateOf(way) === 'broken'),
    ways: step.ways.map(executed && stepLeftOutOfRun(step) ? leftOutRowOf : rowOf),
  }));
}

/** A scenario of the model, as the ways name it. */
export interface WayScenario {
  readonly key?: string;
  readonly feature: string;
  readonly scenario: string;
  readonly label?: string;
}

export interface WaysInput {
  readonly ways: readonly WayCoverage[];
  readonly executed: boolean;
  readonly summary: WaysSummary | null | undefined;
  readonly scenarios: readonly WayScenario[];
}

/** What the section of the ways shows, every text decided; none without a way. */
export interface WaysScreen {
  readonly intro: readonly CatalogText[];
  readonly cards: readonly WayCardShown[];
}

export interface WayCardShown {
  readonly step: string;
  readonly failing: boolean;
  readonly ways: readonly WayRowShown[];
}

export interface WayRowShown {
  readonly name: string;
  readonly byDefault: CatalogText | null;
  readonly dot: WayRow['dot'];
  readonly count: CatalogText;
  readonly countFails: boolean;
  readonly runs: WayRow['runs'];
}

export function waysScreenOf(input: WaysInput): WaysScreen | null {
  if (input.ways.length === 0) return null;
  const nameOf = (key: string): string | undefined => {
    const scenario = input.scenarios.find((candidate) => runKeyOf(candidate) === key);
    return scenario === undefined ? undefined : capitalizeFirst((scenario.label || '').replace(/^\[[^\]]*\]:\s*/, ''));
  };
  return {
    intro: waysIntroOf(input.summary, input.scenarios.length),
    cards: wayCardsOf(input.ways, input.executed, nameOf).map((card) => ({
      step: capitalizeFirst(card.step),
      failing: card.failing,
      ways: card.ways.map(({ isDefault, ...way }) => ({ name: way.name, byDefault: isDefault ? { key: 'ways.byDefault' } : null, dot: way.dot, count: way.count, countFails: way.countFails, runs: way.runs })),
    })),
  };
}

