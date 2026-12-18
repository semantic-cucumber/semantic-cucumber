import type { MessageKey, Translate } from '../../../i18n';
import { Backfill, commitsToMeasure, type Analyse, type AnalysedPlace } from '../../../workspace/history/backfill';
import type { HistoryDirectory } from '../../../workspace/history/history-directory';
import { storeIdOf } from '../../../workspace/history/project-store';
import { branchOf } from '../../../workspace/history/run-history';
import type { Published } from '../../../workspace/sharing/publication/hub-publication';
import { HubRefused } from '../../../workspace/sharing/hub-refused';
import { refusalKey, type HubTarget } from '../../../workspace/sharing/hub-target';
import { NO_REGISTRY_VARIABLE } from '../../../workspace/registry/registration';
import type { GitRun } from '../../../workspace/history/git-run';
import { readCheckedCommandLine } from '../command-line/command-line';
import { BACKFILL_SPECIFICATION, HistoryOptions } from './history-options';

interface HistoryConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface HistoryDependencies {
  readonly translate: Translate<MessageKey>;
  /** None where the history is not kept: under CI, or with the registry turned off. */
  readonly history: HistoryDirectory | undefined;
  readonly project: { readonly path: string; readonly name: string } | undefined;
  readonly place: AnalysedPlace | undefined;
  readonly git: GitRun;
  readonly analyse: Analyse;
  readonly now: Date;
  /** Where the project's results go, and how; none where no history is kept. */
  readonly hub?: { readonly target?: HubTarget; readonly refusedAddress?: string; readonly publish: (target: HubTarget) => Published };
}

const DEFAULT_DAYS = 90;

/**
 * `semantic-cucumber history backfill [--since <days>]`: the past of the branch, rebuilt from git;
 * `semantic-cucumber history publish`: the project's results sent to the repository it declares.
 */
export function runHistory(argv: readonly string[], console: HistoryConsole, dependencies: HistoryDependencies): number {
  const { translate } = dependencies;
  const [action, ...options] = argv;
  if (action === 'publish') return publish(console, dependencies);
  if (action !== 'backfill') {
    console.err(translate('history.usage'));
    return 1;
  }
  const days = daysOf(options);
  if (days === undefined) {
    console.err(translate('history.badSince'));
    return 1;
  }
  return backfill(days, console, dependencies);
}

/** `--since <days>`, a whole number of days; the default without it, none when it is not one. */
function daysOf(options: readonly string[]): number | undefined {
  const since = new HistoryOptions(readCheckedCommandLine(options, BACKFILL_SPECIFICATION)).since;
  if (since === undefined) return DEFAULT_DAYS;
  const days = Number(since);
  return Number.isInteger(days) && days > 0 ? days : undefined;
}

function backfill(days: number, console: HistoryConsole, { translate, history, project, place, git, analyse, now }: HistoryDependencies): number {
  if (history === undefined) {
    console.err(translate('history.unavailable', { variable: NO_REGISTRY_VARIABLE }));
    return 1;
  }
  if (project === undefined || place === undefined) {
    console.err(translate('history.noProject'));
    return 1;
  }
  const track = branchOf(git);
  if (track === null) {
    console.err(translate('history.notGit'));
    return 1;
  }
  const id = storeIdOf(project.name);
  const measured = new Set(history.tracks(id).flatMap((name) => history.track(id, name).map((snapshot) => snapshot.revision.commit ?? '')));
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const commits = commitsToMeasure(git, track, days, now, measured);
  const date = shortDate(since.toISOString());
  if (commits.length === 0) {
    console.out(translate('history.nothing', { track, date }));
    return 0;
  }
  console.out(translate('history.start', { count: commits.length, track, date }));
  let done = 0;
  const results = new Backfill(git, history, id, place, analyse).measure(commits, track, ({ commit, kept }) => {
    done += 1;
    const line = { done, count: commits.length, date: shortDate(commit.at), commit: commit.commit.slice(0, 7), subject: commit.subject };
    console.out(kept ? translate('history.measured', line) : translate('history.skipped', line));
  });
  console.out('');
  console.out(translate('history.done', { count: results.filter((result) => result.kept).length, project: project.name }));
  return 0;
}

function publish(console: HistoryConsole, { translate, project, hub }: HistoryDependencies): number {
  if (hub === undefined) {
    console.err(translate('history.unavailable', { variable: NO_REGISTRY_VARIABLE }));
    return 1;
  }
  if (project === undefined) {
    console.err(translate('history.noProject'));
    return 1;
  }
  const { target, refusedAddress } = hub;
  if (target === undefined && refusedAddress !== undefined) {
    console.err(translate('history.publish.refusedAddress', { project: project.name, address: JSON.stringify(refusedAddress) }));
    return 1;
  }
  if (target === undefined) {
    console.err(translate('history.publish.noHub', { project: project.name }));
    return 1;
  }
  console.out(translate('history.publish.start', { name: target.descriptor.name, url: target.url, count: target.projects.length }));
  try {
    const published = hub.publish(target);
    console.out(published.pushed ? translate('history.publish.done', { count: published.projects, url: target.url }) : translate('history.publish.unchanged', { url: target.url }));
    return 0;
  } catch (error) {
    if (!(error instanceof HubRefused)) throw error;
    console.err(translate('history.publish.refused', { reason: translate(refusalKey(error.refusal), { holds: error.said, name: target.descriptor.name }) }));
    return 1;
  }
}

function shortDate(at: string): string {
  return at.slice(0, 10);
}
