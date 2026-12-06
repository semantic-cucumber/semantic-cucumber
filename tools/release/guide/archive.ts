/** A remote's references as `git ls-remote` prints them: `<commit>\t<ref>` per line. */
export function referencesOf(listing: string): Map<string, string> {
  return new Map(
    listing
      .split('\n')
      .map((line) => line.split('\t'))
      .filter((parts): parts is [string, string] => parts.length === 2)
      .filter(([, ref]) => ref.startsWith('refs/heads/') || ref.startsWith('refs/tags/'))
      .map(([commit, ref]) => [ref, commit]),
  );
}

/** The branches and tags of the source the archive lacks, or holds at another commit. */
export function missingFromArchive(source: ReadonlyMap<string, string>, archive: ReadonlyMap<string, string>): string[] {
  return [...source].filter(([ref, commit]) => archive.get(ref) !== commit).map(([ref, commit]) => `${ref} ${commit.slice(0, 9)} ${archive.has(ref) ? `is ${archive.get(ref)!.slice(0, 9)} in the archive` : 'is not in the archive'}`);
}

/** The branches of this machine as the archive files them: apart, since origin's own carry the same names. */
export function underLocal(references: ReadonlyMap<string, string>): Map<string, string> {
  return new Map([...references].filter(([ref]) => ref.startsWith('refs/heads/')).map(([ref, commit]) => [ref.replace('refs/heads/', 'refs/heads/local/'), commit]));
}
