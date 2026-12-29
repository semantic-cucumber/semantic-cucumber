import { projectIdOf } from './identity/project-identity';
import { formerIdsOf } from './identity/former-ids';
import { clonesOf, entriesFrom, groupedByProject, isOfALaterFormat, REGISTRY_FORMAT, registryIn, type ProjectClones, type RegistryFile, type RegisteredProject } from './registry-file';
import fs from 'node:fs';
import { isLaunch, type ProjectLaunch } from './project-launch';
import { frontOfModel } from './applications/front-model';
import { holdingLock, type LockTiming } from '../../support/files/file-lock';
import { replaceFile } from '../../support/files/replaced-file';
import { jsonIn, unknownFieldsOf } from '../../support/files/kept-json';
import { numberIn } from '../../support/files/persisted-format';

export type { RegisteredProject };

/** What a run wrote; `partial` when whoever launched it narrowed it to part of the suite. */
export interface WrittenRunFiles {
  readonly at: Date;
  readonly report?: string;
  readonly model?: string;
  readonly partial?: boolean;
  /** Whether its model is a front's; absent when the model could not tell. */
  readonly front?: boolean;
}

/** One command played in a project; a `run` brings what it wrote. */
export interface ProjectUse {
  readonly path: string;
  readonly name: string;
  readonly at: Date;
  readonly run?: WrittenRunFiles;
  readonly launch?: ProjectLaunch;
}

const DEFAULT_TIMING: LockTiming = { waitMs: 2000, staleMs: 10_000 };

/** The registry of the user's projects, one JSON file shared by every process of the machine. */
export class ProjectRegistry {
  constructor(
    private readonly file: string,
    private readonly timing: LockTiming = DEFAULT_TIMING,
  ) {}

  /** Whether a later version of the library wrote the registry: this one then reads nothing of it and leaves it as it is. */
  isNewer(): boolean {
    return isOfALaterFormat(jsonIn(this.file));
  }

  /** The projects whose folder is there, the most recently used first. */
  list(): RegisteredProject[] {
    return this.mostRecentlyUsedFirst().filter(isInPlace);
  }

  /** The projects whose folder is not there, moved, deleted or on an unplugged disk: nothing tells which, so they are kept. */
  missing(): RegisteredProject[] {
    return this.mostRecentlyUsedFirst().filter((project) => !isInPlace(project));
  }

  /** Every project the registry holds, the most recently used first, those whose folders are all missing last. */
  byProject(): ProjectClones[] {
    return groupedByProject([...this.list(), ...this.missing()]);
  }

  /** Adds or refreshes a project. Read and written under a lock: two runs at once keep both entries. */
  record(use: ProjectUse): void {
    this.holdingLock(() => this.writeStored(withUse(this.readStored(), use)));
  }

  /** Takes a project out of the list, its folder untouched; answers what the registry held of it, to put back. */
  forget(projectPath: string): RegisteredProject | undefined {
    let forgotten: RegisteredProject | undefined;
    this.holdingLock(() => {
      const stored = this.readStored();
      forgotten = stored.find((project) => project.path === projectPath);
      if (forgotten !== undefined) this.writeStored(stored.filter((project) => project !== forgotten));
    });
    return forgotten;
  }

  /**
   * Tells each project whose model was never read whether it is a front, from the model its last run kept: once per
   * project, the answer kept, so the rail reads no model.
   */
  learnFronts(): void {
    if (!fs.existsSync(this.file)) return;
    this.holdingLock(() => {
      const stored = this.readStored();
      let learnt = false;
      const told = stored.map((project) => {
        if (project.front !== undefined || project.model === undefined) return project;
        const front = frontOfModel(project.model);
        if (front === undefined) return project;
        learnt = true;
        return { ...project, front };
      });
      if (learnt) this.writeStored(told);
    });
  }

  /**
   * The projects of a grouping the user refused, by their paths: it is not offered again. Kept on the machine, not in
   * a project's file: refusing answers a suggestion of the local screen, it declares nothing.
   */
  refuseGrouping(projectPaths: readonly string[]): void {
    this.holdingLock(() => {
      const refused = this.readRefusedGroupings();
      if (refused.some((grouping) => projectPaths.every((projectPath) => grouping.includes(projectPath)))) return;
      this.writeStored(this.readStored(), [...refused, [...new Set(projectPaths)]]);
    });
  }

  refusedGroupings(): (readonly string[])[] {
    return this.readRefusedGroupings();
  }

  /** Puts back a project forgotten by mistake, as it was; a later use of it since wins. */
  remember(project: RegisteredProject): void {
    this.holdingLock(() => {
      const stored = this.readStored();
      if (!stored.some((known) => known.path === project.path)) this.writeStored([...stored, project]);
    });
  }

  /** A person said what becomes of the runs a folder left under a former id: it is not asked again. `ownIds`, when they said both ids are its own. */
  forgetFormerId(projectPath: string, formerId: string, ownIds?: readonly string[]): void {
    this.holdingLock(() => {
      const told = this.readStored().map((project) => {
        if (project.path !== projectPath) return project;
        const { formerIds: _former, ...kept } = project;
        const formerIds = formerIdsOf(project).filter((id) => id !== formerId);
        return { ...kept, ...(formerIds.length === 0 ? {} : { formerIds }), ...(ownIds === undefined ? {} : { ownIds }), projectId: projectIdOf(project) };
      });
      this.writeStored(told);
    });
  }

  private mostRecentlyUsedFirst(): RegisteredProject[] {
    return this.readStored().sort((a, b) => b.lastUsed.localeCompare(a.lastUsed));
  }

  private readStored(): RegisteredProject[] {
    return clonesOf(this.readFile()).map(withReadableLaunch);
  }

  private readRefusedGroupings(): (readonly string[])[] {
    const refused = this.readFile()?.['refusedGroupings'];
    return Array.isArray(refused) ? refused.filter(isPathList) : [];
  }

  /** Absent, unreadable or of a later format: an empty registry — which the next record rewrites whole, but for the later one. */
  private readFile(): Record<string, unknown> | undefined {
    return registryIn(jsonIn(this.file));
  }

  private writeStored(projects: readonly RegisteredProject[], refusedGroupings: readonly (readonly string[])[] = this.readRefusedGroupings()): void {
    if (this.isNewer()) return;
    this.keepUnreadable();
    this.keepFormerFormat();
    const former = this.readFile();
    const added = unknownFieldsOf(former, ['format', 'projects', 'refusedGroupings']);
    const registry: RegistryFile = { ...added, format: REGISTRY_FORMAT, projects: entriesFrom(projects, former), ...(refusedGroupings.length === 0 ? {} : { refusedGroupings }) };
    replaceFile(this.file, `${JSON.stringify(registry, null, 2)}\n`);
  }

  private keepUnreadable(): void {
    if (!fs.existsSync(this.file) || jsonIn(this.file) !== undefined) return;
    fs.copyFileSync(this.file, `${this.file}.unreadable`);
  }

  /** The file as the first format left it, copied aside once: an earlier version of the library reads it no more. */
  private keepFormerFormat(): void {
    const copy = `${this.file}.v1`;
    const written = jsonIn(this.file);
    if (written === undefined || numberIn(written, 'format') === REGISTRY_FORMAT || fs.existsSync(copy)) return;
    fs.copyFileSync(this.file, copy, fs.constants.COPYFILE_EXCL);
  }

  private holdingLock(action: () => void): void {
    holdingLock(`${this.file}.lock`, this.timing, action);
  }
}

/**
 * The registry once a command was played: a run replaces what the former one wrote, any command dates the use. A
 * partial run — one scenario played from the IDE — does not replace the run the map and the home read, unless the
 * project had no run at all.
 */
export function withUse(projects: readonly RegisteredProject[], use: ProjectUse): RegisteredProject[] {
  const former = projects.find((project) => project.path === use.path);
  const written = use.run;
  const partial = written?.partial === true;
  const run = written === undefined || (partial && former?.lastRun !== undefined) ? keptRunOf(former) : recordedRunOf(written);
  const updated: RegisteredProject = {
    ...unknownFieldsOf(former, ENTRY_FIELDS),
    path: use.path,
    name: use.name,
    lastUsed: use.at.toISOString(),
    ...withoutUndefined({ ...run, front: frontOf(written, former), launch: use.launch ?? former?.launch, ...identityKeptOf(former) }),
  };
  return [...projects.filter((project) => project.path !== use.path), updated];
}

function identityKeptOf(former: RegisteredProject | undefined): Partial<RegisteredProject> {
  if (former?.projectId === undefined) return { ownIds: former?.ownIds };
  const formerIds = formerIdsOf(former);
  return { formerIds: formerIds.length === 0 ? undefined : formerIds, ownIds: former.ownIds, projectId: projectIdOf(former), shownName: former.shownName };
}

// Every field of an entry, or the compiler refuses: one left out would outlive the run that was to replace it.
const ENTRY_FIELDS = Object.keys({ path: true, name: true, lastUsed: true, lastRun: true, report: true, model: true, front: true, launch: true, formerIds: true, ownIds: true, projectId: true, shownName: true } satisfies Record<keyof RegisteredProject, true>);

/** What a project is does not change with a run that could not tell: the former word stands. */
function frontOf(written: WrittenRunFiles | undefined, former: RegisteredProject | undefined): boolean | undefined {
  return written?.front ?? former?.front;
}

function keptRunOf(former: RegisteredProject | undefined): Partial<RegisteredProject> {
  return { lastRun: former?.lastRun, report: former?.report, model: former?.model };
}

function recordedRunOf(written: WrittenRunFiles): Partial<RegisteredProject> {
  return { lastRun: written.at.toISOString(), report: written.report, model: written.model };
}

function isPathList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isInPlace(project: RegisteredProject): boolean {
  return fs.existsSync(project.path);
}

// A launch written by another version of the library may lack what this one replays it with: the project stays, without it.
function withReadableLaunch(project: RegisteredProject): RegisteredProject {
  if (project.launch === undefined || isLaunch(project.launch)) return project;
  const { launch: _unreadable, ...rest } = project;
  return rest;
}

function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Partial<T>;
}
