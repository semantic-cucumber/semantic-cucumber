import fs from 'node:fs';
import { frozenFilesBeside, frozenRunDate, type CloneFiles, type FrozenFiles } from '../../model/judgements/project/project-glance';
import type { Interruption, PlayedScenarios } from '../../model/judgements/project/run/played-scenarios';
import { trackOf } from './history-directory';
import { shownStackOf } from './trends/project-curves';
import { latestTrackOf } from './trends/project-history-view';
import { checkedOutBranchOf, knownBranchesOf } from './git-files';
import { orderBranches } from './branches/branch-order';
import { namedInAddress } from './branches/run-address';
import type { KeptRun, KeptRuns } from './branches/kept-runs';
import { rememberedForkOf } from './remembered-fork';
import { MAIN_TRACK, trackLine } from './trends/home-trends';
import type { ProjectSnapshot, Measurer } from './trends/project-snapshot';
import { type ProjectStore } from './project-store';
import { isStoredProjectPath, projectIdOf, storedProjectPath, type NamedProjectFolder } from '../registry/identity/project-identity';
import { projectAtAnotherAddress } from '../registry/identity/copied-identity';
import { cloneRunOf, type CloneRun } from './clone-run';

/** The project whose runs a repository holds: its id names it in the store, its folder says its default stack. */
export interface RunsOwner extends NamedProjectFolder {
  /** The stack it plays by default, as the store's description says it where no configuration can be read. */
  readonly defaultStack?: string;
}

/** The run of every stack at once, which `run --stack all` leaves in the clone: a stack can never bear the name. */
export const ALL_STACKS = 'all';

/**
 * A project's runs, wherever they lie: its clone's last run files, the store's history of its complete runs and the
 * copy it keeps of the last of each branch and stack. The one place that knows where runs are and which one counts:
 * a page, a command or a curve asks it, never the files.
 */
export class RunRepository {
  private readonly id: string;
  private readKeptRuns: KeptRuns | undefined;

  constructor(
    private readonly project: RunsOwner,
    private readonly store: ProjectStore | undefined,
    private readonly clone: CloneFiles | undefined,
  ) {
    this.id = projectIdOf(project);
  }

  /** Its complete runs, oldest first: all of them, or those of a stack, of a branch. */
  runs({ stack, track }: { readonly stack?: string; readonly track?: string } = {}): ProjectSnapshot[] {
    const tracks = track === undefined ? this.tracks() : [track];
    return tracks
      .flatMap((name) => this.store?.history.track(this.id, name) ?? [])
      .filter((run) => stack === undefined || run.played.stack === stack)
      .sort((left, right) => left.at.localeCompare(right.at));
  }

  // One reading of the store's runs for as long as a page asks: each answers from the history of every branch.
  private keptRunsIn(store: ProjectStore): KeptRuns {
    return (this.readKeptRuns ??= store.keptRuns(this.id));
  }

  private keptRunOf(track: string, stack: string): DatedRun | undefined {
    return this.store === undefined ? undefined : this.keptRunsIn(this.store).latest(track, stack);
  }

  /** The stacks it ran on, a run that named none apart. */
  stacks(): string[] {
    return [...new Set(this.runs().map((run) => run.played.stack).filter((stack) => stack !== ''))].sort();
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
      this.keptRunsIn(store).latest(track, stack) === undefined ? undefined : endsAtItsLastRun(store.history.track(this.id, track).filter((point) => point.played.stack === stack)).at(-1)?.at;
    const folder = this.repositoryFolder();
    const checkedOut = folder === undefined ? undefined : checkedOutBranchOf(folder);
    if (checkedOut !== undefined && lastRunOf(checkedOut) !== undefined) return checkedOut;
    const measured = store.history.tracks(this.id).flatMap((track) => {
      const at = lastRunOf(track);
      return at === undefined ? [] : [{ track, at }];
    });
    const latest = measured.sort((left, right) => right.at.localeCompare(left.at))[0]?.track;
    // A store from before the copies were kept has curves and none: its curve is still the branch last measured.
    return latest ?? (this.keptRunsIn(store).mostRecent(stack) === undefined ? latestTrackOf(store.history, this.id, stack) : undefined);
  }

  /** The folder whose git repository it lives in; none for a project known from the store only, which has no folder here. */
  private repositoryFolder(): string | undefined {
    return isStoredProjectPath(this.project.path) ? undefined : this.project.path;
  }

  /** The last complete run kept for a stack, the one shown by default, on the branch its curve draws. */
  kept(stack: string = this.shownStack()): FrozenFiles | undefined {
    if (this.store === undefined) return undefined;
    const track = this.shownTrack(stack);
    return (track === undefined ? undefined : (this.allStacksRunOn(track, stack) ?? this.keptRunOf(track, stack))) ?? this.keptRunsIn(this.store).mostRecent(stack);
  }

  /** The stacks a run is kept on, whatever its branch; a run kept before the stacks were told apart names none. */
  keptStacks(): string[] {
    const store = this.store;
    if (store === undefined) return [];
    return [...new Set(this.tracks().flatMap((track) => this.keptRunsIn(store).stacks(track)))].sort();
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
      const measuredBy = run === undefined ? undefined : endsAtItsLastRun(this.runs({ stack, track })).at(-1)?.measuredBy;
      const ranOnOtherStacks = this.store !== undefined && this.keptStacksOf(this.store, track).some((other) => other !== stack);
      return { track, current: track === current, ranOnOtherStacks, ...(run !== undefined ? { run } : {}), ...(measuredBy !== undefined ? { measuredBy } : {}) };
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
    if (stackName === ALL_STACKS) return all !== undefined && namedInAddress(trackName, [all.track]) !== undefined ? all : undefined;
    const track = namedInAddress(trackName, this.tracks());
    const store = this.store;
    const stack = track === undefined || store === undefined ? undefined : this.stackNamed(stackName, this.keptStacksOf(store, track));
    const files = track === undefined || stack === undefined ? undefined : this.keptRunOf(track, stack);
    return files === undefined ? undefined : { track: track!, stack: stack!, files };
  }

  /**
   * The stacks a branch has a run for, as its tiles show them: a run kept before the stacks were told apart stands for
   * every stack. For a project that declares none, its run kept under no stack.
   */
  private keptStacksOf(store: ProjectStore, track: string): string[] {
    const named = this.keptStacks();
    if (named.length === 0) return this.keptRunsIn(store).latest(track) !== undefined ? [''] : [];
    return named.filter((stack) => this.keptRunOf(track, stack) !== undefined);
  }

  private stackNamed(name: string, stacks: readonly string[]): string | undefined {
    return name === '' ? stacks.find((stack) => stack === '') : namedInAddress(name, stacks.filter((stack) => stack !== ''));
  }

  /**
   * The run of every stack of the branch checked out: the clone's last run, when it played the whole suite on several
   * stacks and no stack kept a copy since. The store keeps one copy per stack; only the clone's files hold them all.
   */
  runOfAllStacks(): ChosenRun | undefined {
    const folder = this.repositoryFolder();
    const track = folder === undefined ? undefined : checkedOutBranchOf(folder);
    if (this.clone === undefined || track === undefined) return undefined;
    const last = cloneRunOf(this.clone);
    const at = last?.at;
    if (last === undefined || at === undefined || !last.whole || last.stacks.length < 2) return undefined;
    const newest = last.stacks.every((stack) => (this.keptRunOf(track, stack)?.at.getTime() ?? 0) <= at.getTime());
    return newest ? { track, stack: ALL_STACKS, files: { ...this.clone, at } } : undefined;
  }

  /** The run of every stack, when it is the branch's and played that stack: the run of reference a stack's pages read. */
  private allStacksRunOn(track: string, stack: string): DatedRun | undefined {
    const all = this.runOfAllStacks();
    return all !== undefined && this.clone !== undefined && all.track === track && cloneRunOf(this.clone)?.stacks.includes(stack) === true ? all.files : undefined;
  }

  /** When a branch last ran, on any stack; none when no run of it is kept. */
  private lastKeptAt(track: string): Date | undefined {
    const store = this.store;
    if (store === undefined) return undefined;
    const kept = [this.keptRunsIn(store).latest(track), ...this.keptRunsIn(store).stacks(track).map((stack) => this.keptRunsIn(store).latest(track, stack))];
    return kept.reduce<Date | undefined>((last, run) => (run !== undefined && (last === undefined || run.at > last) ? run.at : last), undefined);
  }

  /** The runs of a project whose clone writes its run file at `runFile`, its frozen model beside it. */
  static ofClone(project: RunsOwner, runFile: string | undefined, store: ProjectStore | undefined): RunRepository {
    const clone = runFile === undefined ? undefined : frozenFilesBeside(runFile, project.name);
    const present = clone !== undefined && (fs.existsSync(clone.model) || fs.existsSync(clone.run));
    const ownsItsHistory = store !== undefined && projectAtAnotherAddress(store, project) === undefined;
    return new RunRepository(project, ownsItsHistory ? store : undefined, present ? clone : undefined);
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
    const clone = this.clone === undefined ? undefined : cloneRunOf(this.clone);
    return clone?.at === undefined || clone.whole ? undefined : { files: clone.files, played: clone.played, at: clone.at };
  }

  /** Keeps a complete run: its point in the history, and its model as the last of its branch and stack. */
  keep(run: ProjectSnapshot, files: KeptRun): void {
    if (this.store === undefined) return;
    this.store.keepLatest(this.id, trackOf(run), files, run.played.stack);
    this.store.history.record(this.id, run);
  }

}

/** A curve up to its last run: points rebuilt from the code after it measure no run the gauges could read. */
export function endsAtItsLastRun(snapshots: readonly ProjectSnapshot[]): ProjectSnapshot[] {
  let last = snapshots.length - 1;
  while (last >= 0 && snapshots[last]!.origin === 'analysis') last -= 1;
  return snapshots.slice(0, last + 1);
}

/** A run dated: a store's, or a clone's of every stack. */
export type DatedRun = FrozenFiles & { readonly at: Date };

/** A branch a project's pages show, and its run kept on the stack chosen, if any. */
export interface BranchRun {
  readonly track: string;
  /** Checked out in the project's repository. */
  readonly current: boolean;
  /** Keeps a run on another stack than the one chosen. */
  readonly ranOnOtherStacks: boolean;
  readonly run?: DatedRun;
  /** Where its run was played, as its point in the history says. */
  readonly measuredBy?: Measurer;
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
  readonly files: DatedRun;
}

/** The stack a project's pages show, and the branch shown on it. */
export interface ShownCurve {
  readonly stack: string;
  readonly track?: string;
}

/** A run that played part of the suite: its report can be opened, its figures stand for nothing but itself. */
export interface PartialRun {
  readonly files: CloneFiles;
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
 * another stack, or older, never replaces it. Without a store, the clone's files tell (`cloneRunOf`). The clone's
 * run is told as a partial one played since when it played part of the suite after the run of reference.
 */
export function shownRunsOf(clone: CloneFiles | undefined, kept: FrozenFiles | undefined): ShownRuns {
  const last = clone === undefined ? undefined : cloneRunOf(clone);
  if (last?.at === undefined) return kept === undefined ? (last === undefined ? {} : { complete: last.files }) : { complete: kept };
  const partial = last.whole ? undefined : partialOf(last, last.at);
  if (kept === undefined) return { ...(partial === undefined ? { complete: last.files } : last.suiteModelKept === undefined ? {} : { complete: last.suiteModelKept }), ...(partial === undefined ? {} : { partial }) };
  // A run on several stacks ends with the last of them, which kept its own.
  if (kept.at?.getTime() === last.at.getTime() && last.stacks.length < 2) return { complete: last.files };
  const since = partial !== undefined && (kept.at === undefined || last.at.getTime() > kept.at.getTime());
  return since ? { complete: kept, partial } : { complete: kept };
}

/** When the run of reference was played, else the partial one; none before a run. */
export function referenceDateOf({ complete, partial }: ShownRuns): Date | undefined {
  return complete === undefined ? partial?.at : (complete.at ?? frozenRunDate(complete) ?? cloneDateOf(complete));
}

/** Of a run whose model is gone: what its run file says. */
function cloneDateOf({ model, run }: FrozenFiles): Date | undefined {
  return run === undefined ? undefined : cloneRunOf({ model, run })?.at;
}

function partialOf({ files, played, interrupted }: CloneRun, at: Date): PartialRun {
  return { files, played, ...(interrupted === undefined ? {} : { interrupted }), at };
}
