import type { OutageReading, OutageState } from '../../../model/dependencies/dependency-outage';
import { usableRunConfig } from '../../../configuration/project/run-config';
import { ReportsLayout, MODEL_FILE_EXTENSION } from '../../../configuration/project/reports-layout';
import type { ProjectSources } from '../../../analysis/sources/project-sources';
import type { StartedBy } from '../../../model/scenario-start';
import type { WrittenStep } from '../../../model/written-keywords';
import type { SequenceStep } from '../../../model/sequence/diagram';
import type { SequenceView } from '../../../model/sequence/sequence-view';
import type { AnsweredAct } from '../../../model/facts/run/observed-run';
import { posixPath } from '../../../support/posix-path';
import { playedLineOf } from '../../../vocabulary/scenario-identity';
import type { ScenarioRunLine } from '../workspace/feature-steps';
import { reportModelOf } from '../../../model/facts/run/frozen-model';
import type { CaseProof } from '../../../model/judgements/project/cases/case-proof';
import type { ObservedScenario } from '../../../model/facts/run/observed-run';
import { playedScenariosOf, playedTheWholeSuite } from '../../../model/judgements/project/run/played-scenarios';
import { runEndOf, type EndedExecution } from '../../../model/judgements/project/run/stack-matrix';
import { scenariosWithOneActOf } from '../../../model/judgements/project/migration/scenarios-of-one-act';
import { executionsReadOf, scenarioStatusOf, type ExecutionsRead } from '../../../model/judgements/project/run/scenario-status';

export type ScopeReading = 'nominal' | 'forbiddenCovered' | 'possibleLeak' | 'isolated' | 'effectUnmeasured' | 'unjudgedSuccess';

/** A scenario of a run model (`<project>.model.json`), as far as an editor reads it; any field may lack in an older run. */
export interface RunScenario {
  readonly key: string;
  /** Its name, an outline's row with its values. */
  readonly scenario?: string;
  readonly feature: string;
  /** 1-based, its heading's for an outline row too: the row's own line is in its key, which `playedLineOf` reads. */
  readonly line: number;
  /** The descriptions of the use cases it plays. */
  readonly actions?: readonly string[];
  readonly triggerChoices?: readonly { readonly action: string; readonly trigger: string }[];
  /** Its acts in the order written, when it plays several. */
  readonly playedActs?: readonly string[];
  readonly startedBy?: StartedBy;
  readonly events?: readonly string[];
  readonly inputs?: readonly DeclaredUse[];
  readonly failures?: readonly { readonly system: string; readonly outage?: OutageState }[];
  readonly effects?: readonly DeclaredUse[];
  readonly stateChanges?: readonly DeclaredUse[];
  readonly absences?: readonly DeclaredUse[];
  readonly gherkin?: readonly (WrittenStep & { readonly semantic?: boolean })[];
  readonly outcomes?: readonly string[];
  readonly cases?: readonly string[];
  readonly scope?: { readonly relation: 'inScope' | 'outOfScope' | 'unjudged'; readonly reading?: ScopeReading };
}

/** A system a scenario declares it reads or writes. */
export interface DeclaredUse {
  readonly system: string;
  readonly family?: string;
  readonly label?: string;
  /** A state change's full key, `db:shipments.shipments.created`. */
  readonly key?: string;
  /** An effect's operation, `welcome` on `mail:outbox`. */
  readonly op?: string;
  readonly ops?: readonly string[];
  readonly unverifiedOrigin?: true;
  /** On an input: whether each of `ops` reads or writes. */
  readonly kinds?: Readonly<Record<string, 'query' | 'command'>>;
  /** On an input: the key a run names each of `ops` with, and those the scenario puts down. */
  readonly keys?: Readonly<Record<string, string>>;
  readonly downOps?: readonly string[];
}

export type EffectChange =
  | { readonly kind: 'entries'; readonly count: number }
  | { readonly kind: 'countChange'; readonly delta: number }
  | { readonly kind: 'contentChanged' }
  /** What a state read at present keeps now, a list counted: its value, not a change. */
  | { readonly kind: 'keptNow'; readonly count?: number }
  | { readonly kind: 'noLongerKept' }
  | { readonly kind: 'state'; readonly created: number; readonly updated: number; readonly removed: number }
  | { readonly kind: 'moved' };

/** What the run measured on a system: its key, how it changed, the payloads it captured. */
export interface MeasuredSystem {
  readonly system: string;
  readonly systemKey?: string;
  readonly systemName?: string;
  readonly change?: EffectChange;
  readonly samples?: readonly string[];
  /** On a consumed call: a command the act sent, an output. */
  readonly kind?: 'query' | 'command';
}

export interface RunExecution {
  readonly status?: string;
  readonly durationMs?: number;
  readonly uncalledStubs?: readonly string[];
  readonly outages?: OutageReading['outages'];
  readonly seededStates?: readonly MeasuredSystem[];
  readonly consumedQueries?: readonly MeasuredSystem[];
  readonly unmockedQueries?: readonly { readonly operation: string; readonly samples?: readonly string[] }[];
  readonly earlyEmptiness?: readonly { readonly line: number; readonly text: string }[];
  readonly observedEffects?: readonly MeasuredSystem[];
  readonly screenReads?: readonly MeasuredSystem[];
  readonly silentEffects?: readonly MeasuredSystem[];
  readonly receivedEvents?: readonly { readonly id: string; readonly samples?: readonly string[] }[];
  readonly requests?: readonly { readonly method: string; readonly path: string; readonly request?: string; readonly response?: string }[];
  readonly steps?: readonly { readonly text?: string; readonly status: string; readonly message?: string }[];
  /** The code each act got, in the order they ran. */
  readonly answeredActs?: readonly AnsweredAct[];
  /** The spans of an instrumented run, which the sequence's arrows point into. */
  readonly sequence?: { readonly steps: readonly SequenceStep[] };
  /** The sequence as the library projected it from those spans. */
  readonly sequenceView?: SequenceView;
  /** What each step touched, with `run --observe`. */
  readonly observed?: ObservedScenario;
}

/** One case of a use case's checklist, as the report counts it. */
export interface RunCase {
  readonly kind: string;
  /** One of the cases every endpoint of its access should cover. */
  readonly expected: boolean;
  readonly covered: boolean;
  /** False when it cannot happen here: a not found on a use case that names no resource. */
  readonly applies: boolean;
  readonly scenarios: number;
  readonly trigger?: string;
  readonly triggerRoutes?: readonly string[];
  readonly written?: boolean;
  readonly proof?: CaseProof;
  readonly notPlayedThrough?: readonly string[];
}

export interface RunAction {
  readonly name: string;
  readonly constant: string | null;
  readonly cases: readonly RunCase[];
}

export interface RunModel {
  /** Every scenario of the suite: the editor opens any, the Box of one of several acts giving way to them. */
  readonly scenarios: readonly RunScenario[];
  /** The scenarios of one act, those a use case's checklist reads; absent from a model judged before 2026-11-23. */
  readonly scenariosWithOneAct?: readonly RunScenario[];
  readonly actions?: readonly RunAction[];
  readonly execution?: EndedExecution & { readonly byScenario?: Readonly<Record<string, RunExecution>>; readonly variants?: ExecutionsRead['variants'] };
}

export interface FoundRun {
  readonly scenario: RunScenario;
  readonly execution?: RunExecution;
  /** The whole model it was read from. */
  readonly model: RunModel;
  /** When the run was played, in milliseconds. */
  readonly ranAt: number;
}

/** A found scenario's status over every way of doing it, as the report lists it: none when no run played it. */
export function scenarioStatusIn(found: FoundRun): string | undefined {
  return found.execution === undefined ? undefined : scenarioStatusOf(found.scenario.key, executionsReadOf(found.model.execution));
}

interface DatedModel {
  readonly model: RunModel;
  /** When the run was played, in milliseconds. */
  readonly ranAt: number;
}

export interface UseCaseChecklist {
  readonly action: RunAction;
  readonly scenarios: readonly RunScenario[];
  /** When the run it is read from was played, in milliseconds. */
  readonly ranAt: number;
}

/**
 * Every run model under the project's `reports/`, each scenario read from the newest one that played it: a run of one
 * stack, or of one scenario from the IDE, writes a model of its own, which must not hide what the full run played.
 */
export class RunModels {
  private readonly cache = new Map<string, { modified: number; model: RunModel | undefined }>();
  private newestFirst: DatedModel[] | undefined;

  constructor(
    private readonly reports: string,
    private readonly sources: ProjectSources,
    private readonly modifiedAt: (file: string) => number,
  ) {}

  invalidate(): void {
    this.newestFirst = undefined;
  }

  /** The newest model that played it; else the newest that knows it, a model analysing every scenario but playing only some. */
  find(played: PlayedScenario): FoundRun | undefined {
    let known: FoundRun | undefined;
    for (const { model, ranAt } of this.models()) {
      const scenario = scenarioPlayedAs(model.scenarios ?? [], played);
      if (scenario === undefined) continue;
      const execution = model.execution?.byScenario?.[scenario.key];
      if (execution !== undefined) return { scenario, execution, model, ranAt };
      known ??= { scenario, model, ranAt };
    }
    return known;
  }

  /**
   * A use case's checklist, the scenarios of its model and when its run was played, read from the last run of the whole
   * suite: a run of one scenario from the IDE counts the cases of that one alone, and an older run that played more
   * scenarios, since deleted, would be read for ever. Without a run of the whole suite — a stack that plays part of
   * it —, from the run that played the most scenarios.
   */
  checklistOf(constant: string, description: string): UseCaseChecklist | undefined {
    const read = this.lastRunOfTheSuite() ?? this.runThatPlayedTheMost();
    if (read === undefined) return undefined;
    const actions = read.model.actions ?? [];
    const action = actions.find((candidate) => candidate.constant === constant) ?? actions.find((candidate) => candidate.name === description);
    return action === undefined ? undefined : { action, scenarios: scenariosWithOneActOf(read.model), ranAt: read.ranAt };
  }

  private lastRunOfTheSuite(): DatedModel | undefined {
    return this.models().find(({ model }) => {
      const played = playedScenariosOf(model);
      return played !== undefined && played.played > 0 && playedTheWholeSuite(model);
    });
  }

  private runThatPlayedTheMost(): DatedModel | undefined {
    const played = ({ model }: DatedModel) => Object.keys(model.execution?.byScenario ?? {}).length;
    return this.models().reduce<DatedModel | undefined>((best, dated) => (best === undefined || played(dated) > played(best) ? dated : best), undefined);
  }

  private models(): DatedModel[] {
    this.newestFirst ??= this.sources
      .list(this.reports, (name) => name.endsWith(MODEL_FILE_EXTENSION))
      .flatMap((file) => {
        const modified = this.modifiedAt(file);
        const model = this.read(file, modified);
        // A model that holds no run says nothing of when: it is the analysis of the moment it was written.
        return model === undefined ? [] : [{ model, ranAt: runEndOf(model.execution) ?? modified }];
      })
      .sort((left, right) => right.ranAt - left.ranAt);
    return this.newestFirst;
  }

  private read(file: string, modified: number): RunModel | undefined {
    const cached = this.cache.get(file);
    if (cached?.modified === modified) return cached.model;
    const model = parseRunModel(this.sources.read(file), file);
    this.cache.set(file, { modified, model });
    return model;
  }
}

/** A scenario of a model, a run's or the analysis', as far as it is joined to the editor's. */
type JoinedScenario = Pick<RunScenario, 'key' | 'scenario' | 'feature' | 'line'>;

/** A line of a feature a run keys a scenario by, as a model is searched for it. */
export function playedScenarioOf(feature: string, run: ScenarioRunLine): PlayedScenario {
  return { feature, scenario: run.name, line: run.line + 1, homonyms: run.homonyms.map((line) => line + 1) };
}

/** A scenario of the editor, as a run model is searched for it. */
export interface PlayedScenario {
  /** From the project's root. */
  readonly feature: string;
  /** The name it runs under, an outline's row with its values. */
  readonly scenario: string;
  /** 1-based, the line a run keys it by. */
  readonly line: number;
  /** The 1-based lines of every scenario of its name in its feature, its own included. */
  readonly homonyms: readonly number[];
}

/**
 * The scenario of a model the editor's is, by its name in its feature: a line added or removed since the run moves it,
 * and a scenario renamed or added since has no run. Scenarios of one name, as many as the run played, are told apart
 * by their order, which lines added above them all do not change. One added or removed since leaves them all without
 * run: neither its order nor the nearest line tells which is which, and each guess gave a scenario the run of another.
 */
export function scenarioPlayedAs<Scenario extends JoinedScenario>(scenarios: readonly Scenario[], played: PlayedScenario): Scenario | undefined {
  const feature = posixPath(played.feature);
  const named = scenarios.filter((candidate) => candidate.feature === feature && candidate.scenario === played.scenario).sort((left, right) => playedLineOf(left) - playedLineOf(right));
  return named.length === played.homonyms.length ? named[played.homonyms.indexOf(played.line)] : undefined;
}

/** A run model, or nothing: a JSON file of another shape is not one, whatever its name. */
export function parseRunModel(text: string, file: string): RunModel | undefined {
  try {
    const value = reportModelOf(JSON.parse(text), file);
    if (typeof value !== 'object' || value === null || !Array.isArray((value as { scenarios?: unknown }).scenarios)) return undefined;
    return value as RunModel;
  } catch {
    return undefined;
  }
}

export const reportsOf = (projectRoot: string): string => ReportsLayout.ofSuite(projectRoot, usableRunConfig(projectRoot).reports).folder;
