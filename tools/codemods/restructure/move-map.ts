import * as path from 'node:path';

export interface MovePlan {
  folders: Readonly<Record<string, string>>;
  files: Readonly<Record<string, readonly string[]>>;
  tests: Readonly<Record<string, string>>;
}

export interface ExpandedMoves {
  moves: Map<string, string>;
  problems: string[];
}

function folderMoves(plan: MovePlan, files: readonly string[]): [string, string][] {
  return Object.entries(plan.folders).flatMap(([from, to]) =>
    (['src', 'test'] as const).flatMap((root) =>
      files.filter((file) => file.startsWith(`${root}/${from}/`)).map((file): [string, string] => [file, `${root}/${to}/${file.slice(root.length + from.length + 2)}`]),
    ),
  );
}

function isTestOf(testFile: string, sourceName: string): boolean {
  return path.posix.basename(testFile).startsWith(`${sourceName}.`);
}

function fileMoves(plan: MovePlan, files: readonly string[], problems: string[]): [string, string][] {
  return Object.entries(plan.files).flatMap(([destination, sources]) =>
    sources.flatMap((source): [string, string][] => {
      const sourceFile = `src/${source}.ts`;
      const name = path.posix.basename(source);
      if (!files.includes(sourceFile)) {
        if (!files.includes(`src/${destination}/${name}.ts`)) problems.push(`${sourceFile}: listed by the plan, not found`);
        return [];
      }
      const testFolder = path.posix.join('test', path.posix.dirname(source));
      const tests = files.filter((file) => path.posix.dirname(file) === testFolder && isTestOf(file, name));
      return [[sourceFile, `src/${destination}/${name}.ts`], ...tests.map((test): [string, string] => [test, `test/${destination}/${path.posix.basename(test)}`])];
    }),
  );
}

function testMoves(plan: MovePlan, files: readonly string[], problems: string[]): [string, string][] {
  return Object.entries(plan.tests).flatMap(([test, destination]): [string, string][] => {
    const testFile = `test/${test}`;
    const destinationFile = `test/${destination}/${path.posix.basename(test)}`;
    if (!files.includes(testFile)) {
      if (!files.includes(destinationFile)) problems.push(`${testFile}: listed by the plan, not found`);
      return [];
    }
    return [[testFile, destinationFile]];
  });
}

function collisionProblems(moves: Map<string, string>, files: readonly string[]): string[] {
  const sourcesByDestination = new Map<string, string[]>();
  for (const [from, to] of moves) sourcesByDestination.set(to, [...(sourcesByDestination.get(to) ?? []), from]);
  const problems: string[] = [];
  for (const [destination, sources] of sourcesByDestination) {
    if (sources.length > 1) problems.push(`${destination}: the destination of ${sources.join(' and ')}`);
    else if (files.includes(destination) && !moves.has(destination)) problems.push(`${destination}: the destination of ${sources[0]}, already taken`);
  }
  return problems;
}

export function expandedMoves(plan: MovePlan, files: readonly string[]): ExpandedMoves {
  const problems: string[] = [];
  const moves = new Map<string, string>();
  for (const [from, to] of [...folderMoves(plan, files), ...fileMoves(plan, files, problems), ...testMoves(plan, files, problems)]) {
    if (moves.has(from) && moves.get(from) !== to) problems.push(`${from}: sent to two places`);
    else moves.set(from, to);
  }
  return { moves, problems: [...problems, ...collisionProblems(moves, files)] };
}

function destinationWithinRoot(file: string): string {
  return file.replace(/^(src|test)\//, '');
}

export function movesInto(moves: ReadonlyMap<string, string>, folders: readonly string[]): Map<string, string> {
  return new Map([...moves].filter(([, to]) => folders.some((folder) => destinationWithinRoot(to).startsWith(`${folder}/`))));
}
