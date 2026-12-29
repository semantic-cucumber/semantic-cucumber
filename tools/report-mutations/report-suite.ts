import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { withSequenceViews } from '../../packages/cucumber/src/model/sequence/sequence-views';
import type { Everywhere, ScenarioEverywhere } from './everywhere';
import { scenariosNotPassed, type ScenarioInReport } from './expectations';
import { cleanLeftovers, copyToTheRootForOneRun, featureFileOf, replaceForOneRun, twinForOneRun, writePairBeside } from './mutation-files';
import { serveProject, type PlayedProject, type ServedProject } from './served-project';
import { historyKeptBy } from './kept-history';
import type { ProjectSnapshot } from '../../packages/cucumber/src/workspace/history/trends/project-snapshot';
import type { Printed } from './printed-outputs';
import { MutationError, mutateInPlace, mutateIntoPair, type StepMutation } from './scenario-mutation';
import { staticModelOf } from './static-model';
import { writtenNameOf } from '../../packages/cucumber/src/vocabulary/steps/convention';
import { kindSweep, ROLE_OF_KEYWORD, stepSelector, type KindSweep, type StepKind, type StepSelector, type TypedMutation } from './step-kinds';
import { checkOf, integrationRootOf, playSuite, runConsoleOf, RunStoppedBeforeScenarios, type SuiteRun } from './suite-run';
// Registers the matchers the suites' tests use on what this module hands them.
import './report-matchers';

/** What the report page shows: its model, with the views the page draws from it. */
export type Shown = ReportModel;

export function shownOf(model: ReportModel): Shown {
  if (model.execution === null) return model;
  return { ...model, execution: withSequenceViews(model.execution, model.scenarios, model.apis, model.project) };
}

/** A mutant and its control as one run saw them. */
export interface MutantInRun {
  readonly mutant: ScenarioInReport | ScenarioEverywhere;
  readonly control: ScenarioInReport | ScenarioEverywhere;
}

/** The reports a play produced, each run kept: a subject asked to be seen on several. */
interface Plays {
  readonly asWritten: readonly Shown[];
  /** The suite as written, with the service instrumented: its reports carry the sequence diagrams. */
  readonly traced: readonly Shown[];
  readonly grouped: readonly Shown[];
  readonly alone: ReadonlyMap<string, readonly Shown[]>;
  readonly edited: ReadonlyMap<string, Shown | StoppedRun>;
  readonly histories: ReadonlyMap<string, HistoryKept>;
}

/** What a run that stopped before its scenarios printed. */
interface StoppedRun {
  readonly stopped: string;
}

/** Plays one run of the suite and returns its report; the containers in a real play, a fixture in a unit test. */
export type Player = (run: Pick<SuiteRun, 'targets' | 'traced' | 'keepsHistory'> & { readonly name: string; readonly stack?: string }) => ReportModel;

/** One run of a history played in turn: on a stack, the whole suite or one feature (from the integration folder). */
export interface HistoryRun {
  readonly stack: string;
  readonly feature?: string;
  /** A file of the integration folder changed for that run only: the suite as it stood before a commit. */
  readonly edited?: { readonly file: string; readonly replacements: readonly SourceReplacement[] };
}

/** What the runs of a history kept, read from their stores joined as a repository of results joins them. */
export type KeptHistory = (runNames: readonly string[]) => HistoryKept;

export interface HistoryKept {
  /** Every point the runs left in the history. */
  readonly snapshots: readonly ProjectSnapshot[];
  /** The curve the home of the project reads. */
  readonly homeLine: readonly ProjectSnapshot[];
  /** The store the points were joined into, and the reports of the last run: what a server shows the history from. */
  readonly store: string;
  readonly lastReports: string;
}

/** What a run of the suite printed besides its report, by the name of the run. */
export type PrintedOf = (runName: string) => Printed;

/** A scenario of the suite as written, read after the play. */
export class ScenarioHandle {
  runs = 1;
  tracedRun = false;
  readEverywhere = false;

  constructor(
    private readonly suite: ReportSuite,
    readonly scenario: string,
    private readonly edited?: EditedSuite,
  ) {}

  /** Judged on that many runs of the suite, and on each of them: a finding seen one run out of two is no finding. */
  notFlaky(runs: number): this {
    this.runs = runs;
    return this;
  }

  /** Read on a run of the service instrumented, for its sequence diagram. */
  traced(): this {
    this.tracedRun = true;
    return this;
  }

  /** Read on every output of the run that carries the expectation's fact, the page and what the run printed. */
  everywhere(): this {
    this.readEverywhere = true;
    return this;
  }

  inRuns(): readonly (ScenarioInReport | ScenarioEverywhere)[] {
    if (this.edited !== undefined) return [{ model: this.edited.report, scenario: this.scenario }];
    const plays = this.suite.played();
    const models = (this.tracedRun ? plays.traced : plays.asWritten).slice(0, this.runs);
    if (!this.readEverywhere) return models.map((model) => ({ model, scenario: this.scenario }));
    return models.map((model, index) => ({ model, scenario: this.scenario, printed: this.suite.printedBy(`as-written-${index + 1}`) }));
  }
}

/** A scenario altered in its Gherkin, read after the play next to its control, or alone against the suite as written. */
export class MutationHandle {
  readonly mutations: StepMutation[] = [];
  readonly typed: TypedMutation[] = [];
  playedAlone = false;
  /** The target a mutation played alone narrows its run to (from the integration folder); the whole suite when absent. */
  narrowedTarget: string | undefined;
  runs = 1;
  readEverywhere = false;
  meantToFail = false;
  /** What the analysis says of the step a sweep removed and of its scenario, to sort the mutants of a sweep. */
  swept: { readonly systems: readonly string[]; readonly triggeredByEvent: boolean } | undefined;

  constructor(
    private readonly suite: ReportSuite,
    readonly id: string,
    readonly scenario: string,
  ) {}

  get name(): string {
    return `${this.scenario} [mutant ${this.id}]`;
  }

  /** The text of the step removed, for a test named after it. */
  get removedStep(): string | undefined {
    const removed = this.mutations.find((mutation) => mutation.kind === 'without');
    return removed?.step;
  }

  /** Removes a step: `without('…')`, or `without.Then.SideEffect('…')`, whose expectation the kind implies. */
  get without(): StepSelector<this> {
    return stepSelector((step, kind) => this.mutated({ kind: 'without', step }, kind));
  }

  /** Adds a step, at the end of the setup or after the step named: `adding.Given.Fact('…')` writes the keyword. */
  get adding(): StepSelector<this> {
    return stepSelector((step, kind, place) => this.mutated({ kind: 'adding', step: kind === undefined ? step : `${kind.keyword} ${step}`, ...place }, kind));
  }

  replacing(step: string, by: string): this {
    this.mutations.push({ kind: 'replacing', step, by });
    return this;
  }

  /** Played in place, in a run of its own: what a figure of the whole report needs, the copies would count twice. */
  alone(): this {
    this.playedAlone = true;
    return this;
  }

  /** Played in place, in a run narrowed to `target` (`features/ordering/cancel-order.feature:12`): a run of part of the suite. */
  narrowedTo(target: string): this {
    this.playedAlone = true;
    this.narrowedTarget = target;
    return this;
  }

  notFlaky(runs: number): this {
    this.runs = runs;
    return this;
  }

  /** Read on every output of its run that carries the expectation's fact. */
  everywhere(): this {
    this.readEverywhere = true;
    return this;
  }

  /** Meant to stop before its end: judged on what the outputs say of a scenario that did not pass. */
  failing(): this {
    this.meantToFail = true;
    return this;
  }

  inRuns(): readonly MutantInRun[] {
    const plays = this.suite.played();
    if (this.playedAlone) {
      const control = plays.asWritten[0]!;
      return (plays.alone.get(this.id) ?? []).map((model, index) => ({
        mutant: this.subject(model, this.name, this.aloneRunName(index + 1)),
        control: this.subject(control, this.scenario, 'as-written-1'),
      }));
    }
    return plays.grouped.slice(0, this.runs).map((model, index) => ({
      mutant: this.subject(model, this.name, `grouped-${index + 1}`),
      control: this.subject(model, `${this.scenario} [control ${this.id}]`, `grouped-${index + 1}`),
    }));
  }

  private subject(model: Shown, scenario: string, runName: string): ScenarioInReport | ScenarioEverywhere {
    return this.readEverywhere ? { model, scenario, printed: this.suite.printedBy(runName) } : { model, scenario };
  }

  /** The report and the outputs of the first run of this mutation played alone. */
  get firstAloneRun(): { readonly model: Shown; readonly printed: Printed } {
    if (!this.playedAlone) throw new Error(`A run of its own is read on a mutation played alone: add .alone() to ${this.name}.`);
    return { model: this.inRuns()[0]!.mutant.model, printed: this.suite.printedBy(this.aloneRunName(1)) };
  }

  private aloneRunName(round: number): string {
    return `alone-${this.id}-${round}`;
  }

  /** How far a figure of the report moved with this mutation played alone; the same on every run, or an error. */
  change(read: (shown: Shown) => number): number {
    if (!this.playedAlone) throw new Error(`A change is measured on a mutation played alone: add .alone() to ${this.name}.`);
    const before = read(this.suite.played().asWritten[0]!);
    const changes = this.inRuns().map(({ mutant }) => read(mutant.model) - before);
    if (new Set(changes).size > 1) throw new Error(`The figure moved differently from one run to the next: ${changes.join(', ')}.`);
    return changes[0]!;
  }

  private mutated(mutation: StepMutation, kind: StepKind | undefined): this {
    this.mutations.push(mutation);
    if (kind !== undefined) this.typed.push({ ...mutation, stepKind: kind });
    return this;
  }
}

/** A text of a source file and what replaces it, for one run: `['.withCache({ url })', '']`. */
export type SourceReplacement = readonly [from: string, to: string];

/** A change of the suite's files for one run, from the integration folder; `restore` puts them back. */
export type SuiteChange = (integrationBase: string) => { restore(): void };

/**
 * The suite as written, played once with a file of its own changed: what no scenario shows, a declaration in
 * `semantics/`, or a feature twinned. The files come back as they were after the run.
 */
export class EditedSuite {
  constructor(
    private readonly suite: ReportSuite,
    readonly id: string,
    readonly file: string,
    readonly change: SuiteChange,
  ) {}

  get report(): Shown {
    const shown = this.play();
    if ('stopped' in shown) throw new Error(`The suite edited in ${this.file} stopped before its scenarios: ${shown.stopped}`);
    return shown;
  }

  /** What its run printed: the end of the run and `check`. */
  get printed(): Printed {
    return this.suite.printedBy(`edited-${this.id}`);
  }

  /** A scenario of this run, judged on it alone: `expect(edited.scenario('…')).toPass()`. */
  scenario(scenario: string): ScenarioHandle {
    return new ScenarioHandle(this.suite, scenario, this);
  }

  /** What the run printed when it stopped before its scenarios. */
  get stopped(): string {
    const shown = this.play();
    if (!('stopped' in shown)) throw new Error(`The suite edited in ${this.file} did not stop: it played its scenarios.`);
    return shown.stopped;
  }

  private play(): Shown | StoppedRun {
    const shown = this.suite.played().edited.get(this.id);
    if (shown === undefined) throw new Error(`The suite edited in ${this.file} was not played.`);
    return shown;
  }
}

/** The text with each replacement made; a text found nowhere, or twice, is an error rather than a run that proves nothing. */
export function editedText(text: string, replacements: readonly SourceReplacement[], file: string): string {
  return replacements.reduce((edited, [from, to]) => {
    const occurrences = edited.split(from).length - 1;
    if (occurrences !== 1) throw new Error(`"${from}" is found ${occurrences} times in ${file}, not once.`);
    return edited.replace(from, () => to);
  }, text);
}

export interface SweepResult {
  readonly mutants: readonly MutationHandle[];
  /** The steps of the kind that cannot be removed from their scenario alone, with why. */
  readonly leftOut: readonly string[];
}

/** The mutations of one service and the scenarios read as written, declared at collection, played in `beforeAll`. */
export class ReportSuite {
  private readonly mutants: MutationHandle[] = [];
  private readonly scenarios: ScenarioHandle[] = [];
  private readonly edits: EditedSuite[] = [];
  private plays: Plays | undefined;
  private readonly printed = new Map<string, Printed>();

  constructor(
    private readonly featuresFolder: string,
    private readonly player: Player,
    private readonly analysis: () => ReportModel,
    private readonly printedOf: PrintedOf = () => {
      throw new Error('This suite reads no printed output.');
    },
    private readonly serve: (runName: string) => Promise<ServedProject> = () => {
      throw new Error('This suite serves no project.');
    },
    private readonly keptHistory: KeptHistory = () => {
      throw new Error('This suite keeps no history.');
    },
  ) {}

  private readonly histories: { readonly id: string; readonly runs: readonly HistoryRun[] }[] = [];

  private serving: Promise<ServedProject> | undefined;

  /** Closes the server a test raised on the suite, if any. */
  async stopServing(): Promise<void> {
    (await this.serving)?.close();
  }

  mutate(scenario: string): MutationHandle {
    const handle = new MutationHandle(this, `m${this.mutants.length + 1}`, scenario);
    this.mutants.push(handle);
    return handle;
  }

  /** The suite played once with `file` (from the integration folder: `semantics/init.ts`) changed. */
  edited(file: string, replacements: readonly SourceReplacement[]): EditedSuite {
    return this.playedOnceWith(file, (integrationBase) => {
      const changed = path.join(integrationBase, file);
      return replaceForOneRun(changed, editedText(fs.readFileSync(changed, 'utf8'), replacements, file));
    });
  }

  /**
   * The suite played once with several files changed (from the integration folder): a hook in a steps file and the
   * feature it reads, or the configuration of Cucumber beside a step that fails. Every text is found before any file is
   * written, so that a replacement not found leaves the suite as it was.
   */
  editedTogether(edits: readonly { readonly file: string; readonly replacements: readonly SourceReplacement[] }[]): EditedSuite {
    return this.playedOnceWith(edits.map((each) => each.file).join(' + '), (integrationBase) => {
      const changes = edits.map(({ file, replacements }) => {
        const changed = path.join(integrationBase, file);
        return { changed, text: editedText(fs.readFileSync(changed, 'utf8'), replacements, file) };
      });
      const replaced = changes.map(({ changed, text }) => replaceForOneRun(changed, text));
      return {
        restore() {
          for (const each of replaced.reverse()) each.restore();
        },
      };
    });
  }

  /** The suite played once with a copy of `feature` under the same name in another folder: two files of one name. */
  twinned(feature: string): EditedSuite {
    const id = `twin-e${this.edits.length + 1}`;
    return this.playedOnceWith(feature, (integrationBase) => twinForOneRun(path.join(integrationBase, feature), id));
  }

  /** The suite played once with a copy of `feature` (`features/ordering/cancel-order.feature`) at the root of its features. */
  copiedToTheRoot(feature: string): EditedSuite {
    const id = `root-e${this.edits.length + 1}`;
    const featuresFolder = feature.split('/')[0]!;
    return this.playedOnceWith(feature, (integrationBase) => copyToTheRootForOneRun(path.join(integrationBase, feature), path.join(integrationBase, featuresFolder), id));
  }

  /** The suite played run after run as a CI job does, each keeping its point in a history of its own. */
  history(runs: readonly HistoryRun[]): { readonly kept: HistoryKept } {
    const id = `h${this.histories.length + 1}`;
    this.histories.push({ id, runs });
    const suite = this;
    return {
      get kept(): HistoryKept {
        const kept = suite.played().histories.get(id);
        if (kept === undefined) throw new Error(`The history ${id} was not played.`);
        return kept;
      },
    };
  }

  /** The project of the suite as written, as the report server shows it; closed by `cleanUp`. */
  served(): Promise<ServedProject> {
    this.serving ??= this.serve('as-written-1');
    return this.serving;
  }

  private playedOnceWith(file: string, change: SuiteChange): EditedSuite {
    const handle = new EditedSuite(this, `e${this.edits.length + 1}`, file, change);
    this.edits.push(handle);
    return handle;
  }

  scenario(scenario: string): ScenarioHandle {
    const handle = new ScenarioHandle(this, scenario);
    this.scenarios.push(handle);
    return handle;
  }

  /** One mutation per step of a kind in the suite: `sweep.without.Then.SideEffect()`. */
  get sweep(): { readonly without: KindSweep<SweepResult> } {
    return { without: kindSweep((kind) => this.sweepWithout(kind)) };
  }

  /** The report of the suite as written: anything it shows, read with a plain `expect`. */
  get report(): Shown {
    return this.played().asWritten[0]!;
  }

  /** The suite as written, read on the page and on what its run printed: `expect(suite.everywhere).toShowScore(…)`. */
  get everywhere(): Everywhere {
    return { report: this.report, printed: this.printedBy('as-written-1') };
  }

  /** Read once per run: `check` is a command of its own. */
  printedBy(runName: string): Printed {
    let known = this.printed.get(runName);
    if (known === undefined) {
      known = this.printedOf(runName);
      this.printed.set(runName, known);
    }
    return known;
  }

  /** Each run of the suite as written, when a subject asked for several. */
  get reports(): readonly Shown[] {
    return this.played().asWritten;
  }

  /** Plays what was declared, in as few runs as it allows; `beforeAll(() => suite.play(), …)`. */
  async play(): Promise<void> {
    cleanLeftovers(this.integrationBase);
    const grouped = this.mutants.filter((handle) => !handle.playedAlone);
    const alone = this.mutants.filter((handle) => handle.playedAlone);
    const asWrittenRuns = Math.max(1, ...this.scenarios.filter((handle) => !handle.tracedRun).map((handle) => handle.runs));
    const tracedRuns = Math.max(0, ...this.scenarios.filter((handle) => handle.tracedRun).map((handle) => handle.runs));
    const groupedRuns = grouped.length === 0 ? 0 : Math.max(...grouped.map((handle) => handle.runs));

    const asWrittenPlays = times(asWrittenRuns, (run) => this.playUnchanged(`as-written-${run}`, false));
    const tracedPlays = times(tracedRuns, (run) => this.playUnchanged(`traced-${run}`, true));
    requirePassedAsWritten([...asWrittenPlays, ...tracedPlays]);
    const asWritten = asWrittenPlays.map(({ model }) => model);
    const traced = tracedPlays.map(({ model }) => model);
    const groupedPlays = groupedRuns === 0 ? [] : this.playGrouped(grouped, groupedRuns);
    const alonePlays = new Map(alone.map((handle) => [handle.id, times(handle.runs, (run) => shownOf(this.playAlone(handle, run)))]));
    const editedPlays = new Map(this.edits.map((handle) => [handle.id, this.playEdited(handle)]));
    const histories = new Map(this.histories.map(({ id, runs }) => [id, this.playHistory(id, runs)]));
    this.plays = { asWritten, traced, grouped: groupedPlays, alone: alonePlays, edited: editedPlays, histories };
  }

  private playUnchanged(name: string, traced: boolean): NamedRun {
    return { name, model: shownOf(this.player({ name, targets: [], ...(traced ? { traced: true } : {}) })) };
  }

  played(): Plays {
    if (this.plays === undefined) throw new Error('The suite was not played: call `beforeAll(() => suite.play(), …)` before reading it.');
    return this.plays;
  }

  private playGrouped(handles: readonly MutationHandle[], runs: number): Shown[] {
    const written = handles.map((handle) => {
      const feature = featureFileOf(this.featuresFolder, handle.scenario);
      const pair = mutateIntoPair(fs.readFileSync(feature, 'utf8'), handle.scenario, handle.mutations, handle.id);
      return writePairBeside(feature, handle.id, pair.text);
    });
    try {
      return times(runs, (run) => shownOf(this.player({ name: `grouped-${run}`, targets: written })));
    } finally {
      for (const file of written) fs.rmSync(file, { force: true });
    }
  }

  private playHistory(id: string, runs: readonly HistoryRun[]): HistoryKept {
    const names = runs.map((run, index) => {
      const name = `history-${id}-${index + 1}`;
      const changed = run.edited === undefined ? undefined : path.join(this.integrationBase, run.edited.file);
      const replaced = changed === undefined ? undefined : replaceForOneRun(changed, editedText(fs.readFileSync(changed, 'utf8'), run.edited!.replacements, run.edited!.file));
      try {
        this.player({ name, targets: run.feature === undefined ? [] : [path.join(this.integrationBase, run.feature)], stack: run.stack, keepsHistory: true });
      } finally {
        replaced?.restore();
      }
      return name;
    });
    return this.keptHistory(names);
  }

  private playEdited(handle: EditedSuite): Shown | StoppedRun {
    const replaced = handle.change(this.integrationBase);
    try {
      return shownOf(this.player({ name: `edited-${handle.id}`, targets: [] }));
    } catch (error) {
      if (error instanceof RunStoppedBeforeScenarios) return { stopped: error.output };
      throw error;
    } finally {
      replaced.restore();
    }
  }

  /** The folder of `features/` and `semantics/`: a file left mutated by a killed play may sit in either. */
  private get integrationBase(): string {
    return path.dirname(this.featuresFolder);
  }

  private playAlone(handle: MutationHandle, run: number): ReportModel {
    const feature = featureFileOf(this.featuresFolder, handle.scenario);
    const replaced = replaceForOneRun(feature, mutateInPlace(fs.readFileSync(feature, 'utf8'), handle.scenario, handle.mutations, handle.id).text);
    try {
      return this.player({ name: `alone-${handle.id}-${run}`, targets: handle.narrowedTarget === undefined ? [] : [path.join(this.integrationBase, handle.narrowedTarget)] });
    } finally {
      replaced.restore();
    }
  }

  /**
   * The steps of the kind, read from the analysis. Left out: an absence asserted (removing it shows nothing), and
   * what cannot be removed from its scenario alone (a background's step, an outline, a step written twice).
   */
  private sweepWithout(kind: StepKind): SweepResult {
    const mutants: MutationHandle[] = [];
    const leftOut: string[] = [];
    for (const scenario of this.analysis().scenarios) {
      for (const step of scenario.gherkin) {
        if (step.operation !== kind.operation || step.role !== ROLE_OF_KEYWORD[kind.keyword]) continue;
        const systems = step.systems ?? [];
        if (systems.length > 0 && systems.every(isUnmeasured)) continue;
        const why = alsoAssertedBySibling(scenario.gherkin, step) ?? whyNotRemovable(this.featuresFolder, scenario.scenario, step.text);
        if (why !== undefined) {
          leftOut.push(`${scenario.scenario}: ${step.text} (${why})`);
          continue;
        }
        const byOperation = this.mutate(scenario.scenario).without[kind.keyword] as Readonly<Record<string, (text: string) => MutationHandle>>;
        const mutant = byOperation[writtenNameOf(kind.operation)]!(step.text);
        mutant.swept = {
          systems: systems.filter((system) => !isUnmeasured(system)).map((system) => system.key),
          triggeredByEvent: scenario.gherkin.some((other) => other.role === 'action' && other.operation === 'MessageReceived'),
        };
        mutants.push(mutant);
      }
    }
    return { mutants, leftOut };
  }
}

/**
 * A table asserted by two steps stays covered when one goes: the report sees no hole, and rightly so. So does a slice
 * whose whole table another step asserts, never the reverse. Only a step of the same role counts: a Given
 * that stubs the partner asserts nothing.
 */
function alsoAssertedBySibling(steps: ReportModel['scenarios'][number]['gherkin'], step: ReportModel['scenarios'][number]['gherkin'][number]): string | undefined {
  const measured = (step.systems ?? []).filter((system) => !isUnmeasured(system));
  const keys = new Set(measured.map((system) => system.key));
  const tables = new Set(measured.flatMap((system) => (system.table === undefined ? [] : [system.table])));
  const siblings = steps.filter((other) => other !== step && other.role === step.role);
  const assertsOneOf = (wanted: ReadonlySet<string>) =>
    siblings.find((other) => (other.systems ?? []).some((system) => !isUnmeasured(system) && wanted.has(system.key)));
  const same = assertsOneOf(keys);
  if (same !== undefined) return `"${same.text}" asserts the same system`;
  const whole = assertsOneOf(tables);
  return whole === undefined ? undefined : `"${whole.text}" asserts its whole table`;
}

function whyNotRemovable(featuresFolder: string, scenario: string, step: string): string | undefined {
  try {
    mutateIntoPair(fs.readFileSync(featureFileOf(featuresFolder, scenario), 'utf8'), scenario, [{ kind: 'without', step }], 'probe');
    return undefined;
  } catch (error) {
    if (error instanceof MutationError) return error.message.split('\n')[0];
    throw error;
  }
}

interface NamedRun {
  readonly name: string;
  readonly model: Shown;
}

/** Mutants fail on purpose: only the runs that change no file, as written and traced, must pass. */
function requirePassedAsWritten(runs: readonly NamedRun[]): void {
  const notPassed = runs.flatMap(({ name, model }) =>
    scenariosNotPassed(model).map(({ key, status, brokenStep }) => `"${key}" did not pass (${status}) in ${name}${brokenStep === undefined ? '' : `: ${brokenStep}`}`),
  );
  if (notPassed.length === 0) return;
  throw new Error(`A scenario of the suite as written must pass, before any mutant is judged:\n${notPassed.join('\n')}\nKeep the runs' play.log with REPORT_MUTATIONS_KEEP=1.`);
}

function times<T>(count: number, make: (run: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index + 1));
}

export interface SuiteOptions {
  /** A stack of the service (`mysql,kafka`); its default stack when absent. */
  readonly stack?: string;
  readonly allScenarios?: boolean;
}

/**
 * The report mutations of a service, its folder named from the repository root. The plays write their reports
 * under the system's temporary folder, one folder per run, which `cleanUp` removes.
 */
export function reportMutations(
  service: string,
  options: SuiteOptions = {},
): ReportSuite & { readonly asPlayed: PlayedProject; playNarrowedTo(feature: string): PlayedProject; pageOf(runName: string): string; reportsOf(runName: string): string; cleanUp(): Promise<void> } {
  // REPORT_MUTATIONS_STACK=all plays every suite on all its stacks; a suite written for one stack keeps it.
  const serviceFolder = path.resolve(service);
  const stack = stackOf(options, process.env, declaresStacks(serviceFolder));
  const integrationBase = path.join(serviceFolder, integrationRootOf(serviceFolder));
  const reportsRoot = path.join(os.tmpdir(), 'report-mutations', path.basename(serviceFolder));
  const project = (JSON.parse(fs.readFileSync(path.join(serviceFolder, 'package.json'), 'utf8')) as { name: string }).name;
  const player: Player = ({ name, targets, traced, keepsHistory, stack: ownStack }) =>
    playSuite({
      service: serviceFolder,
      integrationBase,
      reports: path.join(reportsRoot, name),
      targets,
      ...(traced === true ? { traced } : {}),
      ...(keepsHistory === true ? { keepsHistory } : {}),
      ...((ownStack ?? stack) === undefined ? {} : { stack: ownStack ?? stack }),
      ...(options.allScenarios === true ? { allScenarios: true } : {}),
    });

  let analysis: ReportModel | undefined;
  const printedOf: PrintedOf = (name) => {
    const reports = path.join(reportsRoot, name);
    return { runConsole: runConsoleOf(reports), check: checkOf(serviceFolder, reports) };
  };
  const serve = (name: string) => serveProject(serviceFolder, path.join(reportsRoot, name));
  const keptHistory: KeptHistory = (names) => historyKeptBy(names.map((name) => path.join(reportsRoot, name)), path.join(reportsRoot, `${names[0] ?? 'history'}-joined`), { path: serviceFolder, name: project });
  const suite = new ReportSuite(path.join(integrationBase, 'features'), player, () => (analysis ??= staticModelOf(integrationBase, project)), printedOf, serve, keptHistory);
  return Object.assign(suite, {
    /** The suite as written, once played: what a server joining several services reads. */
    asPlayed: { service: serviceFolder, reports: path.join(reportsRoot, 'as-written-1') },
    /** One run narrowed to `feature` (from the integration folder), played now, served as the partial run it is. */
    playNarrowedTo(feature: string): PlayedProject {
      player({ name: 'narrowed', targets: [path.join(integrationBase, feature)] });
      return { service: serviceFolder, reports: path.join(reportsRoot, 'narrowed'), partialRun: true };
    },
    /** The report page a run of the suite wrote, by the name of the run: `edited-e1`, `alone-m1-1`. */
    pageOf(runName: string): string {
      return fs.readFileSync(path.join(reportsRoot, runName, 'semantic-report.html'), 'utf8');
    },
    /** The folder a run of the suite wrote its reports in, by the name of the run: `traced-1`, `edited-e1`. */
    reportsOf(runName: string): string {
      return path.join(reportsRoot, runName);
    },
    /** Closes the server and removes the reports of the plays; `REPORT_MUTATIONS_KEEP=1` keeps them, to open the one of a failed expectation. */
    async cleanUp(): Promise<void> {
      await suite.stopServing();
      if (process.env.REPORT_MUTATIONS_KEEP === '1') return;
      fs.rmSync(reportsRoot, { recursive: true, force: true });
    },
  });
}

/** The stack a suite is played on: the one its file chose, else the one the environment imposes, else its default. */
export function stackOf(options: SuiteOptions, environment: NodeJS.ProcessEnv, declaresStacks = true): string | undefined {
  if (options.stack !== undefined) return options.stack;
  // A suite without stacks (the storefront, its back mocked in the browser) has nothing to choose from.
  if (!declaresStacks) return undefined;
  const imposed = environment['REPORT_MUTATIONS_STACK'];
  return imposed !== undefined && imposed !== '' ? imposed : undefined;
}

function declaresStacks(serviceFolder: string): boolean {
  const configuration = JSON.parse(fs.readFileSync(path.join(serviceFolder, 'semantic-cucumber.json'), 'utf8')) as { stacks?: unknown };
  return configuration.stacks !== undefined;
}

/** An absence, or a state a callback read: removing its step leaves nothing unasserted to see. */
function isUnmeasured(system: { readonly absent?: boolean; readonly mentioned?: boolean }): boolean {
  return system.absent === true || system.mentioned === true;
}
