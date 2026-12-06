import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface PublicAuthor {
  readonly name: string;
  readonly email: string;
}

export interface OneCommitExport {
  readonly source: string;
  readonly target: string;
  /** Git pathspecs of the source that go out; every file of the source when none is given. */
  readonly published?: readonly string[];
  readonly excluded: readonly string[];
  readonly message: string;
  readonly tag: string;
  readonly author: PublicAuthor;
  /** Rewrites files of the target before the commit, as the lib's manifests take the released version. */
  readonly beforeCommit?: (target: string) => void;
}

/** Builds a new repository holding the last commit of the source, without its history, in a single commit by the public author. */
export function exportAsOneCommit(request: OneCommitExport): string[] {
  const folder = path.resolve(request.target);
  prepareEmptyFolder(folder);
  const pathspecs = [...(request.published ?? ['.']), ...request.excluded.map((excluded) => `:(exclude)${excluded}`)];
  const files = extractLastCommit(request.source, pathspecs, folder);
  request.beforeCommit?.(folder);
  commitAsOne(folder, request);
  return files;
}

// From the last commit, never the working tree: a change not committed is in no archive of the history. The archive goes
// through a file: tar stops reading at the end of the archive, before the padding git writes, and a pipe then breaks.
function extractLastCommit(source: string, pathspecs: readonly string[], folder: string): string[] {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'one-commit-'));
  const archive = path.join(scratch, 'archive.tar');
  try {
    execFileSync('git', ['archive', '--format=tar', `--output=${archive}`, 'HEAD', '--', ...pathspecs], { cwd: source });
    execFileSync('tar', ['-x', '-f', archive, '-C', folder]);
    return execFileSync('tar', ['-t', '-f', archive], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter((entry) => entry !== '' && !entry.endsWith('/'));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function commitAsOne(folder: string, { message, tag, author }: OneCommitExport): void {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' });
  const identity = ['-c', `user.name=${author.name}`, '-c', `user.email=${author.email}`];
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git(...identity, 'commit', '-q', '-m', message);
  git(...identity, 'tag', '-a', tag, '-m', message);
}

// A rehearsal starts over in its own temporary folder; a release never writes into a folder that already holds something.
function prepareEmptyFolder(destination: string): void {
  if (fs.existsSync(destination) && fs.readdirSync(destination).length > 0) {
    const temporary = [fs.realpathSync(os.tmpdir()), os.tmpdir()].map((folder) => `${folder}${path.sep}`);
    if (!temporary.some((prefix) => destination.startsWith(prefix))) {
      throw new Error(`${destination} is not empty: the public repository is built in a new folder.`);
    }
    fs.rmSync(destination, { recursive: true, force: true });
  }
  fs.mkdirSync(destination, { recursive: true });
}
