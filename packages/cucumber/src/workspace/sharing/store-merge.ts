import fs from 'node:fs';
import path from 'node:path';
import { trackFileName } from '../history/history-directory';
import type { ProjectSnapshot } from '../history/trends/project-snapshot';
import type { ProjectStore } from '../history/project-store';

/**
 * Brings a project of one store into another: its description, every snapshot the other lacks — a line
 * already there, the same measure of the same commit, is not doubled —, and the last run of each track and stack where
 * it is more recent than the one kept. Two machines publishing the same project add up, neither erases the other.
 * Answers how many snapshots came in.
 */
export function mergeProject(from: ProjectStore, into: ProjectStore, projectId: string): number {
  let added = 0;
  const described = from.projects().find((project) => project.id === projectId);
  if (described !== undefined) into.describe(described);
  for (const track of from.history.tracks(projectId)) {
    const kept = into.history.track(projectId, track);
    const present = new Set(kept.map(snapshotIdentity));
    const snapshots = from.history.track(projectId, track);
    // A line already there as it is stays as it is: a snapshot of a modified tree, which a machine keeps beside the
    // others, would otherwise come again at each publication.
    for (const snapshot of snapshots) {
      if (present.has(snapshotIdentity(snapshot))) continue;
      into.history.record(projectId, snapshot);
      added += 1;
    }
    bringLatest(from, into, projectId, track);
  }
  for (const track of latestWithoutHistory(from, projectId)) bringLatest(from, into, projectId, track);
  return added;
}

/** The last run of each stack of a track, where the store it goes to has none, or an older one. */
function bringLatest(from: ProjectStore, into: ProjectStore, projectId: string, track: string): void {
  for (const stack of ['', ...from.keptStacks(projectId, track)]) {
    const latest = from.latest(projectId, track, stack);
    const kept = into.latest(projectId, track, stack);
    if (latest !== undefined && (kept === undefined || kept.at < latest.at)) into.keepLatest(projectId, track, latest, stack);
  }
}

/** The tracks whose last run the store keeps while its history has none — seeded from a registry, say. */
function latestWithoutHistory(store: ProjectStore, projectId: string): string[] {
  const folder = path.join(store.folderOf(projectId), 'latest');
  if (!fs.existsSync(folder)) return [];
  const tracked = new Set(store.history.tracks(projectId).map(trackFileName));
  return fs.readdirSync(folder).filter((track) => !tracked.has(track));
}

/** What tells a snapshot from another: when it was taken, of which commit, on which stack, by which machine or job. */
export function snapshotIdentity(snapshot: ProjectSnapshot): string {
  return JSON.stringify([snapshot.at, snapshot.revision.commit, snapshot.stack, snapshot.source.kind, snapshot.source.name]);
}
