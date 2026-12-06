import { isFlagSet } from '../../../configuration/project/environment-flag';
import type { CommandLine } from '../command-line/command-line';

/**
 * Whether `run` writes its report and ends rather than serving it.
 *
 * Serving keeps the process alive: right in a terminal, a hang in a CI job or behind a pipe. So outside
 * an interactive terminal, or with `CI` set, the report is written only, unless `--serve` asks otherwise.
 */
export function writesReportOnly(line: Pick<CommandLine, 'has'>, env: NodeJS.ProcessEnv, stdoutIsTerminal: boolean): boolean {
  if (line.has('--no-serve')) return true;
  if (line.has('--serve')) return false;

  return isContinuousIntegration(env) || !stdoutIsTerminal;
}

export function isContinuousIntegration(env: NodeJS.ProcessEnv): boolean {
  return isFlagSet(env.CI);
}

/**
 * Whether a command opens the browser by itself: in a terminal, outside CI. A script, an agent or a
 * redirected output opens nothing — the same rule that keeps `run` from serving there.
 */
export function opensBrowserByItself(env: NodeJS.ProcessEnv, stdoutIsTerminal: boolean): boolean {
  return stdoutIsTerminal && !isContinuousIntegration(env);
}
