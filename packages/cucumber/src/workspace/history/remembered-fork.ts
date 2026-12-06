import { gitRunner } from './git-run';
import { commitOfReference, gitDirectoryOf } from './git-files';
import { forkOf } from './track-fork';

// git answers it in two processes per branch, and the pages ask it of every project: asked again once a branch moved.
const known = new Map<string, string | undefined>();

/** When a branch of a folder's repository left `base`, as `forkOf` tells it; none for a track that is no branch there. */
export function rememberedForkOf(folder: string, track: string, base: string): string | undefined {
  const branch = commitOf(folder, track);
  const trunk = commitOf(folder, base);
  if (branch === undefined || trunk === undefined) return undefined;
  const key = `${gitDirectoryOf(folder) ?? folder}\u0000${track}\u0000${branch}\u0000${base}\u0000${trunk}`;
  if (!known.has(key)) known.set(key, forkOf(gitRunner(folder), track, base));
  return known.get(key);
}

/** The branch as checked out here, else as last fetched from `origin`, as `forkOf` reads it. */
function commitOf(folder: string, name: string): string | undefined {
  return commitOfReference(folder, `refs/heads/${name}`) ?? commitOfReference(folder, `refs/remotes/origin/${name}`);
}
