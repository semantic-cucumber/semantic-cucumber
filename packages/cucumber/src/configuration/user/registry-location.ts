import path from 'node:path';

export interface UserMachine {
  readonly platform: NodeJS.Platform;
  readonly env: NodeJS.ProcessEnv;
  readonly home: string;
}

const FILE = 'projects.json';
const FOLDER = 'semantic-cucumber';

/**
 * Where the registry of the user's projects lives: the system's place for a user's state data,
 * never a hidden folder made up in the home directory.
 */
export function registryFile({ platform, env, home }: UserMachine): string {
  // The path module of the target system, so that a Windows location is computed right from any machine.
  const paths = platform === 'win32' ? path.win32 : path.posix;
  if (platform === 'win32') {
    return paths.join(env.LOCALAPPDATA ?? paths.join(home, 'AppData', 'Local'), FOLDER, FILE);
  }
  if (platform === 'darwin') return paths.join(home, 'Library', 'Application Support', FOLDER, FILE);
  const state = env.XDG_STATE_HOME !== undefined && paths.isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : paths.join(home, '.local', 'state');
  return paths.join(state, FOLDER, FILE);
}
