import { describe, expect, it } from 'vitest';
import { openingFile, registryFile, serverAccessFile } from '../../../src/configuration/user/registry-location';

describe('where the registry of projects lives', () => {
  it('is under the XDG state folder on Linux', () => {
    expect(registryFile({ platform: 'linux', env: { XDG_STATE_HOME: '/state' }, home: '/home/ada' })).toBe('/state/semantic-cucumber/projects.json');
  });

  it('falls back to ~/.local/state on Linux, a relative XDG_STATE_HOME being ignored as the specification says', () => {
    expect(registryFile({ platform: 'linux', env: {}, home: '/home/ada' })).toBe('/home/ada/.local/state/semantic-cucumber/projects.json');
    expect(registryFile({ platform: 'linux', env: { XDG_STATE_HOME: 'state' }, home: '/home/ada' })).toBe('/home/ada/.local/state/semantic-cucumber/projects.json');
  });

  it('is under Application Support on macOS', () => {
    expect(registryFile({ platform: 'darwin', env: {}, home: '/Users/ada' })).toBe('/Users/ada/Library/Application Support/semantic-cucumber/projects.json');
  });

  it('is under the local application data on Windows', () => {
    expect(registryFile({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local' }, home: 'C:\\Users\\ada' })).toBe(
      'C:\\Users\\ada\\AppData\\Local\\semantic-cucumber\\projects.json',
    );
  });
});

describe('where a server leaves its access to the commands of its user', () => {
  it('is beside the registry, one file for each port', () => {
    expect(serverAccessFile({ platform: 'linux', env: { XDG_STATE_HOME: '/state' }, home: '/home/ada' }, 4243)).toBe('/state/semantic-cucumber/server-4243.json');
  });

  it('sends the browser to each page through a file of its own', () => {
    const machine = { platform: 'linux', env: {}, home: '/home/ada' } as const;

    expect(openingFile(machine, 4242, '/projects/orders/home')).not.toBe(openingFile(machine, 4242, '/projects/orders/'));
    expect(openingFile(machine, 4242, '/projects/../../x')).toMatch(/^\/home\/ada\/\.local\/state\/semantic-cucumber\/[\w-]+\.html$/);
  });
});
