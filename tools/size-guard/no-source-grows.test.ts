import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fileSizeProblems } from './file-sizes';
import { functionSizeProblems } from './function-sizes';
import { FILE_BASELINE_FILE, FILE_THRESHOLD, FUNCTION_BASELINE_FILE, FUNCTION_THRESHOLD, repositoryFiles, repositoryFunctions } from './repository-sources';
import type { SizeBaseline } from './size-ratchet';

const baselineIn = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as SizeBaseline;

// The long functions and files of today are listed and may only shrink: a new one is cut before it lands.
describe('the size of the library sources', () => {
  it('lets no function pass the threshold, nor one of the baseline grow', () => {
    expect(functionSizeProblems(repositoryFunctions(), baselineIn(FUNCTION_BASELINE_FILE), FUNCTION_THRESHOLD)).toEqual([]);
  });

  it('lets no file pass the threshold, nor one of the baseline grow', () => {
    expect(fileSizeProblems(repositoryFiles(), baselineIn(FILE_BASELINE_FILE), FILE_THRESHOLD)).toEqual([]);
  });
});
