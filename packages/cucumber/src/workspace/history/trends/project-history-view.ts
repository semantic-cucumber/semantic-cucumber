import type { GitRun } from '../git-run';
import type { HistoryDirectory } from '../history-directory';
import type { ProjectSnapshot } from './project-snapshot';
import { historyPanelOf, releasesOf, type HistoryPanel } from './history-panel';
import { homeTrendsOf, trackLine, type HomeTrends } from './home-trends';
import { endsAtItsLastRun, type RunRepository } from '../run-repository';
import { projectCurves, type ProjectCurve } from './project-curves';
import { changesBetween, type Change } from './what-changed';
import { NO_BRANCH } from '../history-directory';
import { storeIdOf } from '../project-store';

/** What a project's home shows of its history: its gauges' recent moves, and the panel behind its History button. */
export interface ProjectHistoryView {
  readonly trends?: HomeTrends;
  readonly panel?: HistoryPanel;
  /** Its past was rebuilt from git already: what is short is the project itself, and rebuilding is offered no more. */
  readonly rebuilt?: boolean;
  /** How many runs the curve the home reads has recorded, and since when: told even of one, which draws no curve. */
  readonly recorded?: { readonly runs: number; readonly since: string };
}

/**
 * The history of a project: the gauges move along the branch checked out on its default stack, and the panel draws
 * every curve it has — each branch on each stack —, that one first; none without a history.
 */
export function projectHistoryView(history: HistoryDirectory, project: { readonly path: string; readonly name: string }, git: GitRun, now: Date, runs: RunRepository): ProjectHistoryView | undefined {
  if (runs.shown().track === undefined) return undefined;
  const [shown, ...others] = curvesOf(history, project, runs);
  const curves = [{ ...shown!, snapshots: endsAtItsLastRun(shown!.snapshots) }, ...others];
  const trends = homeTrendsOf(curves[0]!.snapshots, now);
  // The panel opens on the branch the gauges read: with nothing to draw there, another branch's curve would pass for it.
  const panel = curves[0]!.snapshots.length < 2 ? undefined : historyPanelOf(curves, curves[0]!.name, releasesOf(git));
  const rebuilt = curves.some((curve) => curve.snapshots.some((snapshot) => snapshot.origin === 'analysis'));
  const first = curves[0]!.snapshots[0];
  const recorded = first === undefined ? undefined : { runs: curves[0]!.snapshots.length, since: first.at };
  if (trends === undefined && panel === undefined && !rebuilt && recorded === undefined) return undefined;
  return { ...(trends !== undefined ? { trends } : {}), ...(panel !== undefined ? { panel } : {}), ...(rebuilt ? { rebuilt } : {}), ...(recorded !== undefined ? { recorded } : {}) };
}

/** The track a project was last measured on, on a stack; none before a first run there. */
export function latestTrackOf(history: HistoryDirectory, id: string, stack: string): string | undefined {
  const lines = history.tracks(id).map((track) => ({ track, line: trackLine(history, id, track, stack) }));
  return lines.reduce<{ track: string; line: ProjectSnapshot[] } | undefined>((latest, candidate) => ((candidate.line.at(-1)?.at ?? '') > (latest?.line.at(-1)?.at ?? '') ? candidate : latest), undefined)?.track;
}

/** A point of a project's history: a curve, by its name, and the moment of one of its snapshots. */
export interface HistoryPoint {
  readonly track: string;
  readonly at: string;
}

/**
 * What changed from one point to another: along one track over time, or from one track to another — a branch's last
 * point against main's. Nothing when either point is gone, a history rewritten since the page was drawn.
 */
export function pointChanges(history: HistoryDirectory, project: { readonly path: string; readonly name: string }, runs: RunRepository, from: HistoryPoint, to: HistoryPoint): Change[] {
  const before = snapshotAt(history, project, runs, from);
  const after = snapshotAt(history, project, runs, to);
  return before === undefined || after === undefined ? [] : changesBetween(before, after);
}

function snapshotAt(history: HistoryDirectory, project: { readonly path: string; readonly name: string }, runs: RunRepository, point: HistoryPoint): ProjectSnapshot | undefined {
  return curvesOf(history, project, runs)
    .find((curve) => curve.name === point.track)
    ?.snapshots.find((snapshot) => snapshot.at === point.at);
}

// The branch, the stack and where a branch starts come from the project's runs, which its gauges read: curve and gauges agree.
function curvesOf(history: HistoryDirectory, project: { readonly path: string; readonly name: string }, runs: RunRepository): ProjectCurve[] {
  const shown = runs.shown();
  const current = shown.track ?? NO_BRANCH;
  return projectCurves(history, storeIdOf(project.name), current, shown.stack, (track) => runs.departureOf(track));
}
