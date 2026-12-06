/**
 * Checks that the archive holds every branch and tag of the source, and every local branch under local/, at the same
 * commit, before the source is deleted:
 *   npx tsx tools/release/guide/check-archive.ts <source remote> <archive remote>
 */
import { execFileSync } from 'node:child_process';
import { missingFromArchive, referencesOf, underLocal } from './archive';

const [source, archive] = process.argv.slice(2);
if (source === undefined || archive === undefined) throw new Error('Usage: check-archive <source remote> <archive remote>');

const listed = (remote: string) => referencesOf(execFileSync('git', ['ls-remote', remote], { encoding: 'utf8' }));
const sourceReferences = listed(source);
const localBranches = underLocal(referencesOf(execFileSync('git', ['for-each-ref', '--format=%(objectname)%09%(refname)', 'refs/heads'], { encoding: 'utf8' })));
const archived = listed(archive);
const missing = [...missingFromArchive(sourceReferences, archived), ...missingFromArchive(localBranches, archived)];
if (missing.length > 0) {
  console.error(`The archive is incomplete:\n${missing.map((line) => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
console.log(`The archive holds the ${sourceReferences.size} branches and tags of ${source} and the ${localBranches.size} local branches, each at the same commit.`);
