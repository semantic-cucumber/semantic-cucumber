import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { publishedDeclarationsOf } from './published-declarations';
import { PUBLISHED, releasedManifest, strayFiles, typedSubpaths, unreachableImports, versionOfTag, type Manifest } from './released-manifest';

const root = path.resolve(import.meta.dirname, '../..');
const manifestOf = (name: string): string => path.join(root, 'packages', name, 'package.json');

/**
 * The steps of a release, run from the root with `npx tsx tools/release/cli.ts <command>`:
 *   version <tag>   writes the tag's version in the published manifests, and their ranges to one another;
 *   check-pack      fails when an archive would carry a file outside dist, bin and the notices, or types that
 *                   import a package of the lib that is never published, or an entry below a package root;
 *   order           prints the published packages in the order to publish them.
 */
function main([command, argument]: string[]): void {
  if (command === 'version' && argument !== undefined) {
    const version = versionOfTag(argument);
    for (const name of PUBLISHED) {
      const manifest = JSON.parse(fs.readFileSync(manifestOf(name), 'utf8')) as Manifest;
      fs.writeFileSync(manifestOf(name), `${JSON.stringify(releasedManifest(manifest, version), null, 2)}\n`);
    }
    console.log(`${PUBLISHED.length} packages at ${version}.`);
    return;
  }
  if (command === 'check-pack') {
    const strays = PUBLISHED.flatMap((name) => {
      const [packed] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: path.join(root, 'packages', name), encoding: 'utf8' })) as { files: { path: string }[] }[];
      return strayFiles((packed?.files ?? []).map((file) => file.path)).map((file) => `${name}: ${file}`);
    });
    if (strays.length > 0) throw new Error(`Files that should not be published:\n${strays.join('\n')}`);
    const typed = new Set(PUBLISHED.flatMap((name) => [...typedSubpaths(JSON.parse(fs.readFileSync(manifestOf(name), 'utf8')) as Manifest)]));
    const unreachable = PUBLISHED.flatMap((name) => unreachableImports(publishedDeclarationsOf(name), typed).map((imported) => `${name}: its types import ${imported}`));
    if (unreachable.length > 0) throw new Error(`Packages or entries a user cannot reach, imported by published types:\n${unreachable.join('\n')}`);
    console.log('The archives hold only what is published, and their types import only entries of published packages that every resolution reaches.');
    return;
  }
  if (command === 'order') {
    console.log(PUBLISHED.join(' '));
    return;
  }
  throw new Error('Usage: release version <tag> | check-pack | order');
}

main(process.argv.slice(2));
