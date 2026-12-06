import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importedFiles } from '../source-imports/source-imports';
import { crowdedFolders, layerViolations, looseRootFiles } from './layer-rules';
import { LAYERS, MAX_FILES_SIDE_BY_SIDE } from './layers';

const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packages/cucumber');
const CODE_FILE = /\.(tsx?|mts|cts)$/;
const OUT_OF_SCOPE = ['report/'];

function sourceFiles(): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'src'], { cwd: PACKAGE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter((file) => CODE_FILE.test(file) && fs.existsSync(path.join(PACKAGE, file)));
}

function withoutSourceRoot(file: string): string {
  return file.slice('src/'.length);
}

function sourceImports(files: readonly string[]): { from: string; to: string }[] {
  const existing = new Set(files);
  return files.flatMap((file) =>
    importedFiles(fs.readFileSync(path.join(PACKAGE, file), 'utf8'), file, (candidate) => existing.has(candidate))
      .filter((imported) => imported.startsWith('src/'))
      .map((imported) => ({ from: withoutSourceRoot(file), to: withoutSourceRoot(imported) })),
  );
}

describe("cucumber's source tree", () => {
  const files = sourceFiles();

  it('imports no layer above the importing one', () => {
    expect(layerViolations(sourceImports(files), LAYERS)).toEqual([]);
  });

  it('keeps no file at the root of src but the public entry', () => {
    expect(looseRootFiles(files.map(withoutSourceRoot))).toEqual([]);
  });

  it('crowds no folder outside the report', () => {
    const inScope = files.map(withoutSourceRoot).filter((file) => !OUT_OF_SCOPE.some((folder) => file.startsWith(folder)));
    const crowded = crowdedFolders(inScope, MAX_FILES_SIDE_BY_SIDE).map((line) => line.slice(0, line.indexOf(':')));
    expect(crowded).toEqual([]);
  });
});
