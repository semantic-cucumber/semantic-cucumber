import { execFileSync } from 'node:child_process';

/** Git's output for these arguments; null when git fails or is absent: a history read without git is no error. */
export type GitRun = (args: readonly string[]) => string | null;

export function gitRunner(root: string): GitRun {
  return (args) => {
    try {
      return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    } catch {
      return null;
    }
  };
}
