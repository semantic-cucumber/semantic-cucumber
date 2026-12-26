import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { frenchComments, frenchIdentifiers, frenchLiterals, frenchTestTitles, readsAsFrench, type SourceText } from './french-literals';

const ROOT = path.resolve(__dirname, '../..');
const CATALOGS = path.join('packages', 'cucumber', 'src', 'i18n', 'catalogs');

/** Files that write or match the container format captured at run time (`dialog « Edit task »`): their guillemets are data. */
const CAPTURED_FORMAT_FILES = new Set([
  'packages/cucumber/src/model/judgements/project/coverage/action-coverage.ts',
  'packages/cucumber/src/model/judgements/project/coverage/declarations/page-declarations.ts',
  'packages/replay/src/action-inventory.ts',
]);
const withoutGuillemets = (text: string): string => text.replace(/[«»]/gu, '');

/** Comments whose French words are the point: what the code matches or searches. */
const FRENCH_EXAMPLE_COMMENTS = new Set([
  'packages/cucumber/src/report/pages/run-report/front/text-search.ts',
  'packages/cucumber/src/analysis/declarations/actions.ts',
  'packages/cucumber/src/analysis/declarations/pages.ts',
  'packages/cucumber/src/authoring/planning/use-case-name.ts',
]);

// The folders whose name starts with a dot are the scratch projects of other tests, removed while this one reads.
const isUnread = (folder: string): boolean => folder === 'node_modules' || folder.startsWith('.');

function typescriptFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return full.endsWith(CATALOGS) || isUnread(entry.name) ? [] : typescriptFiles(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

function packageFolders(folder: 'src' | 'test'): string[] {
  const packages = path.join(ROOT, 'packages');
  return fs
    .readdirSync(packages)
    .map((name) => path.join(packages, name, folder))
    .flatMap(typescriptFiles);
}

function offendingIn(files: readonly string[], find: (source: string, relative: string) => readonly SourceText[]): string[] {
  return files.flatMap((file) => {
    const relative = path.relative(ROOT, file).split(path.sep).join('/');
    return find(fs.readFileSync(file, 'utf8'), relative).map((found) => `${relative}:${found.line}  ${found.text.slice(0, 100)}`);
  });
}

describe('the language of the library code', () => {
  it('reads the components written in TSX as well as the rest', () => {
    expect(packageFolders('src').some((file) => file.endsWith('.tsx'))).toBe(true);
  });

  // Without it, French comes back with the first function written: a message belongs in a catalog,
  // an error in English.
  it('writes no French text outside the catalogs', () => {
    const offending = offendingIn(packageFolders('src'), (source, relative) =>
      frenchLiterals(source).filter((literal) => !CAPTURED_FORMAT_FILES.has(relative) || readsAsFrench(withoutGuillemets(literal.text))),
    );

    expect(offending).toEqual([]);
  });

  it('writes its comments in English', () => {
    const files = [...packageFolders('src'), ...packageFolders('test')];
    const offending = offendingIn(files, (source, relative) => (FRENCH_EXAMPLE_COMMENTS.has(relative) ? [] : frenchComments(source)));

    expect(offending).toEqual([]);
  });

  it('writes the comments of its builds and of its command in English', () => {
    const packages = path.join(ROOT, 'packages');
    const files = [
      path.join(ROOT, 'vitest.config.ts'),
      ...fs.readdirSync(packages).flatMap((name) => {
        const bin = path.join(packages, name, 'bin');
        return [
          path.join(packages, name, 'tsup.config.ts'),
          ...(fs.existsSync(bin) ? fs.readdirSync(bin).map((entry) => path.join(bin, entry)) : []),
        ];
      }),
    ].filter((file) => fs.existsSync(file));

    expect(offendingIn(files, frenchComments)).toEqual([]);
  });

  it('names nothing in French', () => {
    expect(offendingIn([...packageFolders('src'), ...packageFolders('test')], frenchIdentifiers)).toEqual([]);
  });

  // Test data may be French on purpose, to test the French catalog; a test's title never is.
  it('titles its tests in English', () => {
    expect(offendingIn(packageFolders('test'), frenchTestTitles)).toEqual([]);
  });
});
