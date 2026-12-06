import { describe, expect, it } from 'vitest';
import { refusalOf } from '../../../src/workspace/sharing/hub-access';
import { hubTakes } from '../../../src/workspace/sharing/hub-descriptor';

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

describe('what a repository of results may take', () => {
  const marketplace = { kind: 'application' as const, name: 'Marketplace' };

  it('an empty one, or the same application', () => {
    expect(hubTakes(undefined, marketplace, [])).toBe(true);
    expect(hubTakes(marketplace, marketplace, [])).toBe(true);
  });

  it("a lone project's, for the application that project joins", () => {
    expect(hubTakes({ kind: 'project', name: 'customers' }, marketplace, ['customers', 'marketplace-api'])).toBe(true);
    expect(hubTakes({ kind: 'project', name: 'billing' }, marketplace, ['customers'])).toBe(false);
  });

  it('never another application, nor a repository that holds something else', () => {
    expect(hubTakes({ kind: 'application', name: 'Billing' }, marketplace, [])).toBe(false);
    expect(hubTakes('unreadable', marketplace, [])).toBe(false);
  });
});
