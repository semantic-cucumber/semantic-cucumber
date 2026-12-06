import { describe, expect, it } from 'vitest';
import { settingsFile } from '../../../src/configuration/user/settings-location';

describe('where the user settings live', () => {
  it('is under the XDG configuration folder on Linux, ~/.config by default', () => {
    expect(settingsFile({ platform: 'linux', env: { XDG_CONFIG_HOME: '/conf' }, home: '/home/ada' })).toBe('/conf/semantic-cucumber/config.json');
    expect(settingsFile({ platform: 'linux', env: {}, home: '/home/ada' })).toBe('/home/ada/.config/semantic-cucumber/config.json');
  });

  it('is beside the registry of projects on macOS', () => {
    expect(settingsFile({ platform: 'darwin', env: {}, home: '/Users/ada' })).toBe('/Users/ada/Library/Application Support/semantic-cucumber/config.json');
  });

  it('is under the roaming application data on Windows', () => {
    expect(settingsFile({ platform: 'win32', env: { APPDATA: 'C:\\Users\\ada\\AppData\\Roaming' }, home: 'C:\\Users\\ada' })).toBe(
      'C:\\Users\\ada\\AppData\\Roaming\\semantic-cucumber\\config.json',
    );
  });

  it('is where SEMANTIC_CUCUMBER_CONFIG_FILE says, when it gives an absolute path', () => {
    expect(settingsFile({ platform: 'darwin', env: { SEMANTIC_CUCUMBER_CONFIG_FILE: '/dotfiles/sc.json' }, home: '/Users/ada' })).toBe('/dotfiles/sc.json');
  });
});
