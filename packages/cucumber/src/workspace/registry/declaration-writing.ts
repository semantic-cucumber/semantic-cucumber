import { CONFIGURATION_FILE } from '../../configuration/project/schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { DeclarationFileError, withDeclaration, type DeclaredKey } from './declaration-file';

/** A project as the server writes in it: where its file is, and what it declares today. */
export interface DeclaringProject {
  readonly id: string;
  readonly name: string;
  readonly path: string;
}

/** One line to write in a project's file: a key and its value — none to take the line out. */
export interface Declaration {
  readonly key: DeclaredKey;
  readonly value?: string;
}

/** A file written, and what became of it: a file left with nothing to declare goes. */
export interface WrittenFile {
  readonly project: DeclaringProject;
  readonly file: string;
  /** `unchanged`: the file already said it, and is left untouched — a list of files to commit leaves it out. */
  readonly outcome: 'created' | 'changed' | 'deleted' | 'unchanged';
}

/** A project whose file is left as it is, and why: nothing at all was written. */
export class DeclarationRefused extends Error {
  constructor(
    readonly project: DeclaringProject,
    readonly reason: string,
  ) {
    super(`${project.name}: ${reason}`);
  }
}

/**
 * Writes lines in the projects' files, all or none: every file is read and edited in memory first, so that a file
 * that cannot be changed leaves the others as they were — half an application would be worse than none. A
 * project's lines are written in their order, each first among the keys: the last one written comes first.
 */
export function writeDeclarations(changes: readonly { readonly project: DeclaringProject; readonly declarations: readonly Declaration[] }[]): WrittenFile[] {
  const edits = changes.map(({ project, declarations }) => {
    const file = path.join(project.path, CONFIGURATION_FILE);
    const former = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
    try {
      const text = declarations.reduce<string | undefined>((current, { key, value }) => withDeclaration(current, key, value), former);
      return { project, file, text, outcome: text === former ? ('unchanged' as const) : text === undefined ? ('deleted' as const) : former === undefined ? ('created' as const) : ('changed' as const) };
    } catch (error) {
      if (error instanceof DeclarationFileError) throw new DeclarationRefused(project, `${CONFIGURATION_FILE} left as it is: ${error.message}`);
      throw error;
    }
  });
  for (const edit of edits) {
    if (edit.outcome === 'unchanged') continue;
    if (edit.text === undefined) fs.rmSync(edit.file, { force: true });
    else fs.writeFileSync(edit.file, edit.text);
  }
  return edits.map(({ project, file, outcome }) => ({ project, file, outcome }));
}
