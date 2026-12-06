import fs from 'node:fs';
import { frozenFilesBeside, readFrozenModel, type FrozenFiles } from '../../model/judgements/project/project-glance';
import { interruptionOf, playedScenariosOf, type Interruption, type PlayedGlimpse, type PlayedScenarios } from '../../model/judgements/project/run/played-scenarios';
import { runKey, type ScenarioRun } from '../../model/facts/run/execution';
import { trackOf } from './history-directory';
import { shownStackOf } from './trends/project-curves';
import { latestTrackOf } from './trends/project-history-view';
import { checkedOutBranchOf, knownBranchesOf } from './git-files';
import { orderBranches } from './branches/branch-order';
import { addressNameOf } from './branches/run-address';
import { rememberedForkOf } from './remembered-fork';
import { MAIN_TRACK, trackLine } from './trends/home-trends';
import type { ProjectSnapshot, SnapshotSource } from './trends/project-snapshot';
import { storeIdOf, type ProjectStore } from './project-store';
import { holdsAWholeRun, modelPlayedPart } from './whole-run';

/** The project whose runs a repository holds: its name names it in the store, its folder says its default stack. */
export interface RunsOwner {
  readonly name: string;
  readonly path: string;
  /** The stack it plays by default, as the store's description says it where no configuration can be read. */
  readonly defaultStack?: string;
}

const STORED_PROJECT = 'store:';

/** The run of every stack at once, which `run --stack all` leaves in the clone: a stack can never bear the name. */
export const ALL_STACKS = 'all';

/** Where a project the store knows, with no clone on this machine, is said to lie: a name, never a folder to read. */
export function storedProjectPath(projectId: string): string {
  return `${STORED_PROJECT}${projectId}`;
}

export function isStoredProjectPath(projectPath: string): boolean {
  return projectPath.startsWith(STORED_PROJECT);
}

/**
 * A project's runs, wherever they lie: its clone's last run files, the store's history of its complete runs and the
 * copy it keeps of the last of each branch and stack. The one place that knows where runs are and which one counts:
 * a page, a command or a curve asks it, never the files.
 */
export class RunRepository {
  private readonly id: string;

  constructor(
    private readonly project: RunsOwner,
    private readonly store: ProjectStore | undefined,
    private readonly clone: FrozenFiles | undefined,
  ) {
    this.id = storeIdOf(project.name);
  }

  /** Its complete runs, oldest first: all of them, or those of a stack, of a branch. */
  runs({ stack, track }: { readonly stack?: string; readonly track?: string } = {}): ProjectSnapshot[] {
    const tracks = track === undefined ? this.tracks() : [track];
    return tracks
      .flatMap((name) => this.store?.history.track(this.id, name) ?? [])
      .filter((run) => stack === undefined || run.stack === stack)
      .sort((left, right) => left.at.localeCompare(right.at));
  }

  /** The stacks it ran on, a run that named none apart. */
  stacks(): string[] {
    return [...new Set(this.runs().map((run) => run.stack).filter((stack) => stack !== ''))].sort();
  }

  tracks(): string[] {
    return [...(this.store?.history.tracks(this.id) ?? [])].sort();
  }

  /** The stack its pages show: the default one its configuration declares, else the last measured. */
  shownStack(): string {
    return this.project.defaultStack ?? shownStackOf(this.project.path, () => this.runs());
  }

  /** Where its pages look: the stack shown, and the branch shown on it; none before a first run there. */
  shown(): ShownCurve {
    const stack = this.shownStack();
    const track = this.shownTrack(stack);
    return track === undefined ? { stack } : { stack, track };
  }

  /** The curve its home draws, on the stack shown and the branch shown, from where that branch left main, to its run of reference. */
  curve(): ProjectSnapshot[] {
    const { stack, track } = this.shown();
    if (this.store === undefined || track === undefined) return [];
    return endsAtItsLastRun(trackLine(this.store.history, this.id, track, stack, this.departureOf(track)));
  }

  /** When a branch left main, as git tells it in the project's repository; none for main, or without a repository. */
  departureOf(track: string): string | undefined {
    const folder = this.repositoryFolder();
    return track === MAIN_TRACK || folder === undefined ? undefined : rememberedForkOf(folder, track, MAIN_TRACK);
  }

  /**
   * The branch its pages show on a stack: the one its repository has checked out, once a run of it is both kept and
   * in the history there; else, among those, the one last run. Points rebuilt from the code choose none, nor a copy
   * kept with no run in the history.
   */
  private shownTrack(stack: string): string | undefined {
    const store = this.store;
    if (store === undefined) return undefined;
    const lastRunOf = (track: string): string | undefined =>
      store.latest(this.id, track, stack) === undefined ? undefined : endsAtItsLastRun(store.history.track(this.id, track).filter((point) => point.stack === stack)).at(-1)?.at;
    const folder = this.repositoryFolder();
    const checkedOut = folder === undefined ? undefined : checkedOutBranchOf(folder);
    if (checkedOut !== undefined && lastRunOf(checkedOut) !== undefined) return checkedOut;
    const measured = store.history.tracks(this.id).flatMap((track) => {
      const at = lastRunOf(track);
      return at === undefined ? [] : [{ track, at }];
    });
    const latest = measured.sort((left, right) => right.at.localeCompare(left.at))[0]?.track;
    // A store from before the copies were kept has curves and none: its curve is still the branch last measured.
    return latest ?? (store.latestOf(this.id, stack) === undefined ? latestTrackOf(store.history, this.id, stack) : undefined);
  }

  /** The folder whose git repository it lives in; none for a project known from the store only, which has no folder here. */
  private repositoryFolder(): string | undefined {
    return this.project.path.startsWith(STORED_PROJECT) ? undefined : this.project.path;
  }

  /** The last complete run kept for a stack, the one shown by default, on the branch its curve draws. */
  kept(stack: string = this.shownStack()): FrozenFiles | undefined {
    if (this.store === undefined) return undefined;
    const track = this.shownTrack(stack);
    const latest = (track === undefined ? undefined : (this.allStacksRunOn(track, stack) ?? this.keptRunOf(track, stack))) ?? this.store.latestOf(this.id, stack);
    return latest === undefined ? undefined : { model: latest.model, run: latest.run, at: latest.at };
  }

  /** The stacks a run is kept on, whatever its branch; a run kept before the stacks were told apart names none. */
  keptStacks(): string[] {
    const store = this.store;
    if (store === undefined) return [];
    return [...new Set(this.tracks().flatMap((track) => store.keptStacks(this.id, track)))].sort();
  }

  /**
   * The run kept of each branch on a stack, in the order its pages show them: the branch checked out, run or not, the
   * lasting branches, then the others that ran on it. A lasting branch that ran on another stack only is shown without
   * a run; a branch its repository no longer knows is left out.
   */
  branchRuns(stack: string): BranchRuns {
    const folder = this.repositoryFolder();
    const current = folder === undefined ? undefined : checkedOutBranchOf(folder);
    const known = folder === undefined ? undefined : knownBranchesOf(folder);
    const ran = this.tracks().flatMap((track) => {
      const at = this.lastKeptAt(track);
      return at === undefined ? [] : [{ track, at: at.toISOString() }];
    });
    const order = orderBranches({ ran, ...(current !== undefined ? { current } : {}), ...(known !== undefined ? { known } : {}) });
    const branchRun = (track: string): BranchRun => {
      const run = this.keptRunOf(track, stack);
      const source = run === undefined ? undefined : endsAtItsLastRun(this.runs({ stack, track })).at(-1)?.source;
      const ranOnOtherStacks = this.store !== undefined && this.keptStacksOf(this.store, track).some((other) => other !== stack);
      return { track, current: track === current, ranOnOtherStacks, ...(run !== undefined ? { run } : {}), ...(source !== undefined ? { source } : {}) };
    };
    return { leading: order.leading.map(branchRun), others: order.others.map(branchRun).filter((branch) => branch.run !== undefined) };
  }

  /** Each branch and stack a run is kept for. */
  keptBranchStacks(): RunAddress[] {
    const store = this.store;
    if (store === undefined) return [];
    return this.tracks().flatMap((track) => this.keptStacksOf(store, track).map((stack) => ({ track, stack })));
  }

  /** The run kept for the branch and the stack an address names; none when none is kept. */
  keptByAddressNames(trackName: string, stackName: string): ChosenRun | undefined {
    const all = stackName === ALL_STACKS ? this.runOfAllStacks() : undefined;
    if (stackName === ALL_STACKS) return all !== undefined && addressNameOf(all.track) === trackName ? all : undefined;
    const track = this.tracks().find((candidate) => addressNameOf(candidate) === trackName);
    const store = this.store;
    const stack = track === undefined || store === undefined ? undefined : this.keptStacksOf(store, track).find((candidate) => (candidate === '' ? stackName === '' : addressNameOf(candidate) === stackName));
    const files = track === undefined || stack === undefined ? undefined : this.keptRunOf(track, stack);
    return files === undefined ? undefined : { track: track!, stack: stack!, files };
  }

  /**
   * The stacks a branch has a run for, as its tiles show them: a run kept before the stacks were told apart stands for
   * every stack. For a project that declares none, its run kept under no stack.
   */
  private keptStacksOf(store: ProjectStore, track: string): string[] {
    const named = this.keptStacks();
    if (named.length === 0) return store.latest(this.id, track) !== undefined ? [''] : [];
    return named.filter((stack) => this.keptRunOf(track, stack) !== undefined);
  }

  private keptRunOf(track: string, stack: string): KeptRun | undefined {
    const latest = this.store?.latest(this.id, track, stack);
    return latest === undefined ? undefined : { model: latest.model, run: latest.run, at: latest.at };
  }

  /**
   * The run of every stack of the branch checked out: the clone's last run, when it played the whole suite on several
   * stacks and no stack kept a copy since. The store keeps one copy per stack; only the clone's files hold them all.
   */
  runOfAllStacks(): ChosenRun | undefined {
    const folder = this.repositoryFolder();
    const track = folder === undefined ? undefined : checkedOutBranchOf(folder);
    if (this.clone === undefined || track === undefined) return undefined;
    const last = lastRunOf(this.clone);
    const stacks = stacksPlayedBy(this.clone.run);
    if (last === undefined || !last.whole || stacks.length < 2) return undefined;
    const newest = stacks.every((stack) => (this.store?.latest(this.id, track, stack)?.at.getTime() ?? 0) <= last.at.getTime());
    return newest ? { track, stack: ALL_STACKS, files: { ...this.clone, at: last.at } } : undefined;
  }

  /** The run of every stack, when it is the branch's and played that stack: the run of reference a stack's pages read. */
  private allStacksRunOn(track: string, stack: string): KeptRun | undefined {
    const all = this.runOfAllStacks();
    return all !== undefined && all.track === track && stacksPlayedBy(all.files.run).includes(stack) ? all.files : undefined;
  }

  /** When a branch last ran, on any stack; none when no run of it is kept. */
  private lastKeptAt(track: string): Date | undefined {
    const store = this.store;
    if (store === undefined) return undefined;
    const kept = [store.latest(this.id, track), ...store.keptStacks(this.id, track).map((stack) => store.latest(this.id, track, stack))];
    return kept.reduce<Date | undefined>((last, run) => (run !== undefined && (last === undefined || run.at > last) ? run.at : last), undefined);
  }

  /** The runs of a project whose clone writes its run file at `runFile`, its frozen model beside it. */
  static ofClone(project: RunsOwner, runFile: string | undefined, store: ProjectStore | undefined): RunRepository {
    const clone = runFile === undefined ? undefined : frozenFilesBeside(runFile, project.name);
    const present = clone !== undefined && (fs.existsSync(clone.model) || fs.existsSync(clone.run));
    return new RunRepository(project, store, present ? clone : undefined);
  }

  /** The runs of a project the store knows, with no clone here: a colleague's, fetched from the repository. */
  static stored(project: { readonly id: string; readonly name: string; readonly defaultStack?: string }, store: ProjectStore): RunRepository {
    return new RunRepository({ name: project.name, path: storedProjectPath(project.id), ...(project.defaultStack !== undefined ? { defaultStack: project.defaultStack } : {}) }, store, undefined);
  }

  /** The run of reference — the last complete one — and the partial one played since, if any. */
  reference(): ShownRuns {
    return shownRunsOf(this.clone, this.kept());
  }

  /** When its run of reference was played, else its partial one; none before a run. */
  referenceDate(): Date | undefined {
    return referenceDateOf(this.reference());
  }

  /** What the clone's last run played, when it played part of the suite: its report says so, whatever was kept since. */
  partialCloneRun(): PartialRun | undefined {
    const clone = this.clone === undefined ? undefined : lastRunOf(this.clone);
    return clone === undefined || clone.whole ? undefined : { files: clone.files, played: playedOf(clone.files), at: clone.at };
  }

  /** Keeps a complete run: its point in the history, and its files as the last of its branch and stack. */
  keep(run: ProjectSnapshot, files: FrozenFiles): void {
    if (this.store === undefined) return;
    this.store.history.record(this.id, run);
    this.store.keepLatest(this.id, trackOf(run), files, run.stack);
  }

}

/** A curve up to its last run: points rebuilt from the code after it measure no run the gauges could read. */
export function endsAtItsLastRun(snapshots: readonly ProjectSnapshot[]): ProjectSnapshot[] {
  let last = snapshots.length - 1;
  while (last >= 0 && snapshots[last]!.origin === 'analysis') last -= 1;
  return snapshots.slice(0, last + 1);
}

/** A run the store keeps, dated. */
export type KeptRun = FrozenFiles & { readonly at: Date };

/** A branch a project's pages show, and its run kept on the stack chosen, if any. */
export interface BranchRun {
  readonly track: string;
  /** Checked out in the project's repository. */
  readonly current: boolean;
  /** Keeps a run on another stack than the one chosen. */
  readonly ranOnOtherStacks: boolean;
  readonly run?: KeptRun;
  /** Where its run was played, as its point in the history says. */
  readonly source?: SnapshotSource;
}

export interface BranchRuns {
  readonly leading: readonly BranchRun[];
  readonly others: readonly BranchRun[];
}

/** A branch and a stack, as an address names them. */
export interface RunAddress {
  readonly track: string;
  readonly stack: string;
}

/** The run an address chose, by its branch and its stack. */
export interface ChosenRun {
  readonly track: string;
  readonly stack: string;
  readonly files: KeptRun;
}

/** The stack a project's pages show, and the branch shown on it. */
export interface ShownCurve {
  readonly stack: string;
  readonly track?: string;
}

/** A run that played part of the suite: its report can be opened, its figures stand for nothing but itself. */
export interface PartialRun {
  readonly files: FrozenFiles;
  readonly played: PlayedScenarios;
  /** Cucumber stopped the run before some scenarios: how many it started. */
  readonly interrupted?: Interruption;
  readonly at: Date;
}

/** The run a project's pages and gauges read, and the partial one played since, if any. */
export interface ShownRuns {
  readonly complete?: FrozenFiles;
  readonly partial?: PartialRun;
}

/**
 * The one answer to « which run of a project is the reference, and was a partial one played since? », from its clone's
 * last run and the last complete run the store keeps for the stack and the branch shown. Every complete run goes to
 * the store: the one kept is the reference, and the clone's last run is it when they share their date — a run on
 * another stack, or older, never replaces it. Without a store, the clone's files tell (`holdsAWholeRun`). The clone's
 * run is told as a partial one played since when it played part of the suite after the run of reference.
 */
export function shownRunsOf(clone: FrozenFiles | undefined, kept: FrozenFiles | undefined): ShownRuns {
  const last = clone === undefined ? undefined : lastRunOf(clone);
  if (last === undefined) return kept === undefined ? {} : { complete: kept };
  if (kept === undefined && last.suiteModelKept !== undefined) return { complete: last.suiteModelKept, partial: partialOf(last) };
  if (kept === undefined) return last.whole ? { complete: last.files } : { partial: partialOf(last) };
  if (kept.at?.getTime() === last.at.getTime()) return { complete: last.files };
  const since = !last.whole && (kept.at === undefined || last.at.getTime() > kept.at.getTime());
  return since ? { complete: kept, partial: partialOf(last) } : { complete: kept };
}

/** When the run of reference was played, else the partial one; none before a run. */
export function referenceDateOf({ complete, partial }: ShownRuns): Date | undefined {
  return complete === undefined ? partial?.at : (complete.at ?? modifiedAt(complete.run) ?? modifiedAt(complete.model));
}

/** A clone's last run, dated by its run file; whole unless its files say it played part of the suite. */
interface CloneRun {
  readonly files: FrozenFiles;
  readonly at: Date;
  readonly whole: boolean;
  /** The model of the whole suite a narrowed run kept beside its own run file: the last complete run, dated by it. */
  readonly suiteModelKept?: FrozenFiles;
}

// A model frozen with no run file beside it, or a run without its model, is all there is to read of the clone: whole.
function lastRunOf(clone: FrozenFiles): CloneRun | undefined {
  const at = modifiedAt(clone.run);
  if (at === undefined) return fs.existsSync(clone.model) ? { files: clone, at: fs.statSync(clone.model).mtime, whole: true } : undefined;
  if (!fs.existsSync(clone.model)) return { files: clone, at, whole: true };
  if (holdsAWholeRun(clone)) return { files: clone, at, whole: true };
  const modelAt = fs.statSync(clone.model).mtime;
  const kept = modelAt < at && playsTheWholeSuite(clone) ? { suiteModelKept: { ...clone, at: modelAt } } : {};
  return { files: clone, at, whole: false, ...kept };
}

function playsTheWholeSuite(files: FrozenFiles): boolean {
  return modelPlayedPart(files) === false;
}

function partialOf(run: CloneRun): PartialRun {
  const interrupted = interruptionOfTheRunOf(run.files);
  return { files: run.files, played: playedOf(run.files), ...(interrupted === undefined ? {} : { interrupted }), at: run.at };
}

/**
 * How many scenarios Cucumber started, when it stopped the run before some: read on its model, or on its run file when
 * the run kept the suite's model and wrote only that file.
 */
function interruptionOfTheRunOf(files: FrozenFiles): Interruption | undefined {
  const model = (readFrozenModel(files) ?? {}) as PlayedGlimpse;
  const runs = fs.statSync(files.run).mtimeMs > fs.statSync(files.model).mtimeMs ? runsOf(files.run) : undefined;
  if (runs === undefined) return interruptionOf(model);
  const byScenario = Object.fromEntries(runs.map((run) => [runKey(run as Pick<ScenarioRun, 'feature' | 'line' | 'scenario'>), run]));
  return interruptionOf({ ...model, execution: { byScenario } });
}

/** What a partial run played, against the suite: by its model, unless the run file came after it — a run that kept the suite's model. */
function playedOf(files: FrozenFiles): PlayedScenarios {
  const model = (readFrozenModel(files) ?? {}) as PlayedGlimpse;
  const total = model.scenarios?.length ?? 0;
  const byModel = playedScenariosOf(model);
  const runs = fs.statSync(files.run).mtimeMs > fs.statSync(files.model).mtimeMs ? runsOf(files.run) : undefined;
  if (runs === undefined) return byModel ?? { played: 0, total };
  return { played: new Set(runs.map((run) => `${String(run.feature)}:${String(run.line)}`)).size, total };
}

/** The stacks a run file played on; none for a run that named none. */
function stacksPlayedBy(runFile: string): string[] {
  return [...new Set((runsOf(runFile) ?? []).flatMap((run) => (typeof run.stack === 'string' && run.stack !== '' ? [run.stack] : [])))];
}

function runsOf(runFile: string): readonly { readonly feature?: unknown; readonly line?: unknown; readonly stack?: unknown }[] | undefined {
  try {
    const { runs } = JSON.parse(fs.readFileSync(runFile, 'utf8')) as { runs?: unknown };
    return Array.isArray(runs) ? (runs as { feature?: unknown; line?: unknown; stack?: unknown }[]) : undefined;
  } catch {
    return undefined;
  }
}

function modifiedAt(file: string): Date | undefined {
  return fs.existsSync(file) ? fs.statSync(file).mtime : undefined;
}
