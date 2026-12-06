import * as path from 'node:path';

export function projectedPath(file: string, moves: ReadonlyMap<string, string>): string {
  return moves.get(file) ?? file;
}

function sourceFolders(files: readonly string[]): Set<string> {
  return new Set(files.filter((file) => file.startsWith('src/')).map((file) => path.posix.dirname(file).slice('src'.length)));
}

export function testsLeftBehind(files: readonly string[], moves: ReadonlyMap<string, string>): string[] {
  const foldersBefore = sourceFolders(files);
  const foldersAfter = sourceFolders(files.map((file) => projectedPath(file, moves)));
  return files.filter((file) => {
    if (!file.startsWith('test/') || moves.has(file)) return false;
    const folder = path.posix.dirname(file).slice('test'.length);
    return foldersBefore.has(folder) && !foldersAfter.has(folder);
  });
}
