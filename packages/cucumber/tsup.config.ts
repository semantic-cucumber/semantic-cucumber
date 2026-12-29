import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'esbuild';
import { defineConfig } from 'tsup';
import { rrwebBundleEsbuildPlugin } from '../replay/build/rrweb-bundle-text';
import { EMBEDDED_TYPESCRIPT, embedTypeScript } from './build/embedded-typescript';
import { PUBLISHED_SCHEMA } from './src/configuration/project/schema/published-schema';
import { reportClientBundleEsbuildPlugin } from './build/report-client-text';

// Resolved from this file rather than from the working folder: the third-party notices test imports it from the root.
const PACKAGE_FOLDER = path.dirname(fileURLToPath(import.meta.url));
/**
 * ESM and CommonJS both: many Cucumber suites are CommonJS, and a refused `import` is an immediate dropout. Cucumber
 * itself publishes a dual map. `@cucumber/cucumber` stays external: only one instance may exist, the project's.
 */
const MANIFEST = JSON.parse(readFileSync(path.join(PACKAGE_FOLDER, 'package.json'), 'utf8')) as { version: string; peerDependencies?: Record<string, string> };
const VERSION = MANIFEST.version;

/** A digest of every file below the folders, in a stable order: the same sources give the same build. */
function digestOf(folders: readonly string[]): string {
  const hash = createHash('sha256');
  const files = (folder: string): string[] =>
    readdirSync(path.join(PACKAGE_FOLDER, folder), { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name))
      .flatMap((entry) => (entry.isDirectory() ? files(path.join(folder, entry.name)) : [path.join(folder, entry.name)]));
  for (const file of folders.flatMap(files)) hash.update(file).update(readFileSync(path.join(PACKAGE_FOLDER, file)));
  return hash.digest('hex').slice(0, 12);
}

/** The entry of the front loads the library beside it: bundled in, it would be a second copy, blind to the first. */
const frontOnTheLibrary: Plugin = {
  name: 'front-on-the-library',
  setup(build) {
    const library = build.initialOptions.format === 'cjs' ? './index.cjs' : './index.js';
    build.onResolve({ filter: /^\.\.\/index$/ }, ({ importer }) => (path.basename(importer) === 'front.ts' ? { path: library, external: true } : undefined));
  },
};

export default defineConfig({
  // One entry for the library: tsup bundles each entry on its own, so two entries sharing a module would hold two
  // copies of it, and two sets of singletons blind to each other. The formatters Cucumber loads by their subpath only
  // import pure analysis code, whose copy is harmless.
  entry: {
    index: 'src/index.ts',
    front: 'src/entry-points/front.ts',
    'cli/main': 'src/entry-points/cli/main.ts',
    'report/execution-report': 'src/entry-points/formatters/execution-report.ts',
    'report/run-summary-formatter': 'src/entry-points/formatters/run-summary-formatter.ts',
    // What an IDE's client compiles against: types and constants, no import.
    'lsp/protocol': 'src/entry-points/lsp/protocol.ts',
  },
  format: ['esm', 'cjs'],
  // The report's stylesheets are real CSS files, inlined as text: the source stays readable, the `dist` a string.
  loader: { '.css': 'text' },
  dts: { compilerOptions: { stripInternal: true } },
  clean: true,
  onSuccess: async () => {
    writeFileSync(path.join(PACKAGE_FOLDER, 'dist/schema.json'), `${JSON.stringify(PUBLISHED_SCHEMA, null, 2)}\n`);
    embedTypeScript(PACKAGE_FOLDER);
  },
  sourcemap: true,
  // `system` stays external and is imported at run time (combinators, drivers): a required peer, so
  // that only one instance of each system exists, the one Node resolves in the project.
  external: ['@cucumber/cucumber', '@semantic-cucumber/system'],
  // `@semantic-cucumber/replay` (a dev dependency, like sequence-format) is bundled with the rrweb text it embeds.
  esbuildPlugins: [rrwebBundleEsbuildPlugin, reportClientBundleEsbuildPlugin, frontOnTheLibrary],
  // yaml's Node build is CommonJS and requires `process`, which the ESM bundle cannot do: its ESM build is bundled.
  esbuildOptions(options) {
    options.alias = { ...options.alias, yaml: path.join(path.dirname(createRequire(import.meta.url).resolve('yaml/package.json')), 'browser/index.js') };
  },
  // The language server's libraries are CommonJS and require Node's modules: the ESM bundle gives them `require`.
  banner: ({ format }) => (format === 'esm' ? { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" } : {}),
  // The one server tells its version to the commands that look for it.
  define: {
    __SEMANTIC_CUCUMBER_VERSION__: JSON.stringify(VERSION),
    __SEMANTIC_CUCUMBER_TYPESCRIPT__: JSON.stringify(EMBEDDED_TYPESCRIPT),
    // The system a release requires exactly: the run refuses another one, which pnpm installs on a warning.
    __SEMANTIC_CUCUMBER_SYSTEM_RANGE__: JSON.stringify(MANIFEST.peerDependencies?.['@semantic-cucumber/system'] ?? '*'),
    // A repository's pages are generated again when the build that rendered them changes.
    __SEMANTIC_CUCUMBER_BUILD__: JSON.stringify(`${VERSION}+${digestOf(['src', '../sequence-format/src'])}`),
  },
});
