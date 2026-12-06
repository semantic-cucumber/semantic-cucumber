import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { writeApplicationSites } from './application-site';

// Run by vite-node with the root Vitest configuration: the library's pages import their template as text.
const ROOT = resolve(import.meta.dirname, '../..');
// The runs this machine kept of each service: the page is what Pages would publish of them.
const MACHINE_STORE = join(homedir(), 'Library/Application Support/semantic-cucumber/store');
const BRANCH = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();

const out = resolve(process.argv[2] ?? join(ROOT, '../semantic-cucumber-site/src/assets/gallery/demo-shop'));
const services = writeApplicationSites(MACHINE_STORE, 'demo-shop', BRANCH, out);
console.log(`Application demo-shop (${services.join(', ')}) written to ${out}, one folder per language`);
