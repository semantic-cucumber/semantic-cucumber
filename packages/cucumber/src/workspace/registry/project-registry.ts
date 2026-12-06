import fs from 'node:fs';
import path from 'node:path';
import type { ProjectLaunch } from './project-launch';
import { frontOfModel } from './applications/front-model';
import { KNOWN_FORMAT, formatWrittenIn, jsonIn, unknownFieldsOf } from '../history/store-format';

/** A project the library served in, as the registry keeps it: where it is, nothing of what it tests. */
export interface RegisteredProject {
  /** What identifies it: two clones of one repository are two projects. */
  readonly path: string;
  readonly name: string;
  readonly lastUsed: string;
  readonly lastRun?: string;
  readonly report?: string;
  readonly model?: string;
  /**
   * It lists pages and serves no API: where the application's users come in, as its last model that told said. Absent
   * until a model was read: an entry of an older library, which `learnFronts` fills once.
   */
  readonly front?: boolean;
  /** How the last command launched it: what the server takes it back with after a restart. */
  readonly launch?: ProjectLaunch;
}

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

export interface RegistryTiming {
  /** How long a record waits for another process to release the registry. */
  readonly lockWaitMs: number;
  /** A lock older than this was left by a process that died holding it. */
  readonly staleLockMs: number;
}

const DEFAULT_TIMING: RegistryTiming = { lockWaitMs: 2000, staleLockMs: 10_000 };

/** The registry of the user's projects, one JSON file shared by every process of the machine. */
export class ProjectRegistry {
  constructor(
    private readonly file: string,
    private readonly timing: RegistryTiming = DEFAULT_TIMING,
  ) {}

  /** Whether a later version of the library wrote the registry: this one then reads nothing of it and leaves it as it is. */
  isNewer(): boolean {
    return formatWrittenIn(jsonIn(this.file)) > KNOWN_FORMAT;
  }

  /** The projects still on disk, the most recently used first: a moved or deleted one is gone. */
  list(): RegisteredProject[] {
    return existingProjects(this.readStored()).sort((a, b) => b.lastUsed.localeCompare(a.lastUsed));
  }

  /** Adds or refreshes a project. Read and written under a lock: two runs at once keep both entries. */
  record(use: ProjectUse): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.holdingLock(() => this.writeStored(withUse(existingProjects(this.readStored()), use)));
  }

  /** Takes a project out of the list, its folder untouched; answers what the registry held of it, to put back. */
  forget(projectPath: string): RegisteredProject | undefined {
    let forgotten: RegisteredProject | undefined;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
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
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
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
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.holdingLock(() => {
      const stored = this.readStored();
      if (!stored.some((known) => known.path === project.path)) this.writeStored([...stored, project]);
    });
  }

  private readStored(): RegisteredProject[] {
    const projects = this.readFile()?.['projects'];
    return Array.isArray(projects) ? projects.filter(isRegisteredProject).map(withReadableLaunch) : [];
  }

  private readRefusedGroupings(): (readonly string[])[] {
    const refused = this.readFile()?.['refusedGroupings'];
    return Array.isArray(refused) ? refused.filter(isPathList) : [];
  }

  /** Absent, unreadable or of a later format: an empty registry — which the next record rewrites whole, but for the later one. */
  private readFile(): Record<string, unknown> | undefined {
    const stored = jsonIn(this.file);
    return typeof stored === 'object' && stored !== null && formatWrittenIn(stored) <= KNOWN_FORMAT ? (stored as Record<string, unknown>) : undefined;
  }

  private writeStored(projects: readonly RegisteredProject[], refusedGroupings: readonly (readonly string[])[] = this.readRefusedGroupings()): void {
    if (this.isNewer()) return;
    const added = unknownFieldsOf(this.readFile(), ['projects', 'refusedGroupings']);
    // Renamed into place: a reader never sees a half-written file.
    const temporary = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify({ ...added, projects, ...(refusedGroupings.length === 0 ? {} : { refusedGroupings }) }, null, 2)}\n`);
    fs.renameSync(temporary, this.file);
  }

  private holdingLock(action: () => void): void {
    const lock = `${this.file}.lock`;
    const deadline = Date.now() + this.timing.lockWaitMs;
    for (;;) {
      try {
        fs.mkdirSync(lock);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        if (this.isStale(lock)) fs.rmSync(lock, { recursive: true, force: true });
        else if (Date.now() >= deadline) throw new Error(`The project registry stays locked: ${lock}`);
        else pause(20);
      }
    }
    try {
      action();
    } finally {
      fs.rmSync(lock, { recursive: true, force: true });
    }
  }

  private isStale(lock: string): boolean {
    try {
      return Date.now() - fs.statSync(lock).mtimeMs > this.timing.staleLockMs;
    } catch {
      // Released between the attempt and this look: not stale, the next attempt takes it.
      return false;
    }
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
    ...withoutUndefined({ ...run, front: frontOf(written, former), launch: use.launch ?? former?.launch }),
  };
  return [...projects.filter((project) => project.path !== use.path), updated];
}

// Every field of an entry, or the compiler refuses: one left out would outlive the run that was to replace it.
const ENTRY_FIELDS = Object.keys({ path: true, name: true, lastUsed: true, lastRun: true, report: true, model: true, front: true, launch: true } satisfies Record<keyof RegisteredProject, true>);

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

function existingProjects(projects: readonly RegisteredProject[]): RegisteredProject[] {
  return projects.filter((project) => fs.existsSync(project.path));
}

function isRegisteredProject(value: unknown): value is RegisteredProject {
  const candidate = value as Partial<RegisteredProject> | null;
  return typeof candidate?.path === 'string' && typeof candidate.name === 'string' && typeof candidate.lastUsed === 'string';
}

// A launch written by another version of the library may lack what this one replays it with: the project stays, without it.
function withReadableLaunch(project: RegisteredProject): RegisteredProject {
  if (project.launch === undefined || isLaunch(project.launch)) return project;
  const { launch: _unreadable, ...rest } = project;
  return rest;
}

function isLaunch(value: unknown): value is ProjectLaunch {
  const candidate = value as Partial<ProjectLaunch> | null;
  return (
    typeof candidate?.path === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.root === 'string' &&
    typeof candidate.runFile === 'string' &&
    typeof candidate.node === 'string' &&
    Array.isArray(candidate.runArguments) &&
    candidate.runArguments.every((argument) => typeof argument === 'string')
  );
}

function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Partial<T>;
}

/** Synchronous, as the whole record is: the CLI records once its command has returned. */
function pause(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}
