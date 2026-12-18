import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

/**
 * The components' browser scripts, bundled from their entries and inlined as text at build time, as rrweb's is: a
 * page carries its script, Preact included (fiche 158, principle 8). One for the report of a run, one for the server's
 * pages (§9 point 9), each with its own screens.
 */
const BUNDLES: Readonly<Record<string, string>> = {
  'virtual:report-client-bundle': '../src/report/shell/start/report-entry.ts',
  'virtual:server-page-client-bundle': '../src/report/shell/start/server-page-entry.ts',
};

function entryFileOf(module: string): string {
  return fileURLToPath(new URL(BUNDLES[module]!, import.meta.url));
}

export function clientBundleEntryFiles(): string[] {
  return Object.keys(BUNDLES).map(entryFileOf);
}

function bundleOf(module: string): string {
  const result = buildSync({
    entryPoints: [entryFileOf(module)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    // Whitespace kept: `a && gt(b)`, never `a&&gt(b)`, whose `&gt` happy-dom would read as `>` (client-script.ts).
    minifyIdentifiers: true,
    minifySyntax: true,
    jsx: 'automatic',
    jsxImportSource: 'preact',
    write: false,
    logLevel: 'error',
  });
  return result.outputFiles[0]?.text ?? '';
}

const BUNDLE_FILTER = /^virtual:(report|server-page)-client-bundle$/;

/** For tsup (esbuild). */
export const reportClientBundleEsbuildPlugin = {
  name: 'report-client-text',
  setup(build: {
    onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }) => void;
    onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string; loader: 'text' }) => void;
  }): void {
    build.onResolve({ filter: BUNDLE_FILTER }, (args) => ({
      path: args.path,
      namespace: 'report-client',
    }));
    build.onLoad({ filter: /.*/, namespace: 'report-client' }, (args) => ({
      contents: bundleOf(args.path),
      loader: 'text',
    }));
  },
};

/** For Vitest (Vite), which runs the sources directly. */
export const reportClientBundleVitePlugin = {
  name: 'report-client-text',
  enforce: 'pre' as const,
  resolveId(id: string): string | undefined {
    return BUNDLE_FILTER.test(id) ? `\0${id}` : undefined;
  },
  load(id: string): string | undefined {
    return id.startsWith('\0') && BUNDLE_FILTER.test(id.slice(1)) ? `export default ${JSON.stringify(bundleOf(id.slice(1)))};` : undefined;
  },
};
