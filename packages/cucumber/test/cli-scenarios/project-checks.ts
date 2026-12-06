import { packageBin } from '../fixtures/package-bin';
import { runProcess, type ProcessOutcome } from './processes';
import { isolatedEnvironment } from './semantic-cucumber';
import type { ScratchProject } from './scratch-project';

const LOADING_TIMEOUT_MS = 120_000;

export function typecheck(project: ScratchProject): Promise<ProcessOutcome> {
  const [command, args] = packageBin('typescript', 'tsc', ['-p', 'tsconfig.json', '--noEmit']);
  return runProcess(command, args, { cwd: project.root, env: isolatedEnvironment(project), timeoutMs: LOADING_TIMEOUT_MS });
}

export function cucumberDryRun(project: ScratchProject, imports: readonly string[]): Promise<ProcessOutcome> {
  const importArguments = imports.flatMap((glob) => ['--import', glob]);
  const [command, args] = packageBin('@cucumber/cucumber', 'cucumber-js', ['features', ...importArguments, '--dry-run']);
  return runProcess(command, args, {
    cwd: project.root,
    env: { ...isolatedEnvironment(project), NODE_OPTIONS: '--import tsx' },
    timeoutMs: LOADING_TIMEOUT_MS,
  });
}

export function npmScript(project: ScratchProject, script: string, extraArguments: readonly string[] = []): Promise<ProcessOutcome> {
  const args = ['run', script, ...(extraArguments.length === 0 ? [] : ['--', ...extraArguments])];
  return runProcess('npm', args, { cwd: project.root, env: isolatedEnvironment(project), timeoutMs: LOADING_TIMEOUT_MS });
}
