import os from 'node:os';
import { settingsFile } from './settings-location';
import { UserSettingsFile, type UserSettings } from './user-settings';

/** The settings of the user running this process, as their machine places them. */
export function userSettingsFile(env: NodeJS.ProcessEnv = process.env): UserSettingsFile {
  return new UserSettingsFile(settingsFile({ platform: process.platform, env, home: os.homedir() }));
}

/** The settings taken from the user's file; what it leaves out is said by `semantic-cucumber config`. */
export function userSettings(env: NodeJS.ProcessEnv = process.env): UserSettings {
  return userSettingsFile(env).read().settings;
}
