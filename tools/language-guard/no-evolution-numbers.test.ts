import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { namesAnEvolution } from './evolution-notes';
import { sourceParts, stringLiterals, type SourceText } from './french-literals';

const ROOT = path.resolve(__dirname, '../..');
// This guard and its patterns write the forms they refuse, as examples.
const SELF = new Set(['tools/language-guard/no-evolution-numbers.test.ts', 'tools/language-guard/evolution-notes.ts']);

function tracked(...pathspecs: string[]): string[] {
  return execFileSync('git', ['ls-files', '--', ...pathspecs], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((file) => file !== '' && !file.endsWith('.d.ts') && fs.existsSync(path.join(ROOT, file)));
}

function offending(file: string, partsOf: (source: string) => readonly SourceText[]): string[] {
  return partsOf(fs.readFileSync(path.join(ROOT, file), 'utf8'))
    .filter((part) => namesAnEvolution(part.text))
    .map((part) => `${file}:${part.line}  ${part.text.slice(0, 100)}`);
}

describe('what the library prints and writes', () => {
  it('names no evolution note in its messages nor in the files it writes for the user', () => {
    expect(tracked('packages/*/src/*.ts').flatMap((file) => offending(file, stringLiterals))).toEqual([]);
  });
});

describe('what a contributor reads', () => {
  const files = tracked('packages/*/src/*.ts', 'packages/*/src/*.tsx', 'packages/*/test/*.ts', 'packages/*/test/*.tsx', 'apps/*.ts', 'apps/*.tsx', 'tools/*.ts').filter(
    (file) => !SELF.has(file),
  );

  it('names no evolution note in the comments', () => {
    expect(files.flatMap((file) => offending(file, (source) => sourceParts(source).comments))).toEqual([]);
  });

  it('names no evolution note in the titles of the tests', () => {
    expect(files.flatMap((file) => offending(file, (source) => stringLiterals(source).filter((literal) => literal.title === true)))).toEqual([]);
  });
});
