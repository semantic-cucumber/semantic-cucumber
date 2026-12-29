import { EXIT_CODE, exitCodeOf, exitCodeOfHubRefusal, type ExitCode } from '../exit-code';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { withoutCredentials } from '../../../support/text/without-credentials';
import type { Git } from '../../../workspace/sharing/git-runner';
import { withFreshClone } from '../../../workspace/sharing/hub-clone';
import { collectIntoHub, HUB_TOKEN_VARIABLE, missingPushing, pushingUrl, type Collected, type Collection } from '../../../workspace/sharing/hub-collect';
import { HubRefused, type HubRefusal } from '../../../workspace/sharing/hub-refused';
import { refusalKey } from '../../../workspace/sharing/hub-target';
import { readCheckedCommandLine } from '../command-line/command-line';
import { COLLECT_SPECIFICATION } from './history-options';
import { writeGitTextUnder } from '../git-text-lines';

interface CollectConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface CollectDependencies {
  readonly translate: Translate<MessageKey>;
  readonly env: NodeJS.ProcessEnv;
  /** The folder the project's job runs in, where the CI lays the earlier jobs' artifacts. */
  readonly cwd: string;
  readonly git: Git;
  readonly site?: Collection['site'];
}

/**
 * `semantic-cucumber history collect --into <group>/<repository> [<folders>]`, in the last job of a
 * project's pipeline: the stores the earlier jobs left as artifacts — under the folders given, or the job's own —
 * published to the results repository, as a machine's publication would.
 */
export function runCollect(args: readonly string[], console: CollectConsole, dependencies: CollectDependencies): ExitCode {
  const { translate, env, cwd, git } = dependencies;
  const { into, folders } = collectArguments(args);
  if (into === undefined) {
    console.err(translate('history.collect.usage'));
    return EXIT_CODE.refused;
  }
  const url = pushingUrl(env, into);
  if (url === undefined) {
    console.err(missingPushing(env) === 'token' ? translate('history.collect.noToken', { variable: HUB_TOKEN_VARIABLE }) : translate('history.collect.noUrl'));
    return EXIT_CODE.refused;
  }
  const shown = withoutCredentials(url);
  const sources = folders.length > 0 ? folders.map((folder) => path.resolve(cwd, folder)) : [cwd];
  try {
    // Cloned first for what the repository holds: its descriptor turns away the stores of other projects.
    const collected = withFreshClone(url, git, 'last-commit', (checkout) =>
      collectIntoHub({ folders: sources, repository: checkout, url, ...(dependencies.site !== undefined ? { site: dependencies.site } : {}) }, git),
    );
    if ('refusal' in collected) {
      const { refusal, said } = collected;
      console.err(refusal === 'holds-links' ? refusedLine(translate, refusal, said) : translate('history.collect.cloneRefused', { url: shown, reason: withoutCredentials(said) }));
      return exitCodeOfHubRefusal(refusal);
    }
    return published(collected.result, shown, console, dependencies);
  } catch (error) {
    if (!(error instanceof HubRefused)) throw error;
    console.err(refusedLine(translate, error.refusal, error.said));
    writeGitTextUnder(error, console.err);
    return exitCodeOf(error);
  }
}

function refusedLine(translate: Translate<MessageKey>, refusal: HubRefusal, said: string): string {
  return translate('history.publish.refused', { reason: translate(refusalKey(refusal), { holds: said, name: '' }) });
}

function collectArguments(args: readonly string[]): { readonly into?: string; readonly folders: readonly string[] } {
  const line = readCheckedCommandLine(args, COLLECT_SPECIFICATION);
  const into = line.value('--into');
  return { ...(into !== undefined && into !== '' ? { into } : {}), folders: line.positionals };
}

function published(collected: Collected, url: string, console: CollectConsole, { translate }: CollectDependencies): ExitCode {
  if (collected.outcome === 'not-a-hub') {
    console.err(translate('history.collect.notAHub', { url }));
    return EXIT_CODE.refused;
  }
  const { name } = collected;
  if (collected.foreign.length > 0) console.out(translate('history.collect.foreign', { name, projects: collected.foreign.join(', ') }));
  if (collected.leftOut.length > 0) console.err(translate('history.collect.leftOut', { projects: collected.leftOut.join(' ; ') }));
  // A job that promised to publish and found nothing fails: the artifacts are missing, red is how the team hears it.
  if (collected.outcome === 'nothing') {
    if (collected.leftOut.length === 0) console.err(translate('history.collect.nothing', { name }));
    return EXIT_CODE.refused;
  }
  console.out(collected.pushed ? translate('history.publish.done', { count: collected.projects, url }) : translate('history.publish.unchanged', { url }));
  if (collected.pages.outcome === 'undecided') console.out(translate('history.collect.pagesUndecided'));
  if (collected.pages.left) console.out(translate('hub.pages.left'));
  return collected.leftOut.length > 0 ? EXIT_CODE.refused : 0;
}
