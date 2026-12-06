import { commandLineOf } from './dispatch/command-options';
import { RunOptions } from './run/run-options';

/**
 * Whether the process must exit as soon as the command returns. A `run` that only writes its report
 * has nothing left to do, but the suite's own code may leave a connection open (a consumer, a socket)
 * that the project's `cucumber-js --exit` used to cut: without exiting, the command never ends. A server
 * run in the foreground returns once stopped, its idle watch still pending.
 */
export function exitsOnceDone(argv: readonly string[], env: NodeJS.ProcessEnv, stdoutIsTerminal: boolean): boolean {
  const read = commandLineOf(argv);
  // A line its command refuses ends on its refusal: the process exits anyway.
  if (read === undefined || !('line' in read)) return false;
  if (read.command === 'run') return new RunOptions(read.line, { env, stdoutIsTerminal }).noServe;
  return read.command === 'server' && read.line.has('--foreground');
}
