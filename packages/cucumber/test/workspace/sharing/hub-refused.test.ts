import { describe, expect, it } from 'vitest';
import { gitTextOf, pushFailureOf, refusalOf } from '../../../src/workspace/sharing/hub-refused';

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

describe("git's own words, shown under a refusal", () => {
  it('are shown for a refusal git explained, without the credentials a CI address carries', () => {
    const said = "fatal: unable to access 'https://gitlab-ci-token:secret@gitlab.com/team/ti-results.git/': The requested URL returned error: 403";

    expect(gitTextOf('denied', said)).toBe("fatal: unable to access 'https://gitlab.com/team/ti-results.git/': The requested URL returned error: 403");
  });

  it('are none for a refusal the library made itself, whose said is no word of git', () => {
    expect(gitTextOf('holds-another', 'application Billing')).toBeUndefined();
    expect(gitTextOf('kept-moving', '')).toBeUndefined();
  });
});

describe('a push git could not make', () => {
  it('is a race another machine won when git or its server says the branch moved, which a fresh clone settles', () => {
    expect(pushFailureOf(' ! [rejected]        HEAD -> main (fetch first)')).toBe('race');
    expect(pushFailureOf(' ! [rejected]        HEAD -> main (non-fast-forward)')).toBe('race');
    expect(pushFailureOf(" ! [remote rejected] main -> main (cannot lock ref 'refs/heads/main': is at 1a2b but expected 3c4d)")).toBe('race');
    expect(pushFailureOf(' ! [remote rejected] main -> main (failed to update ref)')).toBe('race');
    expect(pushFailureOf(' ! [remote rejected] main -> main (incorrect old value provided)')).toBe('race');
  });

  it("is the server's own rule otherwise, a protected branch told apart when the server names it", () => {
    expect(pushFailureOf('remote: commits must reference a ticket\n ! [remote rejected] HEAD -> main (pre-receive hook declined)')).toBe('push-refused');
    expect(pushFailureOf('remote: GitLab: You are not allowed to push code to protected branches on this project.\n ! [remote rejected] HEAD -> main (pre-receive hook declined)')).toBe('protected-branch');
    expect(pushFailureOf(' ! [remote rejected] main -> main (protected branch hook declined)')).toBe('protected-branch');
  });

  it('is what git could not reach or was refused, as for a clone', () => {
    expect(pushFailureOf('ssh: Could not resolve hostname gitlab.example: nodename nor servname provided')).toBe('unreachable');
  });
});
