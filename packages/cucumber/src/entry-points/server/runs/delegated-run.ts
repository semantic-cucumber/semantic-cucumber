import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { STOP_MESSAGE } from '../../cli/environment/run-environment';
import type { Runner } from './run-channel';
import type { ProjectLaunch } from '../../../workspace/registry/project-launch';
import { packageManifest } from '../../../support/package-manifest';

/** Set by the server for a run its page started: the formatter then streams each scenario for the page's console. */
export const LIVE_SCENARIOS_VARIABLE = 'SEMANTIC_CUCUMBER_LIVE_SCENARIOS';

/** The command line of the project's own library, wherever the server runs from. */
export function projectCli(projectPath: string): string {
  const manifest = packageManifest(projectPath, '@semantic-cucumber/cucumber');
  if (manifest === undefined) throw new Error(`No @semantic-cucumber/cucumber installed in ${projectPath}: its tests cannot run from here.`);
  return path.join(path.dirname(manifest), 'bin', 'semantic-cucumber.js');
}

/**
 * The run button of a project's page: the project's own command, in its folder, with its own node. Never
 * in the server's process — the project's steps import its own copy of the library, and two copies in one
 * process hold two registries blind to each other.
 */
export function delegatedRunner(launch: ProjectLaunch, cli: (projectPath: string) => string = projectCli, platform: NodeJS.Platform = process.platform): Runner {
  let current: ChildProcess | undefined;
  // Windows has no signal to ask with: the run is asked over a channel of its own, as Ctrl-C would.
  const askedOverChannel = platform === 'win32';
  return {
    run: (onLine) =>
      new Promise((resolve, reject) => {
        const child = spawn(launch.node, [cli(launch.path), 'run', ...launch.runArguments, '--no-serve'], {
          cwd: launch.path,
          // The page prints text: a colour forced by the user's shell would show there as escape codes.
          env: { ...process.env, FORCE_COLOR: undefined, NO_COLOR: '1', [LIVE_SCENARIOS_VARIABLE]: '1' },
          stdio: askedOverChannel ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
          // The server has no console on Windows: without this, each run would open one of its own.
          windowsHide: true,
        });
        current = child;
        const output = linesOf(onLine);
        const errors = linesOf(onLine);
        child.stdout?.setEncoding('utf8').on('data', output.push);
        child.stderr?.setEncoding('utf8').on('data', errors.push);
        child.on('error', reject);
        child.on('close', (code) => {
          current = undefined;
          output.flush();
          errors.flush();
          resolve(code === 0);
        });
      }),
    // The run handles an interruption as Ctrl-C in a terminal: it tears its environment down, then ends. A run of an
    // older library ignores the message: the page's force still ends it.
    stop: (force) => {
      if (!force && askedOverChannel && current?.connected === true) current.send(STOP_MESSAGE);
      else current?.kill(force ? 'SIGKILL' : 'SIGINT');
    },
  };
}

/**
 * A stream's chunks cut into whole lines, each with its newline: the page reads a marked line (`@@SCN@@`,
 * `@@FAIL@@`) by its start, and a chunk may hold several lines, or half of one.
 */
export function linesOf(onLine: (line: string) => void): { readonly push: (chunk: string) => void; readonly flush: () => void } {
  let pending = '';
  return {
    push: (chunk) => {
      pending += chunk;
      let end = pending.indexOf('\n');
      while (end !== -1) {
        onLine(pending.slice(0, end + 1));
        pending = pending.slice(end + 1);
        end = pending.indexOf('\n');
      }
    },
    flush: () => {
      if (pending !== '') onLine(pending);
      pending = '';
    },
  };
}
