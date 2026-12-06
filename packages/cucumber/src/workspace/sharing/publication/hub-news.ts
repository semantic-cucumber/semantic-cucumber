import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../../history/project-store';
import { storeIsNewer } from '../../history/store-format';
import { changesBetween, type ActionCasesMove } from '../../history/trends/what-changed';
import type { Git } from '../git-runner';
import { snapshotIdentity } from '../store-merge';

/** The cases a project gained or lost in what a repository holds beyond what this machine has of it. */
export interface ProjectCasesNews {
  readonly project: string;
  readonly gained: readonly ActionCasesMove[];
  readonly lost: readonly ActionCasesMove[];
}

/**
 * What the repository's store brings in cases, project by project: on each track, its last snapshot against
 * the last one of its line this machine already holds — what the machine ran itself is another series, which would
 * tell its own work as news. A track the machine holds nothing of says nothing: everything on it would be news.
 */
export function casesNews(hub: ProjectStore, machine: ProjectStore): ProjectCasesNews[] {
  return hub.projects().flatMap((project) => {
    const moves = hub.history.tracks(project.id).flatMap((track) => stacksOf(hub, project.id, track).map((stack) => trackMoves(hub, machine, project.id, track, stack)));
    const gained = moves.flatMap((move) => move.gained);
    const lost = moves.flatMap((move) => move.lost);
    return gained.length === 0 && lost.length === 0 ? [] : [{ project: project.name, gained, lost }];
  });
}

// Two stacks of one suite measure different populations: each is compared with itself.
function stacksOf(store: ProjectStore, projectId: string, track: string): string[] {
  return [...new Set(store.history.track(projectId, track).map((snapshot) => snapshot.stack))];
}

function trackMoves(hub: ProjectStore, machine: ProjectStore, projectId: string, track: string, stack: string): { gained: readonly ActionCasesMove[]; lost: readonly ActionCasesMove[] } {
  const onStack = (snapshot: { readonly stack: string }): boolean => snapshot.stack === stack;
  const line = hub.history.track(projectId, track).filter(onStack);
  const held = new Set(machine.history.track(projectId, track).filter(onStack).map(snapshotIdentity));
  const lastHeld = line.map((snapshot) => held.has(snapshotIdentity(snapshot))).lastIndexOf(true);
  const latest = line.at(-1);
  if (lastHeld < 0 || latest === undefined || lastHeld === line.length - 1) return { gained: [], lost: [] };
  const cases = changesBetween(line[lastHeld]!, latest).find((change) => change.kind === 'cases');
  return cases?.kind === 'cases' ? { gained: cases.gained, lost: cases.lost } : { gained: [], lost: [] };
}

/** What a repository brings in cases, read from a shallow clone thrown away after; none when git cannot clone it, nor from one a later version of the library wrote. */
export function readCasesNews(url: string, machine: ProjectStore, git: Git): ProjectCasesNews[] | undefined {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-hub-news-'));
  try {
    if (!git(['clone', '--depth', '1', '--quiet', url, clone]).ok || storeIsNewer(clone)) return undefined;
    return casesNews(new ProjectStore(clone), machine);
  } finally {
    fs.rmSync(clone, { recursive: true, force: true });
  }
}
