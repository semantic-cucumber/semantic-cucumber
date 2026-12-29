import type { Measurer } from '../../../workspace/history/trends/project-snapshot';
import { withoutCredentials } from '../../../support/text/without-credentials';
import { EXIT_CODE, exitCodeOf, type ExitCode } from '../exit-code';
import type { MessageKey, Translate } from '../../../i18n';
import { Backfill, commitsToMeasure, type Analyse, type AnalysedPlace } from '../../../workspace/history/backfill';
import type { HistoryDirectory } from '../../../workspace/history/history-directory';
import { identityIsUnknown } from '../../../workspace/registry/identity/declared-project';
import { projectIdOf, shownNameOf, type NamedProjectFolder } from '../../../workspace/registry/identity/project-identity';
import type { Published } from '../../../workspace/sharing/publication/hub-publication';
import { pagesNoticesOf, type PagesNotice } from '../../../workspace/sharing/publication/pages-outcome';
import { HubRefused } from '../../../workspace/sharing/hub-refused';
import { writeGitTextUnder } from '../git-text-lines';
import { refusalKey, type HubTarget } from '../../../workspace/sharing/hub-target';
import { NO_REGISTRY_VARIABLE } from '../../../workspace/registry/registration';
import { branchOf, type GitRun } from '../../../workspace/history/git-run';
import { readCheckedCommandLine } from '../command-line/command-line';
import { BACKFILL_SPECIFICATION, HistoryOptions, PUBLISH_SPECIFICATION } from './history-options';

interface HistoryConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface PublicationAsked {
  readonly pages: boolean | undefined;
  /** An address a person said is that of the project published. */
  readonly sameProjectAt: string | undefined;
}

export interface HistoryDependencies {
  readonly translate: Translate<MessageKey>;
  /** None where the history is not kept: under CI, or with the registry turned off. */
  readonly history: HistoryDirectory | undefined;
  /** What a later version of the library wrote on this machine: its results, or its list of projects. */
  readonly newer: 'store' | 'registry' | undefined;
  readonly project: NamedProjectFolder | undefined;
  readonly isAtAnotherAddress?: boolean;
  readonly place: AnalysedPlace | undefined;
  readonly git: GitRun;
  readonly analyse: Analyse;
  /** What the points rebuilt from the past are measured by. */
  readonly measuredBy: () => Measurer;
  readonly now: Date;
  /** Where the project's results go, and how; none where no history is kept. */
  readonly hub?: { readonly target?: HubTarget; readonly refusedAddress?: string; readonly publish: (target: HubTarget, asked: PublicationAsked) => Published };
}

const DEFAULT_DAYS = 90;

const PAGES_NOTICE_KEYS = {
  warning: 'hub.pages.warning',
  unserved: 'hub.pages.unserved',
  undecided: 'history.publish.pagesUndecided',
  declined: 'hub.pages.declined',
  left: 'hub.pages.left',
} as const satisfies Record<PagesNotice, MessageKey>;

/**
 * `semantic-cucumber history backfill [--since <days>]`: the past of the branch, rebuilt from git;
 * `semantic-cucumber history publish`: the project's results sent to the repository it declares.
 */
export function runHistory(argv: readonly string[], console: HistoryConsole, dependencies: HistoryDependencies): ExitCode {
  const { translate } = dependencies;
  const [action, ...options] = argv;
  const newerKey = newerKeyOf(action, dependencies.newer);
  if (newerKey !== undefined) {
    console.err(translate(newerKey));
    return EXIT_CODE.refused;
  }
  if (action === 'publish') return publish(new HistoryOptions(readCheckedCommandLine(options, PUBLISH_SPECIFICATION)), console, dependencies);
  if (action !== 'backfill') {
    console.err(translate('history.usage'));
    return EXIT_CODE.refused;
  }
  const days = daysOf(options);
  if (days === undefined) {
    console.err(translate('history.badSince'));
    return EXIT_CODE.refused;
  }
  return backfill(days, console, dependencies);
}

// Without the list of projects, an application would be published with one service, as if it had no other.
function newerKeyOf(action: string | undefined, newer: HistoryDependencies['newer']): MessageKey | undefined {
  if (newer === 'store' && (action === 'publish' || action === 'backfill')) return 'history.storeNewer';
  return newer === 'registry' && action === 'publish' ? 'projects.registryNotRead' : undefined;
}

/** `--since <days>`, a whole number of days; the default without it, none when it is not one. */
function daysOf(options: readonly string[]): number | undefined {
  const since = new HistoryOptions(readCheckedCommandLine(options, BACKFILL_SPECIFICATION)).since;
  if (since === undefined) return DEFAULT_DAYS;
  const days = Number(since);
  return Number.isInteger(days) && days > 0 ? days : undefined;
}

function backfill(days: number, console: HistoryConsole, { translate, history, project, isAtAnotherAddress, place, git, analyse, measuredBy, now }: HistoryDependencies): ExitCode {
  if (history === undefined) {
    console.err(translate('history.unavailable', { variable: NO_REGISTRY_VARIABLE }));
    return EXIT_CODE.refused;
  }
  if (project !== undefined && identityIsUnknown(project.path)) {
    console.err(translate('run.identityUnknown'));
    return EXIT_CODE.refused;
  }
  if (isAtAnotherAddress === true) {
    console.err(translate('run.otherAddress'));
    return EXIT_CODE.refused;
  }
  if (project === undefined || place === undefined) {
    console.err(translate('history.noProject'));
    return EXIT_CODE.refused;
  }
  const track = branchOf(git);
  if (track === null) {
    console.err(translate('history.notGit'));
    return EXIT_CODE.refused;
  }
  const id = projectIdOf(project);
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
  const results = new Backfill(git, history, id, place, analyse, measuredBy).measure(commits, track, ({ commit, kept }) => {
    done += 1;
    const line = { done, count: commits.length, date: shortDate(commit.at), commit: commit.commit.slice(0, 7), subject: commit.subject };
    console.out(kept ? translate('history.measured', line) : translate('history.skipped', line));
  });
  console.out('');
  console.out(translate('history.done', { count: results.filter((result) => result.kept).length, project: shownNameOf(project) }));
  return 0;
}

function publish({ pages, sameProjectAt }: HistoryOptions, console: HistoryConsole, { translate, project, hub }: HistoryDependencies): ExitCode {
  if (pages === 'contradiction') {
    console.err(translate('history.publish.bothPages'));
    return EXIT_CODE.refused;
  }
  if (hub === undefined) {
    console.err(translate('history.unavailable', { variable: NO_REGISTRY_VARIABLE }));
    return EXIT_CODE.refused;
  }
  if (project === undefined) {
    console.err(translate('history.noProject'));
    return EXIT_CODE.refused;
  }
  const { target, refusedAddress } = hub;
  if (target === undefined && refusedAddress !== undefined) {
    console.err(translate('history.publish.refusedAddress', { project: shownNameOf(project), address: JSON.stringify(withoutCredentials(refusedAddress)) }));
    return EXIT_CODE.refused;
  }
  if (target === undefined) {
    console.err(translate('history.publish.noHub', { project: shownNameOf(project) }));
    return EXIT_CODE.refused;
  }
  const url = withoutCredentials(target.url);
  console.out(translate('history.publish.start', { name: target.descriptor.name, url, count: target.projects.length }));
  try {
    const published = hub.publish(target, { pages, sameProjectAt });
    console.out(published.pushed ? translate('history.publish.done', { count: published.projects, url }) : translate('history.publish.unchanged', { url }));
    for (const notice of pagesNoticesOf(published.pages)) console.out(translate(PAGES_NOTICE_KEYS[notice]));
    return 0;
  } catch (error) {
    if (!(error instanceof HubRefused)) throw error;
    console.err(translate('history.publish.refused', { reason: translate(refusalKey(error.refusal), { holds: error.said, name: target.descriptor.name }) }));
    writeGitTextUnder(error, console.err);
    return exitCodeOf(error);
  }
}

function shortDate(at: string): string {
  return at.slice(0, 10);
}
