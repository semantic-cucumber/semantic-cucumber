import { LIBRARY_VERSION } from '../../support/library-version';
import os from 'node:os';
import path from 'node:path';
import { loadRunConfig } from '../../configuration/project/run-config';
import { resolveStack } from '../../configuration/project/run-stacks';
import { projectApplication } from '../registry/applications/project-application';
import { registryAllowed } from '../registry/registration';
import { isTemporaryFolder } from '../registry/temporary-folder';
import { userProjects, type ProjectsAccess } from '../registry/user-registry';
import { gitRunner, type GitRun } from './git-run';
import { readableStore, storeIdOf, type LatestRun, type ProjectStore } from './project-store';
import { snapshotOf, type SnapshotModel, type SnapshotRevision, type SnapshotSource } from './trends/project-snapshot';
import { ciBranch, ciSource, ciStoreOf, runsUnderCi, withoutCredentials } from './ci-environment';
import { storeIsNewer } from './store-format';
import { migrateHistories } from './store-migration';
import { registeredRunFile, seedStore, type SeededProject } from './store-seeding';
import { ProjectRegistry } from '../registry/project-registry';
import { RunRepository } from './run-repository';

/**
 * The machine's store, beside the project registry; the histories 077 kept elsewhere are moved into it
 * the first time it is opened. None when a later version of the library wrote it.
 */
export function machineStore(access: ProjectsAccess = userProjects()): ProjectStore | undefined {
  const home = path.dirname(access.file);
  const store = readableStore(machineStoreRoot(access));
  if (store === undefined) return undefined;
  migrateHistories(path.join(home, 'history'), store);
  seedStore(store, registeredProjects(access), (projectPath) => branchOf(gitRunner(projectPath)));
  return store;
}

function machineStoreRoot(access: ProjectsAccess): string {
  return path.join(path.dirname(access.file), 'store');
}

/**
 * Whether the runs of this machine are left out of its store, a later version of the library having written it: what
 * a command says when the runs it plays print where the user does not read. Never under CI nor with the registry
 * off, which keep nothing there.
 */
export function machineStoreIsNewer(access: ProjectsAccess = userProjects()): boolean {
  return !runsUnderCi(access.env) && registryAllowed(access.env) && storeIsNewer(machineStoreRoot(access));
}

function registeredProjects(access: ProjectsAccess): SeededProject[] {
  try {
    return new ProjectRegistry(access.file).list().map((project) => {
      const runFile = registeredRunFile(project);
      return { path: project.path, name: project.name, ...(project.model !== undefined ? { model: project.model } : {}), ...(runFile !== undefined ? { runFile } : {}) };
    });
  } catch {
    return [];
  }
}

/** The commit checked out, its branch, and whether the tree has changes; all unknown outside a repository. */
export function revisionOf(run: GitRun): SnapshotRevision {
  const commit = run(['rev-parse', 'HEAD'])?.trim() || null;
  const subject = commit === null ? undefined : run(['log', '-1', '--format=%s'])?.trim() || undefined;
  const status = run(['status', '--porcelain']);
  return { commit, branch: branchOf(run), ...(subject !== undefined ? { subject } : {}), dirty: status !== null && status.trim() !== '' };
}

/** The branch checked out; none on a detached HEAD or outside a repository. */
export function branchOf(run: GitRun): string | null {
  const branch = run(['rev-parse', '--abbrev-ref', 'HEAD'])?.trim() || null;
  return branch === 'HEAD' ? null : branch;
}

export interface CompletedRun {
  readonly project: { readonly path: string; readonly name: string };
  readonly model: SnapshotModel;
  readonly stack: string;
  /** The tags the stack plays, when it plays part of the suite. */
  readonly stackTags?: string;
  /** The model the run froze and its run file: the store keeps a copy of the last ones of the track. */
  readonly files: LatestRun;
}

/** Why a run is not kept: a later version of the library wrote the store. */
export type RunNotKept = 'newer-store';

/** Where a run is kept: the store it goes to, the source it is said to come from, the branch git cannot tell. */
interface RunKeeping {
  readonly store: () => ProjectStore | undefined;
  readonly source: SnapshotSource;
  readonly branch?: string;
}

/**
 * Keeps a complete run: its snapshot, the last model and run of its track, the project as it describes itself. In
 * the machine's store, never with the registry turned off nor for a copy in a temporary folder, which the registry
 * leaves out too: kept, it would stand for a project that is gone and take the name of the next one. Under CI, whose machine is thrown away, in a store beside
 * the reports, for the job to keep as an artifact. Never fails the run: a store missing a point is worth
 * less than a run that failed. Answers why a run that was to be kept is not.
 */
export function recordRun(run: CompletedRun, access: ProjectsAccess = userProjects(), git: GitRun = gitRunner(run.project.path), now: Date = new Date()): RunNotKept | undefined {
  const keeping = keepingOf(run, access);
  if (keeping === undefined) return undefined;
  try {
    const store = keeping.store();
    if (store === undefined) return 'newer-store';
    const id = storeIdOf(run.project.name);
    const revision = revisionOf(git);
    const branch = revision.branch ?? keeping.branch ?? null;
    const snapshot = snapshotOf(run.model, { at: now, revision: { ...revision, branch }, stack: run.stack, ...(run.stackTags !== undefined ? { stackTags: run.stackTags } : {}), source: keeping.source, library: LIBRARY_VERSION });
    new RunRepository(run.project, store, undefined).keep(snapshot, run.files);
    const application = projectApplication(run.project.path);
    const origin = git(['remote', 'get-url', 'origin'])?.trim();
    const repository = origin ? withoutCredentials(origin) : undefined;
    const pathInRepository = pathInRepositoryOf(git);
    const defaultStack = defaultStackOf(run.project.path);
    store.describe({ id, name: run.project.name, ...(application !== undefined ? { application } : {}), ...(repository !== undefined ? { repository } : {}), ...(pathInRepository !== undefined ? { pathInRepository } : {}), ...(defaultStack !== undefined ? { defaultStack } : {}) });
  } catch {
    // The store keeps what it had; the next run records again.
  }
  return undefined;
}

/** The project's folder below the root of its repository, empty at the root; none outside a repository. */
function pathInRepositoryOf(git: GitRun): string | undefined {
  return git(['rev-parse', '--show-prefix'])?.trim().replace(/\/$/, '');
}

function defaultStackOf(projectPath: string): string | undefined {
  try {
    return resolveStack(loadRunConfig(projectPath), undefined)?.label;
  } catch {
    return undefined;
  }
}

function keepingOf(run: CompletedRun, access: ProjectsAccess): RunKeeping | undefined {
  if (runsUnderCi(access.env)) {
    const branch = ciBranch(access.env);
    return { store: () => readableStore(ciStoreOf(path.dirname(run.files.run))), source: ciSource(access.env), ...(branch !== undefined ? { branch } : {}) };
  }
  if (!registryAllowed(access.env) || isTemporaryFolder(run.project.path, access.temporaryRoots ?? [])) return undefined;
  return { store: () => machineStore(access), source: { kind: 'local', name: os.hostname() } };
}
