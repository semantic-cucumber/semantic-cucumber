import fs from 'node:fs';
import path from 'node:path';
import { HistoryDirectory, trackFileName } from './history-directory';
import { jsonIn, storeIsNewer, unknownFieldsOf } from './store-format';

/** The stack of a run that named none; a run kept before the stacks were told apart stands for every stack. */
const ANY_STACK = '';
const STACKS = 'stacks';

/** What the store keeps of a project beside its measures: enough to list and group it without its code. */
export interface StoredProject {
  readonly id: string;
  readonly name: string;
  /** Copied from the project's `semantic-cucumber.json`, which stays the reference. */
  readonly application?: string;
  /** Where its code lives, as `git remote` says it. */
  readonly repository?: string;
  /**
   * Its folder below the root of that repository, empty at the root. With the repository, what will tell a project
   * from a namesake once a store is no longer keyed by name: kept from now on, so that a project known from a store
   * alone can be told too.
   */
  readonly pathInRepository?: string;
  /** The stack its configuration plays by default, which a machine without its clone cannot read. */
  readonly defaultStack?: string;
}

/** The last model and run of a track, as a run left them. */
export interface LatestRun {
  readonly model: string;
  readonly run: string;
  /** When the run was; read from the run file's date when the store did not keep it. */
  readonly at?: Date;
}

const MODEL = 'model.json';
const RUN = 'run.json';
/** The run's date, kept beside its files: a clone or a copy dates them when they came, and git keeps no date. */
const WHEN = 'at.json';

/**
 * The store: a folder per project — `project.json`, `history/<track>.jsonl`, `latest/<track>/` with the
 * last model and run of the track, `latest/<track>/stacks/<stack>/` with those of each stack —, laid out alike on the
 * machine and in a central repository, so that sharing is copying. Only the last model of a track and stack is kept:
 * those are the heavy files, and the history says the rest. A narrow stack keeps its own: it never replaces the run
 * of the default one, which the gauges read.
 */
// Every field of a description, or the compiler refuses: one left out would outlive the run that no longer says it.
const DESCRIPTION_FIELDS = Object.keys({ id: true, name: true, application: true, repository: true, pathInRepository: true, defaultStack: true } satisfies Record<keyof StoredProject, true>);

/** The store at `root`; none when a later version of the library wrote it. */
export function readableStore(root: string): ProjectStore | undefined {
  return storeIsNewer(root) ? undefined : new ProjectStore(root);
}

export class ProjectStore {
  readonly history: HistoryDirectory;
  private readonly projectsRoot: string;

  constructor(readonly root: string) {
    this.projectsRoot = path.join(root, 'projects');
    this.history = new HistoryDirectory(this.projectsRoot);
  }

  describe(project: StoredProject): void {
    const file = path.join(this.folderOf(project.id), 'project.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ ...project, ...unknownFieldsOf(jsonIn(file), DESCRIPTION_FIELDS) }, null, 2)}\n`);
  }

  /** The projects the store knows, each as it last described itself; a folder without a readable description is skipped. */
  projects(): StoredProject[] {
    if (!fs.existsSync(this.projectsRoot)) return [];
    return fs.readdirSync(this.projectsRoot).flatMap((id) => {
      try {
        const project = JSON.parse(fs.readFileSync(path.join(this.projectsRoot, id, 'project.json'), 'utf8')) as StoredProject;
        return typeof project.name === 'string' ? [{ ...project, id }] : [];
      } catch {
        return [];
      }
    });
  }

  /** Keeps a copy of the run a track just played on a stack, in place of the former one, with its date. */
  keepLatest(projectId: string, track: string, files: LatestRun, stack: string = ANY_STACK): void {
    const folder = this.latestFolder(projectId, track, stack);
    const at = files.at ?? fs.statSync(files.run).mtime;
    fs.mkdirSync(folder, { recursive: true });
    fs.copyFileSync(files.model, path.join(folder, MODEL));
    fs.copyFileSync(files.run, path.join(folder, RUN));
    fs.writeFileSync(path.join(folder, WHEN), `${JSON.stringify({ at: at.toISOString() })}\n`);
  }

  /** The last run kept for a track on a stack, dated; one kept before the stacks were told apart stands for it. */
  latest(projectId: string, track: string, stack: string = ANY_STACK): (LatestRun & { readonly at: Date }) | undefined {
    return keptIn(this.latestFolder(projectId, track, stack)) ?? keptIn(this.latestFolder(projectId, track, ANY_STACK));
  }

  /** The stacks a track keeps a run of, apart from the one that named none. */
  keptStacks(projectId: string, track: string): string[] {
    const folder = path.join(this.latestFolder(projectId, track, ANY_STACK), STACKS);
    return fs.existsSync(folder) ? fs.readdirSync(folder).map(decodeURIComponent).sort() : [];
  }

  /** The last run kept of any of a project's tracks, on a stack or on any, the most recent one; none before a first run. */
  latestOf(projectId: string, stack?: string): (LatestRun & { readonly at: Date }) | undefined {
    const folder = path.join(this.folderOf(projectId), 'latest');
    if (!fs.existsSync(folder)) return undefined;
    const kept = fs.readdirSync(folder).flatMap((track) => {
      const trackFolder = path.join(folder, track);
      const stacks = stack !== undefined ? [stack] : [ANY_STACK, ...this.keptStacksIn(trackFolder)];
      return stacks.flatMap((name) => {
        const latest = keptIn(stackFolderOf(trackFolder, name)) ?? (stack !== undefined ? keptIn(trackFolder) : undefined);
        return latest === undefined ? [] : [latest];
      });
    });
    return kept.sort((left, right) => right.at.getTime() - left.at.getTime())[0];
  }

  /** Where a project lies in the store: what names it where it has no clone. */
  folderOf(projectId: string): string {
    return path.join(this.projectsRoot, projectId);
  }

  private latestFolder(projectId: string, track: string, stack: string): string {
    return stackFolderOf(path.join(this.folderOf(projectId), 'latest', trackFileName(track)), stack);
  }

  private keptStacksIn(trackFolder: string): string[] {
    const folder = path.join(trackFolder, STACKS);
    return fs.existsSync(folder) ? fs.readdirSync(folder).map(decodeURIComponent) : [];
  }
}

function stackFolderOf(trackFolder: string, stack: string): string {
  return stack === ANY_STACK ? trackFolder : path.join(trackFolder, STACKS, encodeURIComponent(stack));
}

/** The run kept in a track's folder, dated by what the store kept of it — by its file, for a store from before. */
function keptIn(folder: string): (LatestRun & { readonly at: Date }) | undefined {
  const model = path.join(folder, MODEL);
  const run = path.join(folder, RUN);
  if (!fs.existsSync(model) || !fs.existsSync(run)) return undefined;
  return { model, run, at: keptDate(path.join(folder, WHEN)) ?? fs.statSync(run).mtime };
}

function keptDate(file: string): Date | undefined {
  try {
    const at = new Date((JSON.parse(fs.readFileSync(file, 'utf8')) as { at?: unknown }).at as string);
    return Number.isNaN(at.getTime()) ? undefined : at;
  } catch {
    return undefined;
  }
}

/** A project's folder in a store: its name made safe for a URL — never a path, which another machine would not share. */
export function storeIdOf(name: string): string {
  return name.replace(/^@/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
}
