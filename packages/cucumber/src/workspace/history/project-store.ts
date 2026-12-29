import fs from 'node:fs';
import path from 'node:path';
import { replaceFile } from '../../support/files/replaced-file';
import { jsonIn, unknownFieldsOf } from '../../support/files/kept-json';
import { KeptRuns, type KeptRun } from './branches/kept-runs';
import { HistoryDirectory } from './history-directory';
import { originKept, type ProjectOrigin } from '../registry/identity/project-origin';
import { LOCK_FILE } from './project-lock';
import { storeIsNewer, writingInStore } from './store-format';

/** What the store keeps of a project beside its measures: enough to list and group it without its code. */
export interface StoredProject extends ProjectOrigin {
  readonly id: string;
  readonly name: string;
  /** Copied from the project's `semantic-cucumber.json`, which stays the reference. */
  readonly application?: string;
  readonly packageName?: string;
  /** The stack its configuration plays by default, which a machine without its clone cannot read. */
  readonly defaultStack?: string;
}

/**
 * The store: a folder per project — `project.json`, `history/<track>.jsonl`, `latest/<track>/` with the
 * last model of the track and when it ran, `latest/<track>/stacks/<stack>/` with those of each stack —, laid out alike on the
 * machine and in a central repository, so that sharing is copying. Only the last model of a track and stack is kept:
 * those are the heavy files, and the history says the rest. A narrow stack keeps its own: it never replaces the run
 * of the default one, which the gauges read.
 */
// Every field of a description, or the compiler refuses: one left out would outlive the run that no longer says it.
const DESCRIPTION_FIELDS = Object.keys({ id: true, name: true, application: true, packageName: true, roots: true, repository: true, formerAddresses: true, pathInRepository: true, formerFolders: true, defaultStack: true } satisfies Record<keyof StoredProject, true>);

/** The store at `root`; none when a later version of the library wrote it. */
export function readableStore(root: string): ProjectStore | undefined {
  return storeIsNewer(root) ? undefined : new ProjectStore(root);
}

const DESCRIPTION_FILE = 'project.json';

export class ProjectStore {
  readonly history: HistoryDirectory;
  private readonly projectsRoot: string;

  constructor(readonly root: string) {
    this.projectsRoot = path.join(root, 'projects');
    this.history = new HistoryDirectory(this.projectsRoot, (folder, write) => writingInStore(root, folder, write));
  }

  describe(project: StoredProject): void {
    const folder = this.folderOf(project.id);
    const file = path.join(folder, DESCRIPTION_FILE);
    this.writing(project.id, () => {
      const former = (jsonIn(file) ?? {}) as Partial<StoredProject>;
      const { roots: _roots, repository: _repository, formerAddresses: _addresses, pathInRepository: _path, formerFolders: _folders, ...described } = project;
      replaceFile(file, `${JSON.stringify({ ...described, ...originKept(originIn(former), originIn(project)), ...unknownFieldsOf(former, DESCRIPTION_FIELDS) }, null, 2)}\n`);
    });
  }

  described(id: string): StoredProject | undefined {
    const project = jsonIn(path.join(this.folderOf(id), DESCRIPTION_FILE)) as Partial<StoredProject> | undefined;
    return typeof project?.name === 'string' ? { ...project, name: project.name, id } : undefined;
  }

  /** The projects the store knows, each as it last described itself; a folder without a readable description is skipped. */
  projects(): StoredProject[] {
    if (!fs.existsSync(this.projectsRoot)) return [];
    return fs.readdirSync(this.projectsRoot).flatMap((id) => {
      try {
        const project = JSON.parse(fs.readFileSync(path.join(this.projectsRoot, id, DESCRIPTION_FILE), 'utf8')) as StoredProject;
        return typeof project.name === 'string' ? [{ ...project, id }] : [];
      } catch {
        return [];
      }
    });
  }

  /** Keeps a copy of the run a track just played on a stack, in place of the former one. */
  keepLatest(projectId: string, track: string, files: KeptRun, stack?: string): void {
    this.writing(projectId, () => this.keptRuns(projectId).keep(track, files, stack));
  }

  dropLatest(projectId: string, track: string, stack: string): void {
    this.writing(projectId, () => this.keptRuns(projectId).drop(track, stack));
  }

  /** The last run kept of each branch and stack of a project. */
  keptRuns(projectId: string): KeptRuns {
    return new KeptRuns(this.folderOf(projectId), projectId, this.history);
  }

  latest(projectId: string, track: string, stack?: string): KeptRun | undefined {
    return this.keptRuns(projectId).latest(track, stack);
  }

  /** Whether two ids name one folder: macOS and Windows take two cases of a name for one. */
  shareAFolder(one: string, other: string): boolean {
    const [first, second] = [this.folderOf(one), this.folderOf(other)];
    return fs.existsSync(first) && fs.existsSync(second) && fs.realpathSync.native(first) === fs.realpathSync.native(second);
  }

  /** Makes an origin a project's own, as a person said: what comes from there joins its history. */
  acceptOrigin(projectId: string, { roots = [], repository, formerAddresses = [], pathInRepository, formerFolders = [] }: ProjectOrigin): void {
    const project = this.described(projectId);
    if (project === undefined) return;
    const addresses = [...(project.formerAddresses ?? []), ...formerAddresses, ...(repository === undefined ? [] : [repository])];
    const known = [...(project.roots ?? []), ...roots];
    const folders = [...(project.formerFolders ?? []), ...formerFolders, ...(pathInRepository === undefined ? [] : [pathInRepository])];
    this.describe({ ...project, ...(addresses.length === 0 ? {} : { formerAddresses: addresses }), ...(known.length === 0 ? {} : { roots: known }), ...(folders.length === 0 ? {} : { formerFolders: folders }) });
  }

  /**
   * Deletes what the store keeps of a project, unless `mayDelete`, asked while no other process writes there, refuses.
   * Its description goes last: interrupted, the project is still known.
   */
  deleteProject(projectId: string, mayDelete: () => boolean): boolean {
    const folder = this.folderOf(projectId);
    if (path.dirname(folder) !== this.projectsRoot || path.basename(folder) !== projectId) throw new Error(`${projectId} names no project of the store`);
    const deleted = this.writing(projectId, () => {
      if (!mayDelete()) return false;
      const kept = fs.readdirSync(folder).filter((entry) => entry !== LOCK_FILE && entry !== DESCRIPTION_FILE);
      for (const entry of [...kept, DESCRIPTION_FILE]) fs.rmSync(path.join(folder, entry), { recursive: true, force: true });
      return true;
    });
    if (deleted && fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
    return deleted;
  }

  /** Where a project lies in the store: what names it where it has no clone. */
  folderOf(projectId: string): string {
    return path.join(this.projectsRoot, projectId);
  }

  /** Writes of a project that go together: no other process sees or writes anything between them. */
  writing<Result>(projectId: string, write: () => Result): Result {
    return writingInStore(this.root, this.folderOf(projectId), write);
  }
}

function originIn({ roots, repository, formerAddresses, pathInRepository, formerFolders }: ProjectOrigin): ProjectOrigin {
  return { ...(formerFolders === undefined ? {} : { formerFolders }), ...(roots === undefined ? {} : { roots }), ...(repository === undefined ? {} : { repository }), ...(formerAddresses === undefined ? {} : { formerAddresses }), ...(pathInRepository === undefined ? {} : { pathInRepository }) };
}

/** A project's folder in a store: its name made safe for a URL — never a path, which another machine would not share. */
export function storeIdOf(name: string): string {
  const safe = name.replace(/^@/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return /^\.*$/.test(safe) ? 'project' : safe;
}
