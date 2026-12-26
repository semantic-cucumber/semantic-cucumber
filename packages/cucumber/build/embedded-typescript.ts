import { transformSync } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/** Where the build leaves the parser of TypeScript, from the package's folder: a file of its own, loaded only to write. */
export const EMBEDDED_TYPESCRIPT = './dist/vendor/typescript.cjs';

/** The last TypeScript that parses in JavaScript, minified: from 7.0 on, the compiler is a native program. */
export function embedTypeScript(packageFolder: string): void {
  const source = createRequire(import.meta.url).resolve('typescript');
  const { version } = JSON.parse(readFileSync(path.join(path.dirname(source), '../package.json'), 'utf8')) as { version: string };
  if (Number.parseInt(version, 10) >= 7) throw new Error(`TypeScript ${version} has no parser to embed: build with TypeScript 6.`);
  const file = path.join(packageFolder, EMBEDDED_TYPESCRIPT);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, transformSync(readFileSync(source, 'utf8'), { minify: true, platform: 'node', format: 'cjs', legalComments: 'inline' }).code);
}
