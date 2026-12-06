/**
 * Checks that what is published sends its reader to the official addresses only, and carries the ones it must:
 *   npx tsx tools/release/guide/check-links.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { PUBLISHED } from '../released-manifest';
import { piecewiseLinks } from './link-replacement';
import { linkedFiles } from './linked-files';
import { manifestFaults, textFaults, type LinkedText } from './links';
import { OFFICIAL } from './official-links';
import { placesOf } from './places';

const places = placesOf();

function read(file: string): string {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

function siteContent(): string {
  const content = path.join(places.site, 'src/app/content');
  if (!fs.existsSync(content)) return '';
  return fs
    .readdirSync(content, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => read(path.join(content, file)))
    .join('\n');
}

const texts: LinkedText[] = [
  { file: 'README.md', text: read(path.join(places.lib, 'README.md')), requires: ['site', 'npm', 'marketplace', 'repository'] },
  { file: 'packages/cucumber/README.md', text: read(path.join(places.lib, 'packages/cucumber/README.md')), requires: ['site', 'marketplace', 'repository'] },
  { file: 'extension README.md', text: read(path.join(places.extension, 'README.md')), requires: ['site', 'npm'] },
  { file: 'site content', text: siteContent(), requires: ['npm', 'marketplace', 'repository'] },
];

const manifests = PUBLISHED.map((name) => {
  const file = path.join('packages', name, 'package.json');
  return { file, ...(JSON.parse(read(path.join(places.lib, file))) as object) };
});

const extension = JSON.parse(read(path.join(places.extension, 'package.json')) || '{}') as { homepage?: string; repository?: { url?: string }; private?: boolean };
const extensionFaults = [
  ...(extension.homepage === OFFICIAL.site ? [] : [`extension package.json: homepage is ${extension.homepage ?? 'missing'}, expected ${OFFICIAL.site}`]),
  ...(extension.repository?.url === `${OFFICIAL.extensionRepository}.git` ? [] : [`extension package.json: repository is ${extension.repository?.url ?? 'missing'}, expected ${OFFICIAL.extensionRepository}.git`]),
  ...(extension.private === true ? ['extension package.json: "private": true, which the Marketplace refuses'] : []),
];

const piecewise = linkedFiles(places).flatMap(({ file, text }) =>
  piecewiseLinks(text).map((link) => `${path.relative(path.dirname(places.lib), file)}: ${link} is joined to something else, a change of the official address would miss it`),
);

const faults = [...texts.flatMap(textFaults), ...manifests.flatMap(manifestFaults), ...extensionFaults, ...piecewise];
if (faults.length > 0) {
  console.error(`${faults.length} link(s) to fix:\n${faults.map((fault) => `  - ${fault}`).join('\n')}`);
  process.exit(1);
}
console.log('Every published text and manifest points to the official addresses.');
