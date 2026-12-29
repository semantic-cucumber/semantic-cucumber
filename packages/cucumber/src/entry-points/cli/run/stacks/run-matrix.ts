import { STOP_MESSAGE, teardownOnInterrupt } from '../../environment/run-environment';
import { EXIT_CODE, exitCodeOfChild, type ExitCode } from '../../exit-code';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import { mergeHeldSystems, type HeldSystems } from '../../../../model/facts/run/held-systems';
import { readRunAssets, readRunFile, readRunHeldSystems, readRunProvenance, readTestRunHookFailed, type RunProvenance } from '../../../../model/facts/run/run-file';
import type { loadRunConfig } from '../../../../configuration/project/run-config';
import { stackMatrixOf, type ResolvedStack } from '../../../../configuration/project/run-stacks';
import { refusalOf, type RunRefusal } from '../play/run-refusal';
import { STACK_OF_A_MATRIX_VARIABLE } from '../../../../configuration/project/run-variables';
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
    readonly code: ExitCode,
    readonly scenarios: readonly ScenarioRun[],
    readonly assets: Adapters.ReplayAssets | undefined,
    readonly testRunHookFailed: boolean,
    readonly provenance: RunProvenance,
    readonly heldSystems: HeldSystems | undefined,
  ) {}

  /** Read once its run is over; no scenario when it never got as far as writing its run file. */
  static read(stack: ResolvedStack, reports: ReportsLayout, code: ExitCode): StackRun {
    const written = fs.existsSync(reports.runFile);
    return written
      ? new StackRun(stack, reports, code, readRunFile(reports.runFile), readRunAssets(reports.runFile), readTestRunHookFailed(reports.runFile), readRunProvenance(reports.runFile), readRunHeldSystems(reports.runFile))
      : new StackRun(stack, reports, code, [], undefined, false, {}, undefined);
  }

  get succeeded(): boolean {
    return this.code === 0;
  }

  /** Its failures, or why it could not start: what a stack that did not pass shows. */
  log(): string {
    return fs.readFileSync(this.reports.runLog, 'utf8').trimEnd();
  }
}

export type StackRunLauncher = (args: readonly string[], logFile: string) => Promise<ExitCode>;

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
    for (const stack of stacks) {
      const run = await this.play(stack);
      runs.push(run);
      if (run.code === EXIT_CODE.interrupted) break;
    }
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
function couldNotStart(reports: ReportsLayout, error: unknown): ExitCode {
  fs.mkdirSync(reports.folder, { recursive: true });
  fs.writeFileSync(reports.runLog, error instanceof Error ? error.message : String(error));
  return EXIT_CODE.internalError;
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
export function playInChildProcess(args: readonly string[], logFile: string): Promise<ExitCode> {
  const cli = process.argv[1];
  if (cli === undefined) return Promise.reject(new Error('--stack all needs the semantic-cucumber command it was started from.'));
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, [...process.execArgv, cli, ...args], { stdio: ['ignore', log, log, 'ipc'], env: { ...process.env, [STACK_OF_A_MATRIX_VARIABLE]: '1' } });
  let interrupted = false;
  const ended = new Promise<ExitCode>((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code, signal) => resolve(interrupted ? EXIT_CODE.interrupted : exitCodeOfChild(code, signal)));
  });
  // Asked over the channel, not signalled: Ctrl-C reaches the child too, and a second signal would cut its teardown short.
  const stopListening = teardownOnInterrupt(async () => {
    interrupted = true;
    // A child that has just died refuses the message: its end is what is awaited.
    if (child.connected) child.send(STOP_MESSAGE, () => undefined);
    await ended.catch(() => undefined);
  }, () => undefined);
  return ended.finally(() => {
    stopListening();
    fs.closeSync(log);
  });
}

/** The runs of every stack, as one run file holds them: each scenario run carries its stack. */
export function mergeStackRuns(runs: readonly StackRun[]): { runs: ScenarioRun[]; assets?: Adapters.ReplayAssets; provenance: RunProvenance; heldSystems?: HeldSystems } {
  const merged = runs.flatMap((run) => run.scenarios);
  const assets = runs.map((run) => run.assets).filter((asset): asset is Adapters.ReplayAssets => asset !== undefined);
  const heldSystems = mergeHeldSystems(runs.map((run) => run.heldSystems));
  return { runs: merged, ...(assets.length > 0 ? { assets: mergeAssets(assets) } : {}), provenance: mergedProvenance(runs.map((run) => run.provenance)), ...(heldSystems === undefined ? {} : { heldSystems }) };
}

/** The matrix started with the first of its stacks, all played by this library on this machine. */
function mergedProvenance(provenances: readonly RunProvenance[]): RunProvenance {
  const [startedAt] = provenances.flatMap((provenance) => provenance.startedAt ?? []).sort();
  return { ...provenances.find((provenance) => provenance.libraryVersion !== undefined), ...(startedAt === undefined ? {} : { startedAt }) };
}

function mergeAssets(assets: readonly Adapters.ReplayAssets[]): Adapters.ReplayAssets {
  return {
    byUrl: Object.assign({}, ...assets.map((asset) => asset.byUrl)),
    contents: Object.assign({}, ...assets.map((asset) => asset.contents)),
    missing: [...new Set(assets.flatMap((asset) => asset.missing))],
  };
}
