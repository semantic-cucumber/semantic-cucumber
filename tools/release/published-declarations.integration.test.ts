import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { publishedDeclarationsOf } from './published-declarations';
import { PUBLISHED, typedSubpaths, unreachableImports } from './released-manifest';

const packages = path.resolve(import.meta.dirname, '../../packages');
const typed = new Set(PUBLISHED.flatMap((name) => [...typedSubpaths(JSON.parse(fs.readFileSync(path.join(packages, name, 'package.json'), 'utf8')))]));

describe('the declarations of the built packages', () => {
  it.each(PUBLISHED)('of %s import only what a published package gives the types of', (name) => {
    expect(unreachableImports(publishedDeclarationsOf(name), typed)).toEqual([]);
  });
});
