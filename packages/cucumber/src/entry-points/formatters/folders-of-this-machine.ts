import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { MachineFolders, WithoutMachineFolders } from '../../support/text/machine-folders';
import { withoutMachineFolders } from '../../support/text/machine-folders';

/** Under the name each folder is given and the one the system resolves it to, a link followed. */
export function withoutTheFoldersOfThisMachine(project: string): WithoutMachineFolders {
  const repository = repositoryOf(project);
  const asGiven: MachineFolders = { project, home: os.homedir(), ...(repository === undefined ? {} : { repository }) };
  const asResolved: MachineFolders = { project: resolved(project), home: resolved(os.homedir()), ...(repository === undefined ? {} : { repository: resolved(repository) }) };
  const [withoutGiven, withoutResolved] = [withoutMachineFolders(asGiven), withoutMachineFolders(asResolved)];
  return (value) => withoutGiven(withoutResolved(value));
}

// Looked for rather than asked to git, which refuses to read a repository another user owns, as a CI often mounts it.
function repositoryOf(project: string): string | undefined {
  for (let folder = project; ; folder = path.dirname(folder)) {
    if (fs.existsSync(path.join(folder, '.git'))) return folder;
    if (path.dirname(folder) === folder) return undefined;
  }
}

function resolved(folder: string): string {
  try {
    return fs.realpathSync(folder);
  } catch {
    return folder;
  }
}
