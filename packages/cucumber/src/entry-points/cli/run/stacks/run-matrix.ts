import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ReplayAssets } from '@semantic-cucumber/system';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import { readRunAssets, readRunFile, readTestRunHookFailed } from '../../../../model/facts/run/run-file';
import type { loadRunConfig } from '../../../../configuration/project/run-config';
import { stackMatrixOf, type ResolvedStack } from '../../../../configuration/project/run-stacks';
import { refusalOf, type RunRefusal } from '../play/run-refusal';
import type { ReportsLayout } from '../../../../configuration/project/reports-layout';
import type { RunOptions } from '../run-options';

/** The stacks the matrix plays, or why the project's configuration cannot say. */
export function matrixOf(config: ReturnType<typeof loadRunConfig>): readonly ResolvedStack[] | RunRefusal {
  try {
    return stackMatrixOf(config);
  } catch (error) {
    return refusalOf(error);
  }
}

/** What a run on one stack of the matrix left: where, how it ended, and the scenarios its run file holds. */
export class StackRun {
  private constructor(
    readonly stack: ResolvedStack,
    readonly reports: ReportsLayout,
    readonly code: number,
    readonly scenarios: readonly ScenarioRun[],
    readonly assets: ReplayAssets | undefined,
    readonly testRunHookFailed: boolean,
  ) {}

  /** Read once its run is over; no scenario when it never got as far as writing its run file. */
  static read(stack: ResolvedStack, reports: ReportsLayout, code: number): StackRun {
    const written = fs.existsSync(reports.runFile);
    return written
      ? new StackRun(stack, reports, code, readRunFile(reports.runFile), readRunAssets(reports.runFile), readTestRunHookFailed(reports.runFile))
      : new StackRun(stack, reports, code, [], undefined, false);
  }

  get succeeded(): boolean {
    return this.code === 0;
  }

  /** Its failures, or why it could not start: what a stack that did not pass shows. */
  log(): string {
    return fs.readFileSync(this.reports.runLog, 'utf8').trimEnd();
  }
}

export type StackRunLauncher = (args: readonly string[], logFile: string) => Promise<number>;

/** The options of `run` a run on one stack keeps: the scenarios it plays, never where its report goes. */
export interface ForwardedOptions {
  readonly root?: string;
  readonly tags?: string;
  readonly profile?: string;
  readonly allScenarios: boolean;
  readonly targets?: readonly string[];
}

/**
 * Plays each stack of the matrix in a process of its own, one after the other. A process,
 * not a second run in this one: the suite builds its infrastructure from `process.env` when its
 * support code is imported, and Node imports it once — a second stack would be observed through
 * the first one's URLs. One after the other: two stacks would compete for the same ports.
 */
export class StackPlayer {
  constructor(
    private readonly reports: ReportsLayout,
    private readonly forwarded: ForwardedOptions,
    private readonly announce: (stack: ResolvedStack, logFile: string) => void,
    private readonly launch: StackRunLauncher = playInChildProcess,
  ) {}

  async playAll(stacks: readonly ResolvedStack[]): Promise<StackRun[]> {
    const runs: StackRun[] = [];
    for (const stack of stacks) runs.push(await this.play(stack));
    return runs;
  }

  private async play(stack: ResolvedStack): Promise<StackRun> {
    const reports = this.reports.stack(stack.names);
    forgetPreviousRun(reports);
    this.announce(stack, reports.runLog);
    const code = await this.launch(stackRunArguments(stack, reports.folder, this.forwarded), reports.runLog).catch((error: unknown) =>
      couldNotStart(reports, error),
    );
    return StackRun.read(stack, reports, code);
  }
}

// A stack that never starts writes no run file: its previous one would be read as this run's. The store keeps its copy.
function forgetPreviousRun(reports: ReportsLayout): void {
  fs.rmSync(reports.runFile, { force: true });
}

/** A stack whose run could not even start failed like any other: its log says why, and the next stack is played. */
function couldNotStart(reports: ReportsLayout, error: unknown): number {
  fs.mkdirSync(reports.folder, { recursive: true });
  fs.writeFileSync(reports.runLog, error instanceof Error ? error.message : String(error));
  return 1;
}

export function forwardedOptionsOf(options: RunOptions): ForwardedOptions {
  return {
    ...(options.sources.rootGiven ? { root: options.sources.root } : {}),
    ...(options.tags !== undefined ? { tags: options.tags } : {}),
    ...(options.profile !== undefined ? { profile: options.profile } : {}),
    allScenarios: options.allScenarios,
    targets: options.targets,
  };
}

/** The command line of the run on one stack: its stack, its own reports, written and not served. */
export function stackRunArguments(stack: ResolvedStack, reports: string, options: ForwardedOptions): string[] {
  return [
    'run',
    '--stack',
    stack.names.join(','),
    '--reports',
    reports,
    '--no-serve',
    ...(options.root !== undefined ? ['--root', options.root] : []),
    ...(options.tags !== undefined ? ['--tags', options.tags] : []),
    ...(options.profile !== undefined ? ['--profile', options.profile] : []),
    ...(options.allScenarios ? ['--all-scenarios'] : []),
    ...(options.targets ?? []),
  ];
}

/**
 * Runs this same command line again in a child process; resolves to its exit code. Its output goes to `logFile`: the
 * same summary, model and environment told once per stack drowned what differs between them.
 */
// The matrix alone speaks to the user's server: a stack's page, confided, would stand there for the matrix's.
const STACK_OF_A_MATRIX_VARIABLE = 'SEMANTIC_CUCUMBER_STACK_OF_A_MATRIX';

export function playsAStackOfAMatrix(environment: NodeJS.ProcessEnv): boolean {
  return environment[STACK_OF_A_MATRIX_VARIABLE] === '1';
}

export function playInChildProcess(args: readonly string[], logFile: string): Promise<number> {
  const cli = process.argv[1];
  if (cli === undefined) return Promise.reject(new Error('--stack all needs the semantic-cucumber command it was started from.'));
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, 'w');
  return new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, cli, ...args], { stdio: ['ignore', log, log], env: { ...process.env, [STACK_OF_A_MATRIX_VARIABLE]: '1' } });
    child.on('error', reject);
    child.on('exit', (code, signal) => resolve(code ?? (signal !== null ? 1 : 0)));
  }).finally(() => fs.closeSync(log));
}

/** The runs of every stack, as one run file holds them: each scenario run carries its stack. */
export function mergeStackRuns(runs: readonly StackRun[]): { runs: ScenarioRun[]; assets?: ReplayAssets } {
  const merged = runs.flatMap((run) => run.scenarios);
  const assets = runs.map((run) => run.assets).filter((asset): asset is ReplayAssets => asset !== undefined);
  return { runs: merged, ...(assets.length > 0 ? { assets: mergeAssets(assets) } : {}) };
}

function mergeAssets(assets: readonly ReplayAssets[]): ReplayAssets {
  return {
    byUrl: Object.assign({}, ...assets.map((asset) => asset.byUrl)),
    contents: Object.assign({}, ...assets.map((asset) => asset.contents)),
    missing: [...new Set(assets.flatMap((asset) => asset.missing))],
  };
}
