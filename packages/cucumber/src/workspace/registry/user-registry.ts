import os from 'node:os';
import { registryFile } from '../../configuration/user/registry-location';
import { MACHINE_TEMPORARY_ROOTS } from './temporary-folder';

/** The registry of the user's projects, and the environment that may turn it off. */
export interface ProjectsAccess {
  readonly file: string;
  readonly env: NodeJS.ProcessEnv;
  /** The folders whose projects are never registered: the machine's temporary ones; none when not given. */
  readonly temporaryRoots?: readonly string[];
}

export function userProjects(): ProjectsAccess {
  return {
    file: registryFile({ platform: process.platform, env: process.env, home: os.homedir() }),
    env: process.env,
    temporaryRoots: MACHINE_TEMPORARY_ROOTS,
  };
}
