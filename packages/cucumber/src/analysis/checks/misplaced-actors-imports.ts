import path from 'node:path';
import type { InfraRead } from '../declarations/infra';
import { SEMANTIC_TYPES_FILE } from '../sources/generated-types-file';
import { importedNamesIn, type ImportedName } from '../sources/imported-names';
import { ACTORS_NAMES, actorsModuleOf, isActorsModule } from '../../support/module-specifier';

/** One import, of `Actors` or of the type of a person, taken from the entry of the other kind of suite. */
export interface MisplacedActorsImport {
  readonly file: string;
  readonly line: number;
  readonly names: readonly string[];
  /** What the suite is, whose actors `expected` names the module of. */
  readonly shape: NonNullable<InfraRead['shape']>;
  readonly expected: string;
}

/** `Actors` imported on a front from the entry of a back, or the reverse. An infra that tells neither tells nothing here. */
export function misplacedActorsImports(files: readonly { readonly relative: string; readonly source: string }[], shape: InfraRead['shape']): MisplacedActorsImport[] {
  if (shape === undefined) return [];
  const expected = actorsModuleOf(shape);
  // The generated types follow init.ts: they are written again once it is corrected.
  return files
    .filter(({ relative }) => path.basename(relative) !== SEMANTIC_TYPES_FILE)
    .flatMap(({ relative, source }) => {
      const misplaced = importedNamesIn(source).filter(({ importedName, from }) => ACTORS_NAMES.includes(importedName) && isActorsModule(from) && from !== expected);
      return [...byLine(misplaced)].map(([line, names]) => ({ file: relative, line, names, shape, expected }));
    });
}

function byLine(imported: readonly ImportedName[]): Map<number, string[]> {
  const lines = new Map<number, string[]>();
  for (const { line, importedName } of imported) lines.set(line, [...(lines.get(line) ?? []), importedName]);
  return lines;
}
