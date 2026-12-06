import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FALLBACK_PROJECT = 'semantic-cucumber';

/**
 * The compose project the library names its containers after: the project's own name. Left to Compose, it
 * is the folder's, and two suites cloned in folders named alike (`integration-tests`) shared their containers.
 */
export function composeProjectName(name: string): string {
  const named = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/-+$/, '');
  return named === '' ? FALLBACK_PROJECT : named;
}

const COMPOSE_FILE = /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/;

/** What the environment is built from: the compose files its up command loads, its `env` section, the stack's variables. */
export function configurationFingerprint(project: string, env: { readonly up?: string } | undefined, variables: Readonly<Record<string, string>>): string {
  const hash = createHash('sha256');
  hash.update(JSON.stringify(env ?? null));
  hash.update(JSON.stringify(Object.entries(variables).sort(([left], [right]) => left.localeCompare(right))));
  for (const file of composeFilesLoaded(project, env?.up ?? '')) {
    hash.update(path.relative(project, file));
    try {
      hash.update(fs.readFileSync(file));
    } catch {
      hash.update('missing');
    }
  }
  return hash.digest('hex');
}

function composeFilesOf(project: string): string[] {
  try {
    return fs
      .readdirSync(project)
      .filter((file) => COMPOSE_FILE.test(file))
      .sort();
  } catch {
    return [];
  }
}

type Git = (args: readonly string[], cwd: string) => string | undefined;

/**
 * The application's code as the containers were built from it: the commit, and every change outside the folders
 * given (the tests, the reports), which run outside the containers. Unknown outside git.
 */
export function applicationCodeState(project: string, outside: readonly string[], git: Git = runGit): string | undefined {
  const commit = git(['rev-parse', 'HEAD'], project);
  if (commit === undefined) return undefined;
  const exclusions = outside.map((folder) => `:(exclude)${path.relative(project, folder) || '.'}`);
  const paths = ['--', '.', ...exclusions];
  const changed = git(['diff', 'HEAD', ...paths], project) ?? '';
  const untracked = git(['ls-files', '--others', '--exclude-standard', ...paths], project) ?? '';
  const hash = createHash('sha256').update(commit).update(changed);
  for (const file of untracked.split('\n').filter((line) => line !== '')) {
    hash.update(file);
    try {
      hash.update(fs.readFileSync(path.join(project, file)));
    } catch {
      // gone since git listed it
    }
  }
  return hash.digest('hex');
}

function runGit(args: readonly string[], cwd: string): string | undefined {
  try {
    return execFileSync('git', [...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  } catch {
    return undefined;
  }
}

const FILE_OPTION = /(?:^|\s)(?:-f|--file)(?:\s+|=)("[^"]+"|'[^']+'|\S+)/g;
const NAMED = /^name\s*:/m;

/**
 * Whether a compose file the environment starts names its project (`name:`): Compose would put the library's
 * `COMPOSE_PROJECT_NAME` before it, overriding what the project chose. Read from the `-f` of the up command, or
 * from the project's default compose files.
 */
export function composeNamesItself(project: string, upCommand: string): boolean {
  return composeFilesLoaded(project, upCommand).some((file) => {
    try {
      return NAMED.test(fs.readFileSync(file, 'utf8'));
    } catch {
      return false;
    }
  });
}

// The files Compose loads: those its `-f` names, otherwise the project's default ones.
function composeFilesLoaded(project: string, upCommand: string): string[] {
  const given = [...upCommand.matchAll(FILE_OPTION)].map((match) => (match[1] ?? '').replace(/^["']|["']$/g, ''));
  return given.length > 0 ? given.map((file) => path.resolve(project, file)) : composeFilesOf(project).map((file) => path.join(project, file));
}
