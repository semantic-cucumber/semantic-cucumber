import { describe, expect, it } from 'vitest';
import { refusalOf } from '../../../src/workspace/sharing/hub-refused';

describe("what git's refusal means for the user", () => {
  it('a password it could not ask, a key it was refused', () => {
    expect(refusalOf("fatal: could not read Username for 'https://gitlab.com': terminal prompts disabled")).toBe('denied');
    expect(refusalOf('git@gitlab.com: Permission denied (publickey).')).toBe('denied');
  });

  it('a host it could not reach', () => {
    expect(refusalOf('ssh: Could not resolve hostname gitlab.example: nodename nor servname provided')).toBe('unreachable');
  });

  it('a repository it could not find', () => {
    expect(refusalOf("remote: The project you were looking for could not be found or you don't have permission to view it.")).toBe('not-found');
  });
});
