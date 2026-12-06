import type { UiCaseEntry } from './cases/ui-checklists';
import { classifyOutcome, EXPECTED_CASES, OUTCOME_KINDS, type OutcomeKind } from '../../../vocabulary/outcome-kind';
import { isDecidable, isUnwritten } from './cases/case-applicability';
import { isOutageNeverTested } from '../../dependencies/dependency-outage';
import type { AccessSignal, ActionDependency, ActionEntry, EventCaseEntry, EventEntry } from './model';
import type { ScenarioEntry } from '../../facts/project/scenarios';
import { percentOf } from './coverage/percent';

/**
 * Measures nothing new: it rereads each action's checklist. Here rather than in the view's JS because the level
 * taxonomy, the ranking of questions by impact and the diversity of the pick are semantic decisions, and get tested.
 */
export interface Synthesis {
  readonly score: CoverageScore;
  /** Use cases whose nominal case alone is covered, while they expect others: what « deepen the edge cases » counts. */
  readonly onlyNominal: number;
  readonly domains: readonly DomainCoverage[];
  readonly questions: readonly GapQuestion[];
  readonly nominal: NominalConcentration;
}

/**
 * The counterpart of the score: the score tells breadth, this tells depth on one case. The dense list uses each
 * action's dominant case, not the nominal one (an action's tests may pile up on a 404). A strong concentration is no
 * fault in itself, maybe an inverted pyramid: candidates are surfaced, not judged.
 */
export interface NominalConcentration {
  /** Over the scenarios that play a use case. */
  readonly percent: number;
  readonly nominalScenarios: number;
  readonly totalScenarios: number;
  /** Dense-and-narrow first. */
  readonly dense: readonly DenseAction[];
}

export interface DenseAction {
  readonly action: string;
  readonly kind: OutcomeKind;
  readonly depth: number;
  /** Expected cases covered, 0 to 5. */
  readonly covered: number;
  readonly scenarios: readonly DenseScenario[];
}

export interface DenseScenario {
  readonly scenario: string;
  readonly feature: string;
}

export interface CoverageScore {
  /** Proven by the run when there is one, written otherwise; actions' and events' cases together. */
  readonly coveredCases: number;
  /** The expected cases: those of every action's and event's template, played or not — a stack that plays less never scores more. */
  readonly totalCases: number;
  readonly percent: number;
  readonly actions: number;
  /** The events a use case receives, whose cases the score counts: one the service only publishes brings none. */
  readonly events: number;
  readonly complete: number;
  /** The split of the figures above. */
  readonly actionCases: CaseCount;
  readonly eventCases: CaseCount;
  /** The expected cases a scenario writes: as many as covered without a run; with one, the gap is told below. */
  readonly writtenCases: number;
  /** Written, not played on the stack of the run. */
  readonly notPlayedCases: number;
  /** Of those, the ones whose scenarios the run played, but through other ways than theirs. */
  readonly notPlayedThroughWayCases: number;
  /** Written, covered only by a scenario that failed. */
  readonly failedCases: number;
}

export interface CaseCount {
  readonly covered: number;
  readonly total: number;
}

export interface DomainCoverage {
  readonly domain: string;
  readonly actions: number;
  readonly events: number;
  readonly coveredCases: number;
  readonly totalCases: number;
  readonly percent: number;
}

export type GapQuestion = CaseQuestion | DependencyQuestion | AccessQuestion;

/** Structured: the view words it in the reader's language. */
/** The missing cases that raise a question: the ones whose answer is the team's to decide. */
export type QuestionedCase = 'forbidden' | 'notFound' | 'unauthenticated' | 'credentialsRefused';

export interface CaseQuestion {
  readonly action: string;
  readonly kind: 'case';
  readonly caseKind: QuestionedCase;
  /** The entry the case is missing on, when several endpoints serve the use case: its name and routes. */
  readonly trigger?: { readonly name: string; readonly routes: readonly string[] };
}

/** What the run says against the access an action declares, or does not. */
export interface AccessQuestion {
  readonly action: string;
  readonly kind: 'access';
  readonly signal: AccessSignal;
  /** The entry the run said it on, when several endpoints serve the use case: its name and routes. */
  readonly trigger?: { readonly name: string; readonly routes: readonly string[] };
}

export interface DependencyQuestion {
  readonly action: string;
  readonly kind: 'dependency';
  readonly system: string;
  readonly family: ActionDependency['family'];
}

/** Enough to start thinking, too few to be ignored. */
const QUESTION_COUNT = 5;

/**
 * After a doubtful access (6), a dependency outage (5) comes first, the most concrete "what if it goes down"; then from the most business-like to
 * the most mechanical. A missing nominal case raises no question: it is a barely exercised action, the score says so.
 */
const CASE_WEIGHT: Readonly<Record<QuestionedCase, number>> = {
  'forbidden': 4,
  'notFound': 3,
  'unauthenticated': 2,
  'credentialsRefused': 2,
};

function isQuestionedCase(kind: OutcomeKind): kind is QuestionedCase {
  return kind in CASE_WEIGHT;
}

const DEPENDENCY_WEIGHT = 5;
// Above every gap: the access itself may be wrong, and every case the template expects follows from it.
const ACCESS_WEIGHT = 6;
// A route a caller without a token got through is a leak, not a declaration to adjust: it is asked before any other.
const LEAK_WEIGHT = ACCESS_WEIGHT + 1;

/** Below this, too few scenarios to speak of density. */
const DENSE_MIN = 3;

export function buildSynthesis(
  allActions: readonly ActionEntry[],
  scenarios: readonly ScenarioEntry[] = [],
  events: readonly EventEntry[] = [],
): Synthesis {
  // A raw request of a classic When is no use case: it has no expected cases, and would inflate every figure.
  const actions = allActions.filter((action) => action.constant !== null);
  const coveredOf = (action: ActionEntry): number =>
    action.cases.filter((c) => isDecidable(c) && c.covered).length;

  return {
    score: score(actions, events, coveredOf),
    onlyNominal: onlyNominalOf(actions),
    domains: domains(actions, coveredOf, events),
    questions: questions(actions),
    nominal: nominalConcentration(actions, scenarios, coveredOf),
  };
}

/**
 * Ranked by `depth × (expected cases + 1 − breadth)`: much depth and little breadth is the clearest candidate for moving variations to
 * unit tests; a broad action, even dense, is already well covered.
 */
function nominalConcentration(
  actions: readonly ActionEntry[],
  scenarios: readonly ScenarioEntry[],
  coveredOf: (a: ActionEntry) => number,
): NominalConcentration {

  // On a tie, the earliest in the taxonomy wins (nominal first), for a stable ranking.
  const dominantOf = (a: ActionEntry) => {
    let best: (typeof a.cases)[number] | undefined;
    for (const c of a.cases) {
      if (c.scenarios === 0) continue;
      if (
        best === undefined ||
        c.scenarios > best.scenarios ||
        (c.scenarios === best.scenarios && OUTCOME_KINDS.indexOf(c.kind) < OUTCOME_KINDS.indexOf(best.kind))
      ) {
        best = c;
      }
    }
    return best;
  };

  const scenariosOn = (action: ActionEntry, kind: OutcomeKind): DenseScenario[] =>
    scenarios
      .filter((s) => s.actions.includes(action.name) && s.outcomes.some((code) => classifyOutcome(code, action.access) === kind))
      .map((s) => ({ scenario: s.scenario, feature: s.feature }));

  const smell = (d: DenseAction): number => d.depth * (EXPECTED_CASES.length + 1 - d.covered);
  const dense = actions
    .map((a): DenseAction | undefined => {
      const dominant = dominantOf(a);
      if (dominant === undefined) return undefined;
      return {
        action: a.name,
        kind: dominant.kind,
        depth: dominant.scenarios,
        covered: coveredOf(a),
        scenarios: scenariosOn(a, dominant.kind),
      };
    })
    .filter((d): d is DenseAction => d !== undefined && d.depth >= DENSE_MIN)
    .sort((x, y) => smell(y) - smell(x) || y.depth - x.depth || x.action.localeCompare(y.action));

  return { ...nominalShareOf(actions, scenarios), dense };
}

/**
 * The scenarios of one act that play no declared use case, across the whole suite: a scenario with several When is set
 * apart, and a run of part of the suite changes nothing to what the others play.
 */
export function scenariosPlayingNoUseCaseOf(suite: { readonly scenariosWithOneAct: readonly unknown[]; readonly synthesis: { readonly nominal?: Pick<NominalConcentration, 'totalScenarios'> } }): number {
  return suite.scenariosWithOneAct.length - (suite.synthesis.nominal?.totalScenarios ?? 0);
}

/** Counted by scenario, not by case of a trigger: a scenario another trigger may replay is still one scenario (d22). */
export function nominalShareOf(
  actions: readonly ActionEntry[],
  scenarios: readonly ScenarioEntry[],
): Pick<NominalConcentration, 'percent' | 'nominalScenarios' | 'totalScenarios'> {
  const useCases = new Set(actions.filter((a) => a.constant !== null).map((a) => a.name));
  const playing = scenarios.filter((s) => s.actions.some((name) => useCases.has(name)));
  const nominalScenarios = playing.filter((s) => (s.cases ?? []).includes('nominal') || s.case === 'nominal').length;
  return {
    percent: playing.length === 0 ? 0 : percentOf(nominalScenarios, playing.length),
    nominalScenarios,
    totalScenarios: playing.length,
  };
}

/** The cases of an action a score may count — see `isDecidable`. */
function decidableOf(action: ActionEntry): number {
  return action.cases.filter(isDecidable).length;
}

/** The expected cases of a use case's message entry, and of its `ui` entry: neither has a status code. */
function expectedEventCasesOf(action: ActionEntry): readonly (EventCaseEntry | UiCaseEntry)[] {
  return [...(action.eventCases ?? []), ...(action.uiCases ?? [])].filter((c) => c.expected);
}

function score(actions: readonly ActionEntry[], events: readonly EventEntry[], coveredOf: (a: ActionEntry) => number): CoverageScore {
  const actionCases = {
    covered: actions.reduce((sum, a) => sum + coveredOf(a), 0),
    total: actions.reduce((sum, a) => sum + decidableOf(a), 0),
  };
  const eventEntries = actions.flatMap(expectedEventCasesOf);
  const eventCases = { covered: eventEntries.filter((c) => c.covered).length, total: eventEntries.length };
  const counted = [...actions.flatMap((a) => a.cases.filter(isDecidable)), ...eventEntries];
  const coveredCases = actionCases.covered + eventCases.covered;
  const totalCases = actionCases.total + eventCases.total;
  return {
    coveredCases,
    totalCases,
    percent: totalCases === 0 ? 0 : percentOf(coveredCases, totalCases),
    actions: actions.length,
    events: events.filter((event) => event.useCases.length > 0).length,
    complete: actions.filter((a) => coveredOf(a) === decidableOf(a) && expectedEventCasesOf(a).every((c) => c.covered)).length,
    actionCases,
    eventCases,
    writtenCases: counted.filter((c) => c.written ?? c.covered).length,
    notPlayedCases: counted.filter((c) => !c.covered && c.written === true && c.proof === 'notPlayed').length,
    notPlayedThroughWayCases: counted.filter((c) => !c.covered && c.written === true && 'notPlayedThrough' in c && c.notPlayedThrough !== undefined).length,
    failedCases: counted.filter((c) => !c.covered && c.written === true && c.proof === 'failed').length,
  };
}

/** The use cases that test only the nominal case, among actions whose raw requests are left out. */
export function onlyNominalOf(actions: readonly ActionEntry[]): number {
  return onlyNominalUseCasesOf(actions).length;
}

export function onlyNominalUseCasesOf(actions: readonly ActionEntry[]): string[] {
  return actions.filter((action) => action.constant !== null && testsOnlyTheNominal(action)).map((action) => action.name);
}

/** Cases the score expects of a use case, on one of its entries. */
export interface EntryCases {
  readonly useCase: string;
  readonly cases: readonly string[];
  /** The trigger they belong to, when several serve the use case. */
  readonly trigger?: string;
  /** Cases of a screen, which no HTTP code names. */
  readonly ofTheScreen?: true;
}

type CountedCase = { readonly kind: string; readonly covered: boolean; readonly written?: boolean; readonly trigger?: string };

/** The cases the score expects and no scenario writes, one entry at a time: those the home's count of cases to cover counts. */
export function unwrittenCasesOf(actions: readonly ActionEntry[]): EntryCases[] {
  return entryCasesOf(actions, (entry) => !(entry.written ?? entry.covered));
}

/** The cases a scenario writes that the run did not prove: counted among the written ones, and not missing. */
export function unprovenWrittenCasesOf(actions: readonly ActionEntry[]): EntryCases[] {
  return entryCasesOf(actions, (entry) => !entry.covered && entry.written === true);
}

function entryCasesOf(actions: readonly ActionEntry[], isPicked: (entry: CountedCase) => boolean): EntryCases[] {
  return actions.filter((action) => action.constant !== null).flatMap((action) => {
    const byTrigger = new Map<string | undefined, string[]>();
    const counted: readonly CountedCase[] = [...action.cases.filter(isDecidable), ...(action.eventCases ?? []).filter((entry) => entry.expected)];
    for (const entry of counted.filter(isPicked)) byTrigger.set(entry.trigger, [...(byTrigger.get(entry.trigger) ?? []), entry.kind]);
    const ofTheScreen = (action.uiCases ?? []).filter((entry) => entry.expected && isPicked(entry)).map((entry) => entry.kind);
    return [
      ...[...byTrigger].map(([trigger, cases]) => ({ useCase: action.name, cases, ...(trigger === undefined ? {} : { trigger }) })),
      ...(ofTheScreen.length === 0 ? [] : [{ useCase: action.name, cases: ofTheScreen, ofTheScreen: true as const }]),
    ];
  });
}

/**
 * What its scenarios test, a request's cases and a message's alike, is the nominal case and nothing else, while it
 * expects others. Every case tested counts, one the score leaves out included: a refusal it cannot tell apart, a
 * conflict no template expects, a message ignored are still something else than the nominal case.
 */
function testsOnlyTheNominal(action: ActionEntry): boolean {
  const tested = [...action.cases, ...(action.eventCases ?? [])].filter((entry) => entry.covered);
  const expected = [...action.cases.filter(isDecidable), ...expectedEventCasesOf(action)];
  return tested.length > 0 && tested.every((entry) => entry.kind === 'nominal') && expected.some((entry) => !entry.covered);
}

// An event belongs to its producer: it adds to the domains of the use cases reacting to it, and opens none.
function domains(
  actions: readonly ActionEntry[],
  coveredOf: (a: ActionEntry) => number,
  events: readonly EventEntry[],
): DomainCoverage[] {
  interface Bucket {
    actions: number;
    events: number;
    coveredCases: number;
    totalCases: number;
  }
  const byDomain = new Map<string, Bucket>();
  const bucketOf = (domain: string): Bucket => {
    const bucket = byDomain.get(domain) ?? { actions: 0, events: 0, coveredCases: 0, totalCases: 0 };
    byDomain.set(domain, bucket);
    return bucket;
  };

  for (const action of actions) {
    const bucket = bucketOf(action.domain);
    bucket.actions += 1;
    bucket.coveredCases += coveredOf(action) + expectedEventCasesOf(action).filter((c) => c.covered).length;
    bucket.totalCases += decidableOf(action) + expectedEventCasesOf(action).length;
  }
  for (const event of events) if (byDomain.has(event.domain)) bucketOf(event.domain).events += 1;

  return [...byDomain.entries()]
    .map(([domain, { actions: count, events: eventCount, coveredCases, totalCases }]) => ({
      domain,
      actions: count,
      events: eventCount,
      coveredCases,
      totalCases,
      percent: totalCases === 0 ? 0 : percentOf(coveredCases, totalCases),
    }))
    .sort((a, b) => b.actions + b.events - (a.actions + a.events) || a.domain.localeCompare(b.domain));
}

type Candidate = GapQuestion & { readonly weight: number };

/** Per kind of question, or outages would drown everything. */
const CATEGORY_CAP = 2;

/**
 * Ranked by impact, then picked for diversity: one per action (five distinct actions beat five gaps of one), at most
 * two of a kind (the heavier outages would otherwise fill every place). Only named actions raise a question: a raw
 * HTTP verb makes no good business question.
 */
function questions(actions: readonly ActionEntry[]): GapQuestion[] {
  const candidates: Candidate[] = [];
  for (const action of actions) {
    if (action.constant === null) continue;
    for (const c of action.cases) {
      if (!isDecidable(c) || !isUnwritten(c)) continue;
      if (!isQuestionedCase(c.kind)) continue;
      const trigger = c.trigger === undefined ? {} : { trigger: { name: c.trigger, routes: c.triggerRoutes ?? [] } };
      candidates.push({ action: action.name, kind: 'case', caseKind: c.kind, ...trigger, weight: CASE_WEIGHT[c.kind] });
    }
    if (action.accessSignal !== undefined) {
      const trigger = action.accessTrigger === undefined ? {} : { trigger: action.accessTrigger };
      candidates.push({ action: action.name, kind: 'access', signal: action.accessSignal, ...trigger, weight: action.accessSignal === 'openWithoutToken' ? LEAK_WEIGHT : ACCESS_WEIGHT });
    }
    for (const dep of action.dependencies) {
      if (!isOutageNeverTested(dep)) continue;
      candidates.push({
        action: action.name,
        kind: 'dependency',
        system: dep.system,
        family: dep.family,
        weight: DEPENDENCY_WEIGHT,
      });
    }
  }

  candidates.sort(
    (a, b) => b.weight - a.weight || ownerOf(a).localeCompare(ownerOf(b)) || subjectOf(a).localeCompare(subjectOf(b)),
  );

  const categoryOf = (c: Candidate): string => (c.kind === 'case' ? c.caseKind : c.kind);

  const picked: Candidate[] = [];
  const usedActions = new Set<string>();
  const perCategory = new Map<string, number>();
  for (const c of candidates) {
    if (picked.length >= QUESTION_COUNT) break;
    if (usedActions.has(ownerOf(c))) continue;
    const category = categoryOf(c);
    if ((perCategory.get(category) ?? 0) >= CATEGORY_CAP) continue;
    usedActions.add(ownerOf(c));
    perCategory.set(category, (perCategory.get(category) ?? 0) + 1);
    picked.push(c);
  }
  // Too few questions (few actions, or everything capped): filled with the best remaining gaps, caps lifted.
  for (const c of candidates) {
    if (picked.length >= QUESTION_COUNT) break;
    if (!picked.includes(c)) picked.push(c);
  }

  return picked.map(({ weight: _weight, ...question }) => question);
}

/** The use case a question is about: one question each, before the others are let in. */
function ownerOf(question: GapQuestion): string {
  return question.action;
}

/** Breaks the tie between two gaps of one action, stably. */
function subjectOf(question: GapQuestion): string {
  if (question.kind === 'case') return question.caseKind;
  return question.kind === 'access' ? question.signal : question.system;
}
