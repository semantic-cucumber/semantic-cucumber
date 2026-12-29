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
  return stateFile({ platform, env, home }, FILE);
}

/** What the server on `port` leaves for the user's commands: beside the registry, one file for each port. */
export function serverAccessFile(machine: UserMachine, port: number): string {
  return stateFile(machine, `server-${port}.json`);
}

/**
 * What sends the browser to a page of the server on `port`. One for each page: two commands that open theirs at once
 * would otherwise both open the last one.
 */
export function openingFile(machine: UserMachine, port: number, page: string): string {
  return stateFile(machine, `opening-${port}-${page.replace(/[^\w-]+/g, '-')}.html`);
}

function stateFile({ platform, env, home }: UserMachine, name: string): string {
  // The path module of the target system, so that a Windows location is computed right from any machine.
  const paths = platform === 'win32' ? path.win32 : path.posix;
  if (platform === 'win32') {
    return paths.join(env.LOCALAPPDATA ?? paths.join(home, 'AppData', 'Local'), FOLDER, name);
  }
  if (platform === 'darwin') return paths.join(home, 'Library', 'Application Support', FOLDER, name);
  const state = env.XDG_STATE_HOME !== undefined && paths.isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : paths.join(home, '.local', 'state');
  return paths.join(state, FOLDER, name);
}
