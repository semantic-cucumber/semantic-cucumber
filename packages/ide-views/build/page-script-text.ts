import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

const VIRTUAL_SCRIPT = /^virtual:ide-views-script\/([a-z-]+)$/;

function entryFileOf(module: string): string {
  const page = VIRTUAL_SCRIPT.exec(module)?.[1];
  if (page === undefined) throw new Error(`${module} names no script of a page`);
  return fileURLToPath(new URL(`../src/scripts/${page}.ts`, import.meta.url));
}

// A page carries its script inline, under the nonce of its content security policy: the editor needs no other file.
function scriptOf(module: string): string {
  const result = buildSync({
    entryPoints: [entryFileOf(module)],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    write: false,
    logLevel: 'error',
  });
  const script = result.outputFiles[0];
  if (script === undefined) throw new Error(`${module} compiled to nothing`);
  return script.text;
}

// tsup brings an esbuild of its own, whose plugin type the root one does not match: the plugin names only what it uses of a build.
interface PluginBuild {
  onResolve(options: { filter: RegExp }, callback: (args: { path: string }) => { path: string; namespace: string }): void;
  onLoad(options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => { contents: string; loader: 'text' }): void;
}

export const pageScriptEsbuildPlugin = {
  name: 'ide-views-page-script',
  setup(build: PluginBuild): void {
    build.onResolve({ filter: VIRTUAL_SCRIPT }, (args) => ({ path: args.path, namespace: 'ide-views-page-script' }));
    build.onLoad({ filter: /.*/, namespace: 'ide-views-page-script' }, (args) => ({ contents: scriptOf(args.path), loader: 'text' }));
  },
};

export const pageScriptVitePlugin = {
  name: 'ide-views-page-script',
  enforce: 'pre' as const,
  resolveId(id: string): string | undefined {
    return VIRTUAL_SCRIPT.test(id) ? `\0${id}` : undefined;
  },
  load(id: string): string | undefined {
    return id.startsWith('\0') && VIRTUAL_SCRIPT.test(id.slice(1)) ? `export default ${JSON.stringify(scriptOf(id.slice(1)))};` : undefined;
  },
};
