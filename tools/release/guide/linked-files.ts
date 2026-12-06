import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PUBLISHED_PATHS } from '../../public-repo/published';
import { isTextFile } from './link-replacement';
import type { Places } from './places';

/** A text a reader of the release may see, read from its repository. */
export interface LinkedFile {
  readonly file: string;
  readonly text: string;
}

/**
 * The texts that may carry an official link: what the lib publishes, the extension, the site's source and the
 * tutorials. The public copy of the site is left out, since it is copied from the site's source when it is pushed.
 */
export function linkedFiles(places: Places): LinkedFile[] {
  const repositories = [
    { folder: places.lib, paths: [...PUBLISHED_PATHS] },
    { folder: places.extension, paths: [] },
    { folder: places.site, paths: ['src', 'README.md'] },
    ...tutorialRepositories(places.tutorials).map((folder) => ({ folder, paths: [] })),
  ];
  return repositories.flatMap(({ folder, paths }) => repositoryFiles(folder, paths)).filter(isTextFile).flatMap(readText);
}

// A file not committed yet is still published once it is: the guide itself, before its first commit.
function repositoryFiles(folder: string, paths: readonly string[]): string[] {
  if (!fs.existsSync(path.join(folder, '.git'))) return [];
  const listing = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...paths], { cwd: folder, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return listing
    .split('\0')
    .filter((file) => file !== '')
    .map((file) => path.join(folder, file));
}

function tutorialRepositories(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(folder, entry.name));
}

function readText(file: string): LinkedFile[] {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat === undefined || !stat.isFile()) return [];
  return [{ file, text: fs.readFileSync(file, 'utf8') }];
}
