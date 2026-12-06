import { spawnSync } from 'node:child_process';

/** What git answered: whether it succeeded, and what it said on each stream. */
export interface GitAnswer {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
}

export type Git = (args: readonly string[], cwd?: string) => GitAnswer;

const TIMEOUT_MS = 120_000;

/**
 * git as the server may run it: in the background, where nobody can type a password. A prompt would hang
 * the request; with prompts off, git fails at once and says why, which the page turns into what to configure. The
 * keys, the agent and a credential helper still serve.
 */
export const gitWithoutPrompt: Git = (args, cwd) => {
  const answer = spawnSync('git', [...args], {
    ...(cwd !== undefined ? { cwd } : {}),
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
    windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes' },
  });
  return { ok: answer.status === 0, stdout: answer.stdout ?? '', stderr: answer.stderr ?? String(answer.error ?? '') };
};
