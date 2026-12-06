import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';

/**
 * The browser build of rrweb-snapshot is inlined as text at build time rather than read from
 * `node_modules` at run time: corpora install the lib through yalc and `npm ci`, and a runtime
 * dependency they do not declare would break their install.
 */
export const RRWEB_BUNDLE_MODULE = 'virtual:rrweb-snapshot-bundle';

const RRWEB_COPYRIGHT = 'Copyright (c) 2018 Contributors (https://github.com/rrweb-io/rrweb/graphs/contributors)';

/** The MIT license asks for its notice in every copy: our dist and each report that embeds the bundle. */
export function withLicenseNotice(bundle: string, version: string): string {
  return `/*! rrweb-snapshot ${version} | MIT License | ${RRWEB_COPYRIGHT} */\n${bundle}`;
}

function readRrwebBundle(): string {
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const entry = require.resolve('rrweb-snapshot');
  const distFolder = path.dirname(entry);
  const { version } = JSON.parse(fs.readFileSync(path.join(distFolder, '..', 'package.json'), 'utf8')) as { version: string };
  const bundle = fs.readFileSync(path.join(distFolder, 'rrweb-snapshot.umd.min.cjs'), 'utf8');
  return withLicenseNotice(bundle, version);
}

/** For tsup (esbuild): every package that bundles `@semantic-cucumber/replay` sources needs it. */
export const rrwebBundleEsbuildPlugin = {
  name: 'rrweb-bundle-text',
  setup(build: {
    onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void;
    onLoad: (options: { filter: RegExp; namespace: string }, callback: () => { contents: string; loader: 'text' }) => void;
  }): void {
    build.onResolve({ filter: /^virtual:rrweb-snapshot-bundle$/ }, (args) => ({ path: args.path, namespace: 'rrweb-bundle' }));
    build.onLoad({ filter: /.*/, namespace: 'rrweb-bundle' }, () => ({ contents: readRrwebBundle(), loader: 'text' }));
  },
};

/** For Vitest (Vite), which runs the sources directly. */
export const rrwebBundleVitePlugin = {
  name: 'rrweb-bundle-text',
  enforce: 'pre' as const,
  resolveId(id: string): string | undefined {
    return id === RRWEB_BUNDLE_MODULE ? `\0${RRWEB_BUNDLE_MODULE}` : undefined;
  },
  load(id: string): string | undefined {
    return id === `\0${RRWEB_BUNDLE_MODULE}` ? `export default ${JSON.stringify(readRrwebBundle())};` : undefined;
  },
};
