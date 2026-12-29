import { LIBRARY_VERSION } from '../../support/library-version';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GitRun } from './git-run';
import type { HistoryDirectory } from './history-directory';
import { snapshotOf, type SnapshotModel, type Measurer } from './trends/project-snapshot';

/** A commit of the past, as `git log` gives it. */
export interface PastCommit {
  readonly commit: string;
  readonly at: string;
  readonly subject: string;
}

/** Where the analysis reads a project, every path absolute, all of them under `repository`. */
export interface AnalysedPlace {
  readonly repository: string;
  readonly root: string;
  readonly features?: string;
  readonly steps?: string;
  readonly httpRoutes?: string;
}

/** The analysis of the project at `place`; none when there is nothing to analyse there — a commit before the suite. */
export type Analyse = (place: AnalysedPlace) => SnapshotModel | undefined;

/**
 * The commits to measure on `branch` over the last `days`, one a day — the last of each, as the day ended — oldest
 * first; those already in the history left out. `--first-parent` keeps to the branch's own line: a merged branch's
 * commits are not its days.
 */
export function commitsToMeasure(git: GitRun, branch: string, days: number, now: Date, measured: ReadonlySet<string>): PastCommit[] {
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  const listed = git(['log', '--first-parent', `--since=${since}`, '--format=%H%x09%cI%x09%s', branch]);
  if (listed === null) return [];
  const lastOfDay = new Map<string, PastCommit>();
  for (const line of listed.split('\n')) {
    const [commit, date, ...subject] = line.split('\t');
    if (!commit || !date) continue;
    const at = new Date(Date.parse(date)).toISOString();
    const day = date.slice(0, 10);
    // The log runs newest first: the first commit met for a day is its last.
    if (!lastOfDay.has(day)) lastOfDay.set(day, { commit, at, subject: subject.join('\t') });
  }
  return [...lastOfDay.values()].filter((past) => !measured.has(past.commit)).sort((left, right) => left.at.localeCompare(right.at));
}

/** What the rebuilding of one commit came to. */
export type Measured = { readonly commit: PastCommit; readonly kept: boolean };

/**
 * Rebuilds the past of a project's track: each commit checked out in a working tree of its own, out of
 * the user's — their branch and their changes untouched —, analysed, its snapshot dated by the commit and marked
 * `analysis`: no run measure is invented for it.
 */
export class Backfill {
  constructor(
    private readonly git: GitRun,
    private readonly history: HistoryDirectory,
    private readonly projectId: string,
    private readonly place: AnalysedPlace,
    private readonly analyse: Analyse,
    private readonly measuredBy: () => Measurer,
  ) {}

  measure(commits: readonly PastCommit[], track: string, onMeasured: (measured: Measured) => void = () => undefined): Measured[] {
    return commits.map((commit) => {
      const kept = this.measureOne(commit, track);
      const measured = { commit, kept };
      onMeasured(measured);
      return measured;
    });
  }

  private measureOne(past: PastCommit, track: string): boolean {
    const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-history-'));
    try {
      if (this.git(['worktree', 'add', '--detach', tree, past.commit]) === null) return false;
      const model = this.analyse(placeIn(this.place, tree));
      if (model === undefined) return false;
      const snapshot = snapshotOf(
        model,
        { at: new Date(past.at), revision: { commit: past.commit, branch: track, subject: past.subject, dirty: false }, played: { stack: '' }, measuredBy: this.measuredBy(), libraryVersion: LIBRARY_VERSION },
      );
      this.history.record(this.projectId, snapshot);
      return true;
    } catch {
      return false;
    } finally {
      this.git(['worktree', 'remove', '--force', tree]);
      fs.rmSync(tree, { recursive: true, force: true });
    }
  }
}

/** The same place, in the working tree of a past commit. */
function placeIn(place: AnalysedPlace, tree: string): AnalysedPlace {
  const moved = (file: string): string => path.join(tree, path.relative(place.repository, file));
  return {
    repository: tree,
    root: moved(place.root),
    ...(place.features !== undefined ? { features: moved(place.features) } : {}),
    ...(place.steps !== undefined ? { steps: moved(place.steps) } : {}),
    ...(place.httpRoutes !== undefined ? { httpRoutes: moved(place.httpRoutes) } : {}),
  };
}
