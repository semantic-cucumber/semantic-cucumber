import { createRequire } from 'node:module';
import path from 'node:path';
import type ts from 'typescript';

export type TypeScript = typeof ts;

let typescriptOfTheProject: TypeScript | undefined;

// Loaded at the first file written, never with the command line: a run, a check and the language server start without
// its cost, and a project without it loses the assistants alone. It is the TypeScript of the project, a peer.
export function loadedTypeScript(): TypeScript {
  if (typescriptOfTheProject !== undefined) return typescriptOfTheProject;
  try {
    typescriptOfTheProject = createRequire(path.join(process.cwd(), 'package.json'))('typescript') as TypeScript;
  } catch {
    throw new Error('TypeScript is not installed in this project: writing in a source file needs it. Install typescript, 5.4 or later.');
  }
  return typescriptOfTheProject;
}
