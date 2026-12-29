import { describe, expect, it } from 'vitest';
import { sharedAddressOf, withoutCredentials } from '../../../src/support/text/without-credentials';

describe('a text that quotes a repository address', () => {
  it('loses the credentials of every address it quotes, whatever stands around them', () => {
    expect(withoutCredentials("fatal: unable to access 'https://gitlab-ci-token:secret@gitlab.com/team/a.git/' then \"http://u:p@host/b\"")).toBe(
      "fatal: unable to access 'https://gitlab.com/team/a.git/' then \"http://host/b\"",
    );
  });

  it('loses a password that holds an @ of its own', () => {
    expect(withoutCredentials('To https://user:p@ss@gitlab.com/team/a.git')).toBe('To https://gitlab.com/team/a.git');
  });

  it('leaves an SSH address as it is, which carries no secret', () => {
    expect(withoutCredentials('git@gitlab.com:team/a.git')).toBe('git@gitlab.com:team/a.git');
  });
});

describe('the address of a repository, as every machine reaches it', () => {
  it.each([
    ['git@host:team/shop.git', 'git@host:team/shop.git'],
    ['alice@host:team/shop.git', 'host:team/shop.git'],
    ['ssh://alice:pass@host/shop.git', 'ssh://host/shop.git'],
    ['ssh://git@host/shop.git', 'ssh://git@host/shop.git'],
    ['https://token@host/shop.git', 'https://host/shop.git'],
  ])('reads %s as %s', (remote, shared) => {
    expect(sharedAddressOf(remote)).toBe(shared);
  });

  it.each([['/srv/git/shop.git'], ['../shop.git'], ['file:///srv/git/shop.git'], ['C:\\git\\shop.git'], ['C:/git/shop.git']])('has none for %s, on the disk of one machine', (remote) => {
    expect(sharedAddressOf(remote)).toBeUndefined();
  });
});
