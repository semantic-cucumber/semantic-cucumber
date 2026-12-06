/**
 * Builds the public repository in a folder of its own, from what tools/public-repo/published.ts lists in the last commit, at the release's
 * version, in a single commit tagged with it:
 *   npx tsx tools/release/guide/export-public.ts <folder> <version> "<author name>" "<author email>"
 */
import fs from 'node:fs';
import path from 'node:path';
import { PUBLISHED_PATHS } from '../../public-repo/published';
import { PUBLISHED, releasedManifest, type Manifest } from '../released-manifest';
import { exportAsOneCommit } from './single-commit';

const [target, version, authorName, authorEmail] = process.argv.slice(2);
if (target === undefined || version === undefined || authorName === undefined || authorEmail === undefined) {
  throw new Error('Usage: export-public <folder> <version> "<author name>" "<author email>"');
}

const files = exportAsOneCommit({
  source: path.resolve(import.meta.dirname, '../../..'),
  target,
  published: PUBLISHED_PATHS,
  excluded: [],
  message: `semantic-cucumber ${version}`,
  tag: `v${version}`,
  author: { name: authorName, email: authorEmail },
  beforeCommit: (folder) => {
    for (const name of PUBLISHED) {
      const manifest = path.join(folder, 'packages', name, 'package.json');
      fs.writeFileSync(manifest, `${JSON.stringify(releasedManifest(JSON.parse(fs.readFileSync(manifest, 'utf8')) as Manifest, version), null, 2)}\n`);
    }
  },
});
console.log(`${files.length} files in ${path.resolve(target)}, one commit tagged v${version}, by ${authorName} <${authorEmail}>.`);
