import { build, type Plugin } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { clientBundleEntryFiles } from '../../packages/cucumber/build/report-client-text';

const PACKAGES_FOLDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packages');

interface Manifest {
  readonly private?: boolean;
  readonly files?: readonly string[];
  readonly dependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
}

interface BuildConfig {
  readonly entry: Record<string, string>;
  readonly external?: readonly (string | RegExp)[];
}

function manifestOf(folder: string): Manifest {
  return JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')) as Manifest;
}

function publishedPackages(): string[] {
  return fs
    .readdirSync(PACKAGES_FOLDER)
    .filter((name) => fs.existsSync(path.join(PACKAGES_FOLDER, name, 'tsup.config.ts')) && manifestOf(path.join(PACKAGES_FOLDER, name)).private !== true)
    .sort();
}

function externalizedLikeTsup(manifest: Manifest, config: BuildConfig): Plugin {
  const declared = [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})];
  const isOutside = (specifier: string): boolean =>
    declared.some((name) => specifier === name || specifier.startsWith(`${name}/`)) ||
    (config.external ?? []).some((rule) => (typeof rule === 'string' ? specifier === rule || specifier.startsWith(`${rule}/`) : rule.test(specifier)));
  return {
    name: 'externalized-like-tsup',
    setup(builder) {
      builder.onResolve({ filter: /^virtual:/ }, (args) => ({ path: args.path, namespace: 'inlined-text' }));
      builder.onLoad({ filter: /.*/, namespace: 'inlined-text' }, () => ({ contents: '', loader: 'text' }));
      builder.onResolve({ filter: /^[^./]/ }, (args) => (isOutside(args.path) ? { path: args.path, external: true } : undefined));
    },
  };
}

function packageNameOf(input: string): string | undefined {
  // The last `node_modules` names the package: a nested copy is a package of its own.
  const match = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(input);
  return match?.[1];
}

async function embeddedPackagesOf(name: string): Promise<string[]> {
  const folder = path.join(PACKAGES_FOLDER, name);
  const config = (await import(pathToFileURL(path.join(folder, 'tsup.config.ts')).href)).default as BuildConfig;
  const entries = Object.values(config.entry).map((entry) => path.join(folder, entry));
  const result = await build({
    entryPoints: name === 'cucumber' ? [...entries, ...clientBundleEntryFiles()] : entries,
    absWorkingDir: folder,
    bundle: true,
    write: false,
    metafile: true,
    platform: 'node',
    format: 'esm',
    outdir: 'out',
    loader: { '.css': 'text' },
    jsx: 'automatic',
    jsxImportSource: 'preact',
    logLevel: 'silent',
    plugins: [externalizedLikeTsup(manifestOf(folder), config)],
  });
  const bundled = Object.keys(result.metafile.inputs).map(packageNameOf).filter((found): found is string => found !== undefined);
  // The parser of TypeScript is embedded as a file of its own, which no bundle imports.
  return [...new Set([...bundled, ...(name === 'cucumber' ? ['typescript'] : [])])].sort();
}

function noticesOf(name: string): string {
  const file = path.join(PACKAGES_FOLDER, name, 'THIRD-PARTY-NOTICES');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

describe('the third-party code a published package embeds', () => {
  it('is found in the bundle, the packages it pulls in with it', async () => {
    expect(await embeddedPackagesOf('cucumber')).toEqual(expect.arrayContaining(['preact', 'yaml', 'vscode-languageserver', 'vscode-jsonrpc']));
  });

  it.each(publishedPackages())('comes with its notice in %s', async (name) => {
    const notices = noticesOf(name);

    expect((await embeddedPackagesOf(name)).filter((embedded) => !notices.includes(`\n${embedded} (`))).toEqual([]);
  });
});
