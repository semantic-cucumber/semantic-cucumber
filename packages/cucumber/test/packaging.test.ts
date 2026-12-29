import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as {
  files?: string[];
  bin?: Record<string, string>;
  exports?: Record<string, Record<string, Record<string, string>>>;
  typesVersions?: Record<string, Record<string, string[]>>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
};

/**
 * `@cucumber/cucumber` in `dependencies` installs a nested copy in the consuming project: the facade registers the
 * steps on *its* instance while the runner is the project's, and Cucumber refuses everything ("You're calling functions
 * on an instance of Cucumber that isn't running"). Only the project's Cucumber may exist, hence the peer dependency.
 */
describe('packaging', () => {
  it('declares Cucumber as a peer dependency', () => {
    expect(manifest.peerDependencies?.['@cucumber/cucumber']).toBeDefined();
  });

  // Imported at run time: an optional peer is neither installed nor warned about by npm, and loading
  // the library then fails on Node's bare "Cannot find package".
  it('declares system as a required peer', () => {
    expect(manifest.peerDependencies?.['@semantic-cucumber/system']).toBeDefined();
    expect(manifest.peerDependenciesMeta?.['@semantic-cucumber/system']?.optional).not.toBe(true);
  });

  it('never ships Cucumber as a direct dependency', () => {
    expect(manifest.dependencies?.['@cucumber/cucumber']).toBeUndefined();
  });

  it('keeps Cucumber as a dev dependency, for our own tests', () => {
    expect(manifest.devDependencies?.['@cucumber/cucumber']).toBeDefined();
  });

  // The docs ship with the package so the installed version documents itself.
  // Source maps point at src/, which is not published: a stack trace named files that do not exist.
  it('publishes only the compiled output, the binary, the docs and the third-party notices, without the source maps', () => {
    expect(manifest.files).toEqual(['dist', 'bin', 'THIRD-PARTY-NOTICES', '!dist/**/*.map']);
  });

  // A CommonJS Cucumber project cannot import a pure ESM package (TS1479, and Node too). Types are declared PER
  // CONDITION: the package is "type: module", so a single "types" resolves the ESM declaration from a CommonJS
  // project and TS1479 comes back while execution works. It only shows when the consuming project compiles.
  it('is consumable from ESM and CommonJS alike, types included', () => {
    expect(manifest.exports?.['.']).toEqual({
      import: { types: './dist/index.d.ts', default: './dist/index.js' },
      require: { types: './dist/index.d.cts', default: './dist/index.cjs' },
    });
  });

  // The static analysis must read Gherkin and match expressions exactly as the engine does, hence Cucumber's own
  // parsers. `@semantic-cucumber/sequence-format` (the trace format) stays a devDependency inlined by the bundler:
  // otherwise a corpus `npm ci` would look for a package missing from the registry.
  // `@inquirer/prompts` is the one deliberate exception: the menus of `generate`, loaded only
  // when a question is asked in a terminal, never by the library itself.
  // `@cucumber/tag-expressions` evaluates a stack's tags as Cucumber does: already in every
  // corpus, under `@cucumber/cucumber`.
  // `elkjs` lays out the map of an application, pinned: its in-process worker is called directly.
  it('depends at run time only on the Cucumber parsers, the generate menus and the layout of the map', () => {
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual([
      '@cucumber/cucumber-expressions',
      '@cucumber/gherkin',
      '@cucumber/messages',
      '@cucumber/tag-expressions',
      '@inquirer/core',
      '@inquirer/prompts',
      'elkjs',
    ]);
    expect(manifest.dependencies?.['elkjs']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.devDependencies?.['@semantic-cucumber/sequence-format']).toBeDefined();
  });

  it('exposes the binary under a short name, independent of the package name', () => {
    expect(manifest.bin).toEqual({ 'semantic-cucumber': './bin/semantic-cucumber.js' });
  });

  // `moduleResolution: node10` reads no `exports`: without typesVersions, the entry resolves for Node and not for it.
  it('offers the entry of the front to every way of resolving it', () => {
    expect(manifest.exports?.['./front']).toEqual({
      import: { types: './dist/front.d.ts', default: './dist/front.js' },
      require: { types: './dist/front.d.cts', default: './dist/front.cjs' },
    });
    expect(manifest.typesVersions).toEqual({ '*': { front: ['./dist/front.d.ts'] } });
  });
});
