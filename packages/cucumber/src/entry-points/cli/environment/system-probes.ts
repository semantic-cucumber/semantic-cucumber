import { spawnSync } from 'node:child_process';
import type { PortHolder } from '../run/failure/run-diagnosis';

const PROBE_TIMEOUT_MS = 3000;

/**
 * The version of the `node` a shell command of the run finds — the one `ng serve` or `npm start` gets, which is not
 * always the one running the run.
 */
export function nodeOnPath(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const probe = spawnSync('node --version', { shell: true, env, encoding: 'utf8', timeout: PROBE_TIMEOUT_MS, windowsHide: true });
  const version = probe.status === 0 ? probe.stdout.trim() : '';
  return version === '' ? undefined : version;
}

/** Who listens on a port, as `lsof` names it; none when nothing does, or without `lsof`. */
export function portHolder(port: number): PortHolder | undefined {
  const probe = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc'], { encoding: 'utf8', timeout: PROBE_TIMEOUT_MS, windowsHide: true });
  return probe.status === 0 ? holderOf(probe.stdout) : undefined;
}

/** The first process of `lsof -F pc`'s output: a `p<pid>` line, then its `c<command>`. */
export function holderOf(output: string): PortHolder | undefined {
  const pid = /^p(\d+)$/m.exec(output)?.[1];
  const command = /^c(.+)$/m.exec(output)?.[1];
  return pid === undefined || command === undefined ? undefined : { pid: Number(pid), command };
}
