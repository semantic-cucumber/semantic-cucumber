import { describe, expect, it } from 'vitest';
import { trackFileName } from '../../../../src/workspace/history/branches/track-file-name';

describe('the name of a branch in a store and in an address', () => {
  it('is the branch when it is safe as it is', () => {
    expect(['main', 'feat-x', 'release_1.0'].map(trackFileName)).toEqual(['main', 'feat-x', 'release_1.0']);
  });

  // printf 'feat/x' | shasum -a 256, its first eight characters.
  it('carries a mark of the exact name otherwise, so that no two branches share it', () => {
    expect(trackFileName('feat/x')).toBe('feat-x~79b4cc55');
    expect(trackFileName('feat x')).not.toBe(trackFileName('feat/x'));
  });

  it('tells apart two branches a disk that ignores the case would not', () => {
    // printf 'Feat-x' | shasum -a 256
    expect(trackFileName('Feat-x')).toBe('Feat-x~e793aabc');
  });

  it('fits in a file name, whatever the length of the branch', () => {
    const [one, other] = [`fix/${'é'.repeat(240)}`, `fix/${'é'.repeat(239)}`].map(trackFileName);

    expect(trackFileName('a'.repeat(300)).length).toBeLessThan(120);
    expect(one).not.toBe(other);
  });
});
