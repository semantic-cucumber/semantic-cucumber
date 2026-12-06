import { describe, expect, it } from 'vitest';
import { registryFile } from '../../../src/configuration/user/registry-location';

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
