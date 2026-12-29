import { machineIdIn } from '../../configuration/user/machine-identity';
import { runEndOf } from '../../model/judgements/project/run/stack-matrix';
import { LIBRARY_VERSION } from '../../support/library-version';
import path from 'node:path';
import { registryAllowed } from '../registry/registration';
import { isTemporaryFolder } from '../registry/temporary-folder';
import { userProjects, type ProjectsAccess } from '../registry/user-registry';
import { branchOf, gitRunner, type GitRun } from './git-run';
import type { CloneFiles } from '../../model/judgements/project/project-glance';
import { readableStore, type ProjectStore } from './project-store';
import { projectAtAnotherAddress } from '../registry/identity/copied-identity';
import { originOf } from '../registry/identity/project-origin';
import { identityIsUnknown } from '../registry/identity/declared-project';
import { projectIdOf, type NamedProjectFolder } from '../registry/identity/project-identity';
import { snapshotOf, type SnapshotModel, type SnapshotRevision, type Measurer } from './trends/project-snapshot';
import { ciBranch, ciMeasurer, ciStoreOf, runsUnderCi } from './ci-environment';
import { NewerStore, storeIsNewer } from './store-format';
import { descriptionOf, seedStore } from './store-seeding';
import { ProjectRegistry, type RegisteredProject } from '../registry/project-registry';
import { RunRepository } from './run-repository';

/** The machine's store, beside the project registry. None when a later version of the library wrote it. */
export function machineStore(access: ProjectsAccess = userProjects()): ProjectStore | undefined {
  const store = readableStore(machineStoreRoot(access));
  if (store === undefined) return undefined;
  seedStore(store, registeredProjects(access), gitRunner);
  return store;
}

export function machineStoreRoot(access: ProjectsAccess): string {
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

function registeredProjects(access: ProjectsAccess): readonly RegisteredProject[] {
  try {
    return new ProjectRegistry(access.file).list();
  } catch {
    return [];
  }
}

/** The commit checked out, its branch, and whether the tree has changes; all unknown outside a repository. */
export function revisionOf(run: GitRun): SnapshotRevision {
  const status = run(['status', '--porcelain']);
  return { ...commitCheckedOut(run), dirty: status !== null && status.trim() !== '' };
}

/** The commit and its branch without looking for changes, which reads every file of the repository. */
export function commitCheckedOut(run: GitRun): Omit<SnapshotRevision, 'dirty'> {
  const commit = run(['rev-parse', 'HEAD'])?.trim() || null;
  const subject = commit === null ? undefined : run(['log', '-1', '--format=%s'])?.trim() || undefined;
  return { commit, branch: branchOf(run), ...(subject !== undefined ? { subject } : {}) };
}

export interface CompletedRun {
  readonly project: NamedProjectFolder;
  readonly model: SnapshotModel;
  readonly stack: string;
  /** The tags the stack plays, when it plays part of the suite. */
  readonly stackTags?: string;
  /** The model the run froze, of which the store keeps a copy, and its run file, beside which a CI keeps its store. */
  readonly files: CloneFiles;
}

/** Why a run is not kept: a later version of the library wrote the store, it could not be written, the project's file does not give its id, or its id is that of a project at another address. */
export type RunNotKept = 'newer-store' | 'not-written' | 'unknown-identity' | 'other-address';

/** Where a run is kept: the store it goes to, the source it is said to come from, the branch git cannot tell. */
interface RunKeeping {
  readonly store: () => ProjectStore | undefined;
  /** Asked while the run is being kept: a machine that cannot keep its identity must not fail the run. */
  readonly measuredBy: () => Measurer;
  readonly branch?: string;
}

/**
 * Keeps a complete run: its snapshot, the last model of its track, the project as it describes itself. In
 * the machine's store, never with the registry turned off nor for a copy in a temporary folder, which the registry
 * leaves out too: kept, it would stand for a project that is gone and take the name of the next one. Under CI, whose machine is thrown away, in a store beside
 * the reports, for the job to keep as an artifact. Never fails the run: a store missing a point is worth
 * less than a run that failed. Answers why a run that was to be kept is not.
 */
export function recordRun(run: CompletedRun, access: ProjectsAccess = userProjects(), git: GitRun = gitRunner(run.project.path), now: Date = new Date()): RunNotKept | undefined {
  const keeping = keepingOf(run, access);
  if (keeping === undefined) return undefined;
  if (identityIsUnknown(run.project.path)) return 'unknown-identity';
  try {
    const store = keeping.store();
    if (store === undefined) return 'newer-store';
    const id = projectIdOf(run.project);
    const origin = originOf(git);
    if (projectAtAnotherAddress(store, run.project, () => origin) !== undefined) return 'other-address';
    const revision = revisionOf(git);
    const branch = revision.branch ?? keeping.branch ?? null;
    const snapshot = snapshotOf(run.model, { at: now, revision: { ...revision, branch }, played: { stack: run.stack, ...(run.stackTags !== undefined ? { tags: run.stackTags } : {}) }, measuredBy: keeping.measuredBy(), libraryVersion: LIBRARY_VERSION });
    // The point last: a write that fails before it leaves the history without the run, as the end of the run says.
    store.writing(id, () => {
      store.describe(descriptionOf(run.project, origin));
      new RunRepository(run.project, store, undefined).keep(snapshot, { model: run.files.model, at: endOf(run.model) ?? now });
    });
    return undefined;
  } catch (error) {
    // The store keeps what it had; the next run records again.
    return error instanceof NewerStore ? 'newer-store' : 'not-written';
  }
}

function endOf(model: SnapshotModel): Date | undefined {
  const endedAt = runEndOf(model.execution);
  return endedAt === undefined ? undefined : new Date(endedAt);
}

function keepingOf(run: CompletedRun, access: ProjectsAccess): RunKeeping | undefined {
  if (runsUnderCi(access.env)) {
    const branch = ciBranch(access.env);
    return { store: () => readableStore(ciStoreOf(path.dirname(run.files.run))), measuredBy: () => ciMeasurer(access.env), ...(branch !== undefined ? { branch } : {}) };
  }
  if (!registryAllowed(access.env) || isTemporaryFolder(run.project.path, access.temporaryRoots ?? [])) return undefined;
  return { store: () => machineStore(access), measuredBy: () => machineMeasurer(access) };
}

export function machineMeasurer({ file }: ProjectsAccess): Measurer {
  return { kind: 'local', id: machineIdIn(path.dirname(file)) };
}
