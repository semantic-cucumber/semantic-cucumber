const PATH_LITERAL = /(['"])((?:src|test|packages)\/[^'"\n]+)\1/g;
const CODE_EXTENSION = /\.tsx?$/;

function movedLiteral(file: string, moves: ReadonlyMap<string, string>): string | undefined {
  const exact = moves.get(file);
  if (exact !== undefined) return exact;
  if (CODE_EXTENSION.test(file)) return undefined;
  return moves.get(`${file}.ts`)?.replace(CODE_EXTENSION, '');
}

export function rewrittenPathLiterals(text: string, moves: ReadonlyMap<string, string>): string {
  return text.replace(PATH_LITERAL, (literal, quote: string, file: string) => {
    const moved = movedLiteral(file, moves);
    return moved === undefined ? literal : `${quote}${moved}${quote}`;
  });
}

function escapedForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionKey(file: string): string {
  return file.replace(/\.tsx?$/, '');
}

export function mentionedOldPaths(text: string, moves: ReadonlyMap<string, string>): string[] {
  return [...moves]
    .filter(([from, to]) => from !== to && new RegExp(`(?<![\\w-])${escapedForPattern(mentionKey(from))}(?![\\w/-])`).test(text))
    .map(([from]) => from);
}
