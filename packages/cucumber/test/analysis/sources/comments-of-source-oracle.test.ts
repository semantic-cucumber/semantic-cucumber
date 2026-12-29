import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { commentsOf } from '../../../src/analysis/sources/comments-of-source';
import { findSourceFiles } from '../../../src/entry-points/cli/codemod/source-files';

const REPOSITORY = path.resolve(__dirname, '../../../../..');
const FOLDERS = ['apps', 'examples', 'packages/cucumber/src'];

function commentsForTheCompiler(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const comments = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node) || ts.isJSDoc(node)) return;
    const children = node.getChildren(source);
    if (children.length > 0) return children.forEach(visit);
    for (const { pos, end } of [...(ts.getTrailingCommentRanges(text, node.pos) ?? []), ...(ts.getLeadingCommentRanges(text, node.pos) ?? [])]) comments.add(text.slice(pos, end) + `@${pos}`);
  };
  visit(source);
  return [...comments];
}

describe('the comments of a source, against the compiler', () => {
  const read = FOLDERS.flatMap((folder) => findSourceFiles(path.join(REPOSITORY, folder))).map((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return { file: path.relative(REPOSITORY, file), text, expected: commentsForTheCompiler(file, text) };
  });

  it('judges sources that hold comments, elements among them', () => {
    expect(read.flatMap(({ expected }) => expected).length).toBeGreaterThan(500);
    expect(read.some(({ file, expected }) => file.endsWith('.tsx') && expected.length > 0)).toBe(true);
  });

  it('are those the TypeScript compiler finds', () => {
    const misread = read.filter(({ text, expected }) => {
      const found = commentsOf(text).map(({ start, end }) => `${text.slice(start, end)}@${start}`);
      return found.join() !== expected.join();
    });

    expect(misread.map(({ file }) => file)).toEqual([]);
  });
});
