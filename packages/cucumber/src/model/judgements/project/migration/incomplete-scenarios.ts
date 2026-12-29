import { isActorsAct } from '../../../../vocabulary/steps/convention';
import type { EarlyEmptiness } from '../../../facts/run/observed-run';
import type { DraftRequest } from '../../../facts/run/draft-requests';
import type { UseCaseTagRefusal } from '../../../events/event-use-case';
import { missedOutagesOf, type OutageReading } from '../../../dependencies/dependency-outage';
import { reachedItsChecks, unverifiedEffectsOf } from './unverified-effects';
import { unmockedQueriesOwedBy, type UnmockedGapReading } from '../run/gaps/unmocked-gap';
import { writesReadAsStateOf, type ChangeVerb } from './writes-read-as-state';
import type { EffectChange } from '../../../facts/run/execution';
import { actsOf, gesturesBesideAUseCase, playsSeveralActs } from '../../../acts';
import type { StepWays } from '../../../scenario-model';
import { defaultWaysOf, playedWaysOf, waysOfAPartialGap } from '../coverage/way-coverage';

export const INCOMPLETENESS_KINDS = ['noUseCase', 'classicGiven', 'classicThen', 'undefinedStep', 'severalActs', 'unassertedEffect', 'uncalledMock', 'missedOutage', 'unmockedQuery', 'earlyEmptiness'] as const;
export type IncompletenessKind = (typeof INCOMPLETENESS_KINDS)[number];

/** The kinds by their consequence: what keeps the report from reading a scenario whole, what a run finds its test misses. */
export const INCOMPLETENESS_FAMILIES = {
  testGaps: ['unassertedEffect', 'uncalledMock', 'missedOutage', 'unmockedQuery', 'earlyEmptiness'],
  outOfCoverage: ['undefinedStep', 'classicGiven', 'classicThen', 'noUseCase', 'severalActs'],
} as const satisfies Record<string, readonly IncompletenessKind[]>;
export type IncompletenessFamily = keyof typeof INCOMPLETENESS_FAMILIES;

export interface JudgedStep {
  readonly text: string;
  readonly role: string | undefined;
  readonly semantic: boolean;
  readonly operation?: string;
  readonly performs?: string;
  readonly line?: number;
  readonly systems?: readonly { readonly key: string; readonly mentioned?: boolean; readonly reads?: string }[];
  readonly ways?: Pick<StepWays, 'ways'>;
}

export interface JudgedScenario {
  readonly key: string;
  readonly feature: string;
  readonly line: number;
  readonly gherkin?: readonly JudgedStep[];
  /** The actions the analysis read in its steps, by description. */
  readonly actions?: readonly string[];
  readonly useCaseRefusal?: UseCaseTagRefusal;
}

/** What the corpus is decides what an act is: a front's gestures are not acts yet. */
export interface JudgedCorpus {
  readonly front: boolean;
}

export interface StepPlace {
  readonly feature: string;
  readonly line: number;
}

export interface JudgedRun extends OutageReading, UnmockedGapReading {
  readonly status?: string;
  readonly silentEffects?: readonly { readonly system: string; readonly systemKey?: string; readonly change?: EffectChange }[];
  readonly earlyEmptiness?: readonly EarlyEmptiness[];
}

export interface ScenarioProblem {
  readonly kind: IncompletenessKind;
  readonly line: number;
  readonly text?: string;
  readonly detail?: string;
  /** For an effect a Then only read as it stands: the verb that checks it as a change. */
  readonly verb?: ChangeVerb;
  /** The Then named for that verb read the system whole: it is named as a guess. */
  readonly guessed?: true;
  /** The ways of doing a run found it in, when another way the scenario played did not: absent when every way did. */
  readonly ways?: readonly string[];
}

/** A scenario replayed with another way of doing, under its own run key. */
export interface JudgedVariant {
  readonly way: string;
  readonly key: string;
}

export interface IncompleteScenario {
  readonly key: string;
  readonly problems: readonly ScenarioProblem[];
  /** Without use case: the requests its run sent, for the Box of a draft. */
  readonly requests?: readonly DraftRequest[];
}

export interface Incompleteness {
  /** Without a run, the effects and the mocks are not measured: no scenario is told complete on them. */
  readonly measuredWithRun: boolean;
  readonly total: number;
  readonly complete: number;
  /** The scenarios the report reads whole, whatever gap their run found in the test. */
  readonly semantic: number;
  /** The scenarios having each kind of problem, each counted once. */
  readonly counts: Readonly<Record<IncompletenessKind, number>>;
  readonly scenarios: readonly IncompleteScenario[];
}

const CLASSIC_STEP_KIND: Readonly<Record<string, IncompletenessKind>> = {
  context: 'classicGiven',
  action: 'noUseCase',
  outcome: 'classicThen',
};

/** What keeps each scenario from being fully semantic, at its line. */
export function judgeScenarios(
  scenarios: readonly JudgedScenario[],
  undefinedSteps: readonly StepPlace[],
  declaredUseCases: readonly string[],
  runs?: Readonly<Record<string, JudgedRun>>,
  corpus: JudgedCorpus = { front: false },
  variants: Readonly<Record<string, readonly JudgedVariant[]>> = {},
): Incompleteness {
  const undefinedPlaces = new Set(undefinedSteps.map(placeOf));
  const declared = new Set(declaredUseCases);
  const incomplete = scenarios.flatMap((scenario) => {
    const problems = [
      ...stepProblems(scenario, undefinedPlaces, declared, corpus),
      ...tagProblems(scenario),
      ...severalActsProblems(scenario, corpus),
      ...problemsOfEveryWay(scenario, runs, variants),
    ];
    return problems.length === 0 ? [] : [{ key: scenario.key, problems }];
  });
  return {
    measuredWithRun: runs !== undefined,
    total: scenarios.length,
    complete: scenarios.length - incomplete.length,
    semantic: scenarios.length - incomplete.filter(({ problems }) => problems.some((problem) => !isTestGap(problem.kind))).length,
    counts: countsOf(incomplete),
    scenarios: incomplete,
  };
}

function stepProblems(scenario: JudgedScenario, undefinedPlaces: ReadonlySet<string>, declared: ReadonlySet<string>, corpus: JudgedCorpus): ScenarioProblem[] {
  // An actor performing a raw request is semantic, and still plays no use case.
  const playsNoUseCase = !(scenario.actions ?? []).some((action) => declared.has(action));
  return (scenario.gherkin ?? []).flatMap((step) => {
    if (step.line === undefined) return [];
    if (undefinedPlaces.has(placeOf({ feature: scenario.feature, line: step.line }))) return [{ kind: 'undefinedStep', line: step.line, text: step.text }];
    if (playsNoUseCase && asksAUseCase(step.operation, corpus)) return [{ kind: 'noUseCase', line: step.line, text: step.text }];
    const kind = step.semantic || step.role === undefined ? undefined : CLASSIC_STEP_KIND[step.role];
    return kind === undefined ? [] : [{ kind, line: step.line, text: step.text }];
  });
}

// On a front, a When of gestures says it plays none: what engages the screen only asks for no use case.
function asksAUseCase(operation: string | undefined, corpus: JudgedCorpus): boolean {
  return operation === 'ActorPerforms' || (!corpus.front && isActorsAct(operation));
}

// A tag naming a use case that does not fit is refused by check: the run stops, there is no step to complete.
function tagProblems(scenario: JudgedScenario): ScenarioProblem[] {
  return scenario.useCaseRefusal?.cause === 'missing' ? [{ kind: 'noUseCase', line: scenario.useCaseRefusal.line }] : [];
}

// One problem per scenario, at the act too many: the remedy moves the acts before the last into Givens. On a front, at
// the gestures beside a use case, wherever they stand: they are what the remedy rewrites.
function severalActsProblems(scenario: JudgedScenario, corpus: JudgedCorpus): ScenarioProblem[] {
  if (!playsSeveralActs(scenario, corpus)) return [];
  const second = gesturesBesideAUseCase(scenario, corpus) ?? actsOf(scenario, corpus)[1];
  return second?.line === undefined ? [{ kind: 'severalActs', line: scenario.line }] : [{ kind: 'severalActs', line: second.line, text: second.text }];
}

function problemsOfEveryWay(
  scenario: JudgedScenario,
  runs: Readonly<Record<string, JudgedRun>> | undefined,
  variants: Readonly<Record<string, readonly JudgedVariant[]>>,
): ScenarioProblem[] {
  const defaultWay = defaultWaysOf(scenario.gherkin ?? []);
  const found = playedWaysOf(scenario.key, variants).flatMap(({ key, variant }) => {
    const run = runs?.[key];
    return run === undefined ? [] : [{ way: variant?.way ?? defaultWay, passed: reachedItsChecks(run), problems: runProblems(scenario, run) }];
  });
  const distinct = [...new Map(found.flatMap((way) => way.problems).map((problem) => [identityOf(problem), problem])).values()];
  return distinct.map((problem) => {
    const ways = waysOfAPartialGap(found.map((way) => ({ way: way.way, passed: way.passed, shows: way.problems.some((other) => identityOf(other) === identityOf(problem)) })));
    return ways.length === 0 ? problem : { ...problem, ways };
  });
}

function identityOf(problem: ScenarioProblem): string {
  return JSON.stringify([problem.kind, problem.line, problem.text, problem.detail, problem.verb]);
}

function runProblems(scenario: JudgedScenario, run: JudgedRun | undefined): ScenarioProblem[] {
  if (run === undefined) return [];
  const whenLine = scenario.gherkin?.find((step) => step.role === 'action')?.line ?? scenario.line;
  const readAsState = writesReadAsStateOf(scenario.gherkin ?? [], run);
  return [
    ...unverifiedEffectsOf(run).map((effect): ScenarioProblem => {
      const advised = readAsState.find((advice) => advice.written === (effect.systemKey ?? effect.system));
      if (advised?.line === undefined) return { kind: 'unassertedEffect', line: whenLine, detail: effect.system };
      return { kind: 'unassertedEffect', line: advised.line, text: advised.step, detail: effect.system, verb: advised.verb, ...(advised.guessed ? { guessed: true as const } : {}) };
    }),
    ...(run.uncalledStubs ?? []).flatMap((stub) => posedProblems('uncalledMock', scenario, stub)),
    ...missedOutagesOf(run).flatMap((missed) => posedProblems('missedOutage', scenario, missed)),
    // No Given poses a call no mock answered: it is said at the scenario.
    ...unmockedQueriesOwedBy(run).map((operation): ScenarioProblem => ({ kind: 'unmockedQuery', line: scenario.line, detail: operation })),
    ...(run.earlyEmptiness ?? []).map((step): ScenarioProblem => ({ kind: 'earlyEmptiness', line: step.line, text: step.text, detail: step.text })),
  ];
}

/** A problem with what the scenario posed, at each step that posed it, else at the scenario. */
function posedProblems(kind: IncompletenessKind, scenario: JudgedScenario, posed: string): ScenarioProblem[] {
  // A whole system is posed through any of its operations.
  const posing = (scenario.gherkin ?? []).filter(
    (step) => step.role === 'context' && step.line !== undefined && (step.systems ?? []).some((system) => system.key === posed || system.key.startsWith(`${posed}:`)),
  );
  return posing.length === 0 ? [{ kind, line: scenario.line, detail: posed }] : posing.map((step) => ({ kind, line: step.line!, text: step.text, detail: posed }));
}

export function isTestGap(kind: string): boolean {
  return (INCOMPLETENESS_FAMILIES.testGaps as readonly string[]).includes(kind);
}

function countsOf(incomplete: readonly IncompleteScenario[]): Record<IncompletenessKind, number> {
  return Object.fromEntries(
    INCOMPLETENESS_KINDS.map((kind) => [kind, incomplete.filter(({ problems }) => problems.some((problem) => problem.kind === kind)).length]),
  ) as Record<IncompletenessKind, number>;
}

function placeOf({ feature, line }: StepPlace): string {
  return `${feature}:${line}`;
}

/** The scenarios whose unverified write a Then reads as it stands, as the Incomplete view finds them: the end of a run counts the same. */
export function scenariosReadingWritesAsState(incompleteness: Pick<Incompleteness, 'scenarios'>): number {
  return incompleteness.scenarios.filter((scenario) => scenario.problems.some((problem) => problem.kind === 'unassertedEffect' && problem.verb !== undefined)).length;
}
