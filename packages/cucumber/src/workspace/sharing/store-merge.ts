import type { ProjectSnapshot } from '../history/trends/project-snapshot';
import type { ProjectStore, StoredProject } from '../history/project-store';
import { addsAPlace, shareAPlace } from '../registry/identity/project-origin';
import { HubRefused } from './hub-refused';

/**
 * Brings a project of one store into another: its description, every snapshot the other lacks — a line
 * already there, or a more recent measure of the same commit, is not replaced —, and the last run of each track and stack where
 * it is more recent than the one kept. Two machines publishing the same project add up, neither erases the other.
 * Answers how many snapshots came in.
 */
export function mergeProject(from: ProjectStore, into: ProjectStore, projectId: string): number {
  bringDescription(from, into, projectId);
  return bringRuns({ store: from, id: projectId }, { store: into, id: projectId });
}

interface ProjectInStore {
  readonly store: ProjectStore;
  readonly id: string;
}

/** Brings the runs of a project to another, whichever store and id they are kept under; answers how many snapshots came in. */
export function bringRuns(from: ProjectInStore, into: ProjectInStore): number {
  let added = 0;
  for (const track of from.store.history.tracks(from.id)) {
    const present = new Set(into.store.history.track(into.id, track).map(snapshotIdentity));
    // A line already there as it is stays as it is: a snapshot of a modified tree, which a machine keeps beside the
    // others, would otherwise come again at each publication.
    added += into.store.history.bring(into.id, from.store.history.lines(from.id, track).filter(({ snapshot }) => !present.has(snapshotIdentity(snapshot))));
  }
  for (const track of from.store.keptRuns(from.id).tracks()) bringLatest(from, into, track);
  return added;
}

/** Brings every run of a project under another id of the same store, and refuses to end while one is missing: the former one is deleted next. */
export function bringEveryRun(store: ProjectStore, from: string, into: string): void {
  bringRuns({ store, id: from }, { store, id: into });
  const brought = new Set(store.history.tracks(into).flatMap((track) => store.history.track(into, track).map(measuredCommit)));
  const missing = store.history.tracks(from).flatMap((track) => store.history.track(from, track)).filter((snapshot) => !brought.has(measuredCommit(snapshot)));
  if (missing.length > 0) throw new Error(`${missing.length} runs of ${from} did not reach ${into}`);
}

// A later measure of one commit on one stack takes the place of a former one, as it does within a project.
function measuredCommit({ at, revision, played }: ProjectSnapshot): string {
  return JSON.stringify([revision.commit ?? at, played.stack]);
}

/** Moves the runs chosen, each with the report kept of its branch and stack when that report is its own. */
export function bringSomeRuns(store: ProjectStore, from: string, into: string, chosen: readonly ProjectSnapshot[]): void {
  const identities = new Set(chosen.map(snapshotIdentity));
  const isChosen = (snapshot: ProjectSnapshot): boolean => identities.has(snapshotIdentity(snapshot));
  for (const track of store.history.tracks(from)) {
    const lines = store.history.lines(from, track);
    store.history.bring(into, lines.filter(({ snapshot }) => isChosen(snapshot)));
    for (const stack of new Set(lines.map(({ snapshot }) => snapshot.played.stack))) {
      const last = lines.filter(({ snapshot }) => snapshot.played.stack === stack && snapshot.origin === 'run').at(-1);
      if (last !== undefined && isChosen(last.snapshot)) moveLatest(store, { from, into, track, stack });
    }
  }
  store.history.remove(from, isChosen);
}

function moveLatest(store: ProjectStore, { from, into, track, stack }: { readonly from: string; readonly into: string; readonly track: string; readonly stack: string }): void {
  const kept = store.keptRuns(from).keptOn(track, stack);
  if (kept === undefined) return;
  const there = store.keptRuns(into).keptOn(track, stack);
  if (there === undefined || there.at < kept.at) store.keepLatest(into, track, kept, stack);
  store.dropLatest(from, track, stack);
}

/** The projects two stores keep under one id at addresses nobody said are one project's: merged, they would mix for good. */
export function projectsAtAnotherAddress(from: ProjectStore, into: ProjectStore, projectIds: readonly string[]): { readonly id: string; readonly said: string }[] {
  return projectIds.flatMap((id) => {
    const [brought, held] = [describedIn(from, id), describedIn(into, id)];
    return brought === undefined || held === undefined || shareAPlace(brought, held) ? [] : [{ id, said: pairSaid(id, held, brought) }];
  });
}

/** Before anything is merged. */
export function refuseAnotherAddress(from: ProjectStore, into: ProjectStore, projectIds: readonly string[]): void {
  const [first] = projectsAtAnotherAddress(from, into, projectIds);
  if (first !== undefined) throw new HubRefused('other-address', first.said);
}

type AddressedProject = Pick<StoredProject, 'name' | 'repository' | 'pathInRepository'>;

export function pairSaid(id: string, one: AddressedProject, other: AddressedProject): string {
  return `${id}, ${placedName(one)}, ${placedName(other)}`;
}

// Two suites of one repository differ by their folder alone: it is said whenever it is known.
function placedName({ name, repository, pathInRepository }: AddressedProject): string {
  const folder = pathInRepository === undefined || pathInRepository === '' ? '' : ` ${pathInRepository}/`;
  return `${name} (${repository ?? '–'}${folder})`;
}

// A run writes the description: the store whose project ran last describes it as it is now, an older one would bring
// back an application or a stack since left.
function bringDescription(from: ProjectStore, into: ProjectStore, projectId: string): void {
  const brought = describedIn(from, projectId);
  if (brought === undefined) return;
  const held = describedIn(into, projectId);
  if (held === undefined || ranLaterIn(from, into, projectId)) return into.describe(brought);
  // A place a person said is the project's own comes with it, whichever store ran last.
  if (addsAPlace(brought, held)) into.acceptOrigin(projectId, brought);
}

function ranLaterIn(one: ProjectStore, other: ProjectStore, projectId: string): boolean {
  const oneRan = lastRunOf(one, projectId);
  const otherRan = lastRunOf(other, projectId);
  return oneRan !== undefined && (otherRan === undefined || oneRan > otherRan);
}

function describedIn(store: ProjectStore, projectId: string): StoredProject | undefined {
  return store.described(projectId);
}

// A project seeded from the registry keeps a last run and no history: that run dates it too.
function lastRunOf(store: ProjectStore, projectId: string): number | undefined {
  const kept = store.keptRuns(projectId).mostRecent()?.at.getTime();
  const runs = [...pointsOf(store, projectId), ...(kept === undefined ? [] : [kept])];
  return runs.length > 0 ? Math.max(...runs) : undefined;
}

function pointsOf(store: ProjectStore, projectId: string): number[] {
  return store.history
    .tracks(projectId)
    .flatMap((track) => store.history.track(projectId, track).map((snapshot) => new Date(snapshot.at).getTime()));
}

/** The last run of each stack of a track, where the store it goes to has none, or an older one. */
function bringLatest(from: ProjectInStore, into: ProjectInStore, track: string): void {
  for (const stack of ['', ...from.store.keptRuns(from.id).stacks(track)]) {
    const latest = from.store.latest(from.id, track, stack);
    const kept = into.store.latest(into.id, track, stack);
    if (latest !== undefined && (kept === undefined || kept.at < latest.at)) into.store.keepLatest(into.id, track, latest, stack);
  }
}

/** What tells a snapshot from another: when it was taken, of which commit, on which stack, by which machine or job. */
export function snapshotIdentity(snapshot: ProjectSnapshot): string {
  return JSON.stringify([snapshot.at, snapshot.revision.commit, snapshot.played.stack, snapshot.measuredBy.kind, snapshot.measuredBy.id]);
}
