import { describe, expect, it } from 'vitest';
import { declaredHub } from '../../../src/workspace/registry/declared-hub';

describe("a project's repository, as its semantic-cucumber.json declares it", () => {
  it('is the URL written, trimmed', () => {
    expect(declaredHub({ hub: ' git@gitlab.com:team/shop-semantic.git ' })).toBe('git@gitlab.com:team/shop-semantic.git');
  });

  it('is none when the project declares none', () => {
    expect(declaredHub({})).toBeUndefined();
  });

  it('refuses a value that is no URL, saying what it expected', () => {
    expect(() => declaredHub({ hub: '' })).toThrow('expected the URL of a git repository');
    expect(() => declaredHub({ hub: 42 as unknown as string })).toThrow('"hub" is 42');
  });
});
