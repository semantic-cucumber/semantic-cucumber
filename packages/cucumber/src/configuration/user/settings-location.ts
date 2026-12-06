import path from 'node:path';
import type { UserMachine } from './registry-location';

/** Points the settings elsewhere: dotfiles kept in another place, or a test that must not read the real ones. */
const SETTINGS_FILE_VARIABLE = 'SEMANTIC_CUCUMBER_CONFIG_FILE';

/**
 * Where the user's settings live: the system's place for configuration, apart from the registry of
 * projects, which is state the library rewrites at each command.
 */
export function settingsFile({ platform, env, home }: UserMachine): string {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const given = env[SETTINGS_FILE_VARIABLE];
  if (given !== undefined && paths.isAbsolute(given)) return given;
  if (platform === 'win32') return paths.join(env.APPDATA ?? paths.join(home, 'AppData', 'Roaming'), 'semantic-cucumber', 'config.json');
  if (platform === 'darwin') return paths.join(home, 'Library', 'Application Support', 'semantic-cucumber', 'config.json');
  const config = env.XDG_CONFIG_HOME !== undefined && paths.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : paths.join(home, '.config');
  return paths.join(config, 'semantic-cucumber', 'config.json');
}
