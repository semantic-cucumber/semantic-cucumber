import { describe, expect, it } from 'vitest';
import { hostedProjectOf, isHubUrl } from '../../../src/workspace/sharing/hub-url';

describe('the address of a repository a project shares its results in', () => {
  it.each([
    ['the short SSH form', 'git@gitlab.com:team/sub/shop-semantic.git'],
    ['the short SSH form of a host without a dot', 'git@a:x.git'],
    ['the SSH form with a port', 'ssh://git@gitlab.com:22/team/shop.git'],
    ['HTTPS with credentials and a port', 'https://oauth2:secret@gitlab.example.com:8443/team/sub/shop.git'],
    ['HTTP', 'http://git.example.com/team/shop'],
    ['a file URL', 'file:///var/folders/1z/T/semantic-hub-test-x/shop-semantic.git'],
    ['an absolute path on disk', '/var/folders/1z/T/semantic-hub-test-x/shop-semantic.git'],
    ['a path on disk with accented letters and a hidden folder', '/Users/zoé/Dépôts/.partage/shop.git'],
  ])('accepts %s', (_form, url) => {
    expect(isHubUrl(url)).toBe(true);
  });

  it.each([
    ['an option of git', '--upload-pack=touch /tmp/marker'],
    ['a command after the path', 'git@gitlab.com:team/shop;curl x|sh'],
    ['a command in an HTTPS path', 'https://gitlab.example/a/b;curl x|sh'],
    ['a shell substitution', 'git@gitlab.com:team/$(id).git'],
    ['a field separator of the shell', 'git@gitlab.com:${IFS};id;#'],
    ['an expression of GitHub Actions', 'https://github.com/team/${{ secrets.TOKEN }}'],
    ['a space', 'git@gitlab.com:team/shop semantic.git'],
    ['a path relative to the current folder', 'shop-semantic.git'],
    ['a Windows path', 'C:\\repositories\\shop.git'],
    ['an SSH user other than git', 'deploy@gitlab.com:team/shop.git'],
    ['an empty value', ''],
    ['a home folder of the shell in a hosted path', 'git@gitlab.com:~root/shop'],
    ['a hosted path starting with a dot', 'git@gitlab.com:.git'],
    ['an encoded line break in the credentials', 'https://u%0ahost%3devil.com%0a@github.com/a/b'],
  ])('refuses %s', (_form, url) => {
    expect(isHubUrl(url)).toBe(false);
  });
});

describe('the project a hosted address names', () => {
  it('is its host and its path, the port of an SSH address and the .git ending left out', () => {
    expect(hostedProjectOf('git@gitlab.com:team/sub/shop.git')).toEqual({ host: 'gitlab.com', path: 'team/sub/shop' });
    expect(hostedProjectOf('ssh://git@gitlab.com:22/team/shop.git')).toEqual({ host: 'gitlab.com', path: 'team/shop' });
    expect(hostedProjectOf('https://oauth2:secret@gitlab.example.com/team/sub/shop.git')).toEqual({ host: 'gitlab.example.com', path: 'team/sub/shop' });
  });

  it('names a repository of any host by its path all the same', () => {
    expect(hostedProjectOf('git@github.com:semantic-cucumber/semantic-cucumber.git')).toEqual({ host: 'github.com', path: 'semantic-cucumber/semantic-cucumber' });
  });

  it('is none for a path on disk, and for an address the rule refuses', () => {
    expect(hostedProjectOf('/srv/git/shop.git')).toBeUndefined();
    expect(hostedProjectOf('file:///srv/git/shop.git')).toBeUndefined();
    expect(hostedProjectOf('https://gitlab.example/a/b;curl x|sh')).toBeUndefined();
    expect(hostedProjectOf('git@gitlab.com:${IFS};id;#')).toBeUndefined();
  });
});
