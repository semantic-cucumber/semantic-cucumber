import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { withoutCredentials } from '../../../workspace/history/ci-environment';
import type { Git } from '../../../workspace/sharing/git-runner';
import { collectIntoHub, HUB_TOKEN_VARIABLE, missingPushing, pushingUrl, type Collected, type Collection } from '../../../workspace/sharing/hub-collect';
import { HubRefused } from '../../../workspace/sharing/hub-refused';
import { refusalKey } from '../../../workspace/sharing/hub-target';
import { readCheckedCommandLine } from '../command-line/command-line';
import { COLLECT_SPECIFICATION } from './history-options';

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
export function runCollect(args: readonly string[], console: CollectConsole, dependencies: CollectDependencies): number {
  const { translate, env, cwd, git } = dependencies;
  const { into, folders } = collectArguments(args);
  if (into === undefined) {
    console.err(translate('history.collect.usage'));
    return 1;
  }
  const url = pushingUrl(env, into);
  if (url === undefined) {
    console.err(missingPushing(env) === 'token' ? translate('history.collect.noToken', { variable: HUB_TOKEN_VARIABLE }) : translate('history.collect.noUrl'));
    return 1;
  }
  const shown = withoutCredentials(url);
  // Cloned first for what the repository holds: its descriptor turns away the stores of other projects.
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-results-'));
  try {
    const cloned = git(['clone', '--depth', '1', '--quiet', url, checkout]);
    if (!cloned.ok) {
      console.err(translate('history.collect.cloneRefused', { url: shown, reason: withoutCredentials(cloned.stderr.trim()) }));
      return 1;
    }
    const sources = folders.length > 0 ? folders.map((folder) => path.resolve(cwd, folder)) : [cwd];
    return published(collectIntoHub({ folders: sources, repository: checkout, url, ...(dependencies.site !== undefined ? { site: dependencies.site } : {}) }, git), shown, console, dependencies);
  } catch (error) {
    if (!(error instanceof HubRefused)) throw error;
    console.err(translate('history.publish.refused', { reason: translate(refusalKey(error.refusal), { holds: error.said, name: '' }) }));
    return 1;
  } finally {
    fs.rmSync(checkout, { recursive: true, force: true });
  }
}

function collectArguments(args: readonly string[]): { readonly into?: string; readonly folders: readonly string[] } {
  const line = readCheckedCommandLine(args, COLLECT_SPECIFICATION);
  const into = line.value('--into');
  return { ...(into !== undefined && into !== '' ? { into } : {}), folders: line.positionals };
}

function published(collected: Collected, url: string, console: CollectConsole, { translate }: CollectDependencies): number {
  if (collected.outcome === 'not-a-hub') {
    console.err(translate('history.collect.notAHub', { url }));
    return 1;
  }
  const { name } = collected;
  if (collected.foreign.length > 0) console.out(translate('history.collect.foreign', { name, projects: collected.foreign.join(', ') }));
  // A job that promised to publish and found nothing fails: the artifacts are missing, red is how the team hears it.
  if (collected.outcome === 'nothing') {
    console.err(translate('history.collect.nothing', { name }));
    return 1;
  }
  console.out(collected.pushed ? translate('history.publish.done', { count: collected.projects, url }) : translate('history.publish.unchanged', { url }));
  return 0;
}
