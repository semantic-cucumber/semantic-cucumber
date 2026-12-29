import { ProjectStore } from '../../history/project-store';
import { storeIsNewer } from '../../history/store-format';
import { changesBetween, type UseCaseCasesMove } from '../../history/trends/what-changed';
import type { Git } from '../git-runner';
import { withFreshClone } from '../hub-clone';
import { snapshotIdentity } from '../store-merge';

/** The cases a project gained or lost in what a repository holds beyond what this machine has of it. */
export interface ProjectCasesNews {
  readonly project: string;
  readonly gained: readonly UseCaseCasesMove[];
  readonly lost: readonly UseCaseCasesMove[];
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
  return [...new Set(store.history.track(projectId, track).map((snapshot) => snapshot.played.stack))];
}

function trackMoves(hub: ProjectStore, machine: ProjectStore, projectId: string, track: string, stack: string): { gained: readonly UseCaseCasesMove[]; lost: readonly UseCaseCasesMove[] } {
  const onStack = (snapshot: { readonly played: { readonly stack: string } }): boolean => snapshot.played.stack === stack;
  const line = hub.history.track(projectId, track).filter(onStack);
  const held = new Set(machine.history.track(projectId, track).filter(onStack).map(snapshotIdentity));
  const lastHeld = line.map((snapshot) => held.has(snapshotIdentity(snapshot))).lastIndexOf(true);
  const latest = line.at(-1);
  if (lastHeld < 0 || latest === undefined || lastHeld === line.length - 1) return { gained: [], lost: [] };
  const cases = changesBetween(line[lastHeld]!, latest).find((change) => change.kind === 'cases');
  return cases?.kind === 'cases' ? { gained: cases.gained, lost: cases.lost } : { gained: [], lost: [] };
}

/** What a repository brings in cases; none from one this machine may not read, nor from one a later version of the library wrote. */
export function readCasesNews(url: string, machine: ProjectStore, git: Git): ProjectCasesNews[] | undefined {
  const cloned = withFreshClone(url, git, 'last-commit', (clone) => (storeIsNewer(clone) ? undefined : casesNews(new ProjectStore(clone), machine)));
  return 'refusal' in cloned ? undefined : cloned.result;
}
