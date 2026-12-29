import { blankCommentsAndStrings, lineAt } from './source-text';

export interface ImportedName {
  readonly importedName: string;
  readonly localName: string;
  readonly from: string;
  /** The line its import starts at. */
  readonly line: number;
}

const IDENTIFIER = String.raw`[\p{L}_$][\p{L}\p{N}_$]*`;
const IMPORT = new RegExp(String.raw`(?<![\p{L}\p{N}_$.])import(?![\p{L}\p{N}_$])\s*(?:type\s+(?!from\b))?(${IDENTIFIER})?\s*,?\s*(?:\{([^}]*)\})?\s*from(?![\p{L}\p{N}_$])`, 'gu');
const MODULE = /\s*(['"])([^'"\r\n]+)\1/y;

/** Each name a file imports, by default or among others. An import written in a comment or a string is none. */
export function importedNamesIn(source: string): ImportedName[] {
  return [...blankCommentsAndStrings(source).matchAll(IMPORT)].flatMap((match) => {
    const from = moduleAt(source, match.index + match[0].length);
    if (from === undefined) return [];
    const line = lineAt(source, match.index);
    const [, byDefault, among = ''] = match;
    const defaultName = byDefault === undefined ? [] : [{ importedName: byDefault, localName: byDefault, from, line }];
    return [...defaultName, ...namesAmong(among).map((name) => ({ ...name, from, line }))];
  });
}

function moduleAt(source: string, index: number): string | undefined {
  MODULE.lastIndex = index;
  return MODULE.exec(source)?.[2];
}

function namesAmong(names: string): Pick<ImportedName, 'importedName' | 'localName'>[] {
  return names.split(',').flatMap((part) => {
    const [importedName = '', localName = importedName] = part.trim().replace(/^type\s+(?!as\b)/u, '').split(/\s+as\s+/u);
    return importedName === '' ? [] : [{ importedName, localName }];
  });
}
