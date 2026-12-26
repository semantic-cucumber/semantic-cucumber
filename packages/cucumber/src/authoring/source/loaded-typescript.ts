import { createRequire } from 'node:module';
import path from 'node:path';
import type ts from 'typescript';
import { libraryPackageRoot } from '../../support/library-root';

export type TypeScript = typeof ts;

/** The parser the build embeds beside its bundles, from the package's folder; the sources read the repository's. */
declare const __SEMANTIC_CUCUMBER_TYPESCRIPT__: string | undefined;
const TYPESCRIPT = typeof __SEMANTIC_CUCUMBER_TYPESCRIPT__ === 'string' ? __SEMANTIC_CUCUMBER_TYPESCRIPT__ : 'typescript';

let typescript: TypeScript | undefined;

/**
 * The TypeScript the library embeds, never the project's: from 7.0 on, `typescript` exports its version alone, and its
 * new API tells no syntax error of a file read by itself, which an import still being typed is recognized by. No
 * dependency on TypeScript 6 either: its `tsc` would take the place of the project's in `node_modules/.bin`.
 *
 * Loaded at the first file written, never with the command line: a run, a check and the language server start without
 * its cost.
 */
export function loadedTypeScript(): TypeScript {
  typescript ??= createRequire(path.join(libraryPackageRoot() ?? process.cwd(), 'package.json'))(TYPESCRIPT) as TypeScript;
  return typescript;
}
