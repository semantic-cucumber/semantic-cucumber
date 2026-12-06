import { sequenceNotStartedReasonOf } from '@semantic-cucumber/sequence-format';
import { LOADED_MARK, copiesOf, loadedFiles } from './probe';

/** The line drivers.check.ts writes: each engine, its passed cases and its failures. */
export const DRIVER_MARK = 'DRIVER_VERDICT ';

interface EngineVerdict {
  readonly engine: string;
  readonly passed: number;
  readonly failures: readonly string[];
}
import type { StepName } from './project';

/** The scenarios of the template: a cell that plays fewer lost some on the way. */
export const EXPECTED_SCENARIOS = 3;

export interface StepOutcome {
  readonly name: StepName;
  readonly exitCode: number | null;
  readonly output: string;
  /** For the sequence step: the trace the service wrote, which says when the instrumentation did not start. */
  readonly trace?: string;
}

export interface StepVerdict {
  readonly name: StepName;
  readonly ok: boolean;
  readonly reason?: string;
}

export interface CellVerdict {
  readonly id: string;
  readonly status: 'pass' | 'fail' | 'skipped';
  readonly reason?: string;
  readonly steps: readonly StepVerdict[];
}

interface ScenarioCounts {
  readonly total: number;
  readonly passed: number;
  readonly undefined: number;
}

/** The last summary line Cucumber printed: `3 scenarios (2 passed, 1 undefined)`. */
export function scenarioCounts(output: string): ScenarioCounts | undefined {
  const summaries = [...output.matchAll(/(\d+) scenarios? \(([^)]*)\)/g)];
  const last = summaries.at(-1);
  if (last === undefined) return undefined;
  const count = (status: string): number => Number(new RegExp(`(\\d+) ${status}`).exec(last[2] ?? '')?.[1] ?? 0);
  return { total: Number(last[1]), passed: count('passed'), undefined: count('undefined') };
}

/** The line that says why a command failed: the first error named, else the last line written. */
export function failureLine(output: string): string {
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('at ') && !line.startsWith(LOADED_MARK));
  return lines.find((line) => /error/i.test(line)) ?? lines.at(-1) ?? 'no output';
}

function failed(name: StepName, reason: string): StepVerdict {
  return { name, ok: false, reason };
}

/**
 * Cucumber alone loads one build of each package: a second one is the two copies 050 fears. Under
 * semantic-cucumber run, the report's formatter loads the other build of the same installed copy on purpose,
 * so there the rule is one installed copy, whatever its builds.
 */
function copiesVerdict(name: StepName, output: string): StepVerdict | undefined {
  const files = loadedFiles(output);
  for (const packageName of ['system', 'cucumber']) {
    const loaded = files.filter((file) => copiesOf(packageName, [file]).length > 0);
    const copies = copiesOf(packageName, files);
    if (copies.length > 1) return failed(name, `${copies.length} installed copies of ${packageName}: ${copies.join(', ')}`);
    if (name === 'run' && loaded.length > 1) return failed(name, `${packageName} loaded twice: ${loaded.join(', ')}`);
  }
  return undefined;
}

export function judgeStep(outcome: StepOutcome): StepVerdict {
  const { name, exitCode, output } = outcome;
  // Two copies come first: the error they cause downstream names anything but them (a sign-out said overridden).
  const copies = name === 'install' || name === 'browser' || name === 'typecheck' ? undefined : copiesVerdict(name, output);
  if (copies !== undefined) return exitCode === 0 ? copies : failed(name, `${copies.reason} — then exit ${exitCode ?? 'killed'}: ${failureLine(output)}`);
  if (exitCode !== 0) return failed(name, `exit ${exitCode ?? 'killed'}: ${failureLine(output)}`);
  if (name === 'install' || name === 'browser' || name === 'typecheck') return { name, ok: true };
  if (name === 'drivers') return driversVerdict(output);
  if (name === 'sequence') return sequenceVerdict(output, outcome.trace ?? '');
  if (name === 'replay') return replayVerdict(output);

  const counts = scenarioCounts(output);
  if (counts === undefined) return failed(name, `no scenario summary: ${failureLine(output)}`);
  if (counts.total !== EXPECTED_SCENARIOS) return failed(name, `${counts.total} scenarios instead of ${EXPECTED_SCENARIOS}`);
  if (counts.undefined > 0) return failed(name, `${counts.undefined} scenarios with undefined steps`);
  if (name !== 'dry-run' && counts.passed !== EXPECTED_SCENARIOS) return failed(name, `${counts.passed} of ${EXPECTED_SCENARIOS} scenarios passed`);
  return { name, ok: true };
}

/** The engines a driver cell checked: it passes when every engine passed every case of its contract. */
export function driversVerdict(output: string): StepVerdict {
  const line = output.split('\n').find((candidate) => candidate.startsWith(DRIVER_MARK));
  if (line === undefined) return failed('drivers', `no verdict written: ${failureLine(output)}`);
  const engines = JSON.parse(line.slice(DRIVER_MARK.length)) as EngineVerdict[];
  const broken = engines.filter((engine) => engine.failures.length > 0);
  if (broken.length > 0) return failed('drivers', broken.map((engine) => `${engine.engine} (${engine.failures[0] ?? ''})`).join('; '));
  // Passing beyond the ceiling is news to act on: the users are warned of a major the matrix has just proved.
  const newer = [...output.matchAll(NEWER_THAN_TESTED)].map(([, client]) => client);
  if (newer.length > 0) return failed('drivers', `passes with ${newer.join(', ')}, newer than tested: raise testedUpTo in packages/system/package.json`);
  return { name: 'drivers', ok: true };
}

const NEWER_THAN_TESTED = /^(\S+ \S+) is installed; semantic-cucumber is tested up to /gm;

interface ScenarioExecution {
  readonly scenario: string;
  readonly sequence?: { readonly steps?: readonly { readonly category: string }[] };
  readonly replay?: readonly ReplayFrame[];
}

/** The scenarios the run section of a model holds, each paired with its name. */
function scenarioRunsOf(model: string): [string, ScenarioExecution][] {
  const runs = (JSON.parse(model) as { run?: { runs?: readonly ScenarioExecution[] } }).run?.runs ?? [];
  return runs.map((run) => [run.scenario, run]);
}

/**
 * The model an otel cell's run wrote: every scenario has its sequence, the service's HTTP entry in it once, and the
 * nominal one its MySQL calls — the service was patched, and its spans tied to the scenario that caused them.
 */
export function sequenceVerdict(model: string, trace = ''): StepVerdict {
  // Said by the instrumentation itself: the sequences are missing for a cause it named, not for one to guess.
  if (sequenceNotStartedReasonOf(trace) === 'sdk-already-started') return failed('sequence', 'the instrumentation did not start: another OpenTelemetry SDK holds the service');
  if (model === '') return failed('sequence', 'the run wrote no model');
  const scenarios = scenarioRunsOf(model);
  if (scenarios.length !== EXPECTED_SCENARIOS) return failed('sequence', `${scenarios.length} scenarios in the model instead of ${EXPECTED_SCENARIOS}`);
  const categories = (execution: ScenarioExecution): string[] => (execution.sequence?.steps ?? []).map((step) => step.category);
  const requests = (execution: ScenarioExecution): number => categories(execution).filter((category) => category === 'http.in').length;
  const unseen = scenarios.filter(([, execution]) => requests(execution) === 0).map(([scenario]) => scenario);
  if (unseen.length > 0) return failed('sequence', `no request of the service tied to ${unseen.join(', ')}`);
  // Each scenario sends one request: a second one is the same request patched twice.
  const doubled = scenarios.filter(([, execution]) => requests(execution) > 1).map(([scenario]) => scenario);
  if (doubled.length > 0) return failed('sequence', `the request traced twice in ${doubled.join(', ')}: two instrumentations patched the service`);
  if (!scenarios.some(([, execution]) => categories(execution).includes('db'))) return failed('sequence', 'no database call in any sequence: mysql2 was not instrumented');
  return { name: 'sequence', ok: true };
}

interface ReplayFrame {
  readonly moment: string;
  readonly gesture?: { readonly verb: string };
}

/**
 * The model a front cell's run wrote: every scenario has its replay, the page before the click that lends, and
 * after the check the elements it read — what the report's journey shows.
 */
export function replayVerdict(model: string): StepVerdict {
  if (model === '') return failed('replay', 'the run wrote no model');
  const scenarios = scenarioRunsOf(model);
  if (scenarios.length !== EXPECTED_SCENARIOS) return failed('replay', `${scenarios.length} scenarios in the model instead of ${EXPECTED_SCENARIOS}`);
  const framesOf = (execution: ScenarioExecution): readonly ReplayFrame[] => execution.replay ?? [];
  const unclicked = scenarios.filter(([, execution]) => !framesOf(execution).some((frame) => frame.gesture?.verb === 'click')).map(([scenario]) => scenario);
  if (unclicked.length > 0) return failed('replay', `no click in the replay of ${unclicked.join(', ')}`);
  const unchecked = scenarios.filter(([, execution]) => !framesOf(execution).some((frame) => frame.moment === 'outcome')).map(([scenario]) => scenario);
  if (unchecked.length > 0) return failed('replay', `no check in the replay of ${unchecked.join(', ')}`);
  return { name: 'replay', ok: true };
}

export function judgeCell(id: string, outcomes: readonly StepOutcome[]): CellVerdict {
  const steps = outcomes.map(judgeStep);
  return { id, status: steps.every((step) => step.ok) ? 'pass' : 'fail', steps };
}

export type ControlKind = 'two-copies' | 'old-client' | 'own-sdk';

/** What each control cell is built to provoke, and the failure that proves it was caught. */
const CONTROLS: Readonly<Record<ControlKind, { readonly built: string; readonly caught: RegExp }>> = {
  'two-copies': { built: 'the two copies built on purpose', caught: /copies of|loaded twice/ },
  'old-client': { built: 'the client older than its floor', caught: /pg 8\.0\.0 is installed; semantic-cucumber needs 8\.0\.3 or later/ },
  'own-sdk': { built: 'the service\'s own OpenTelemetry SDK', caught: /another OpenTelemetry SDK holds the service/ },
};

/**
 * A control cell is built wrong on purpose: it passes when the matrix catches what it was built with, and fails
 * when the matrix would have called it sound — a check that sees nothing proves nothing about the other cells.
 */
export function judgeControl(id: string, kind: ControlKind, outcomes: readonly StepOutcome[]): CellVerdict {
  const steps = outcomes.map(judgeStep);
  const { built, caught } = CONTROLS[kind];
  const catching = steps.find((step) => caught.test(step.reason ?? ''));
  return catching === undefined
    ? { id, status: 'fail', reason: `${built} went unseen`, steps }
    : { id, status: 'pass', reason: `${built} caught by ${catching.name}`, steps };
}

export function skippedCell(id: string, reason: string): CellVerdict {
  return { id, status: 'skipped', reason, steps: [] };
}

/** The matrix at a glance: a line per cell, a column per check. */
export function summaryTable(verdicts: readonly CellVerdict[]): string {
  const mark = (verdict: CellVerdict, name: StepName): string => {
    const step = verdict.steps.find((candidate) => candidate.name === name);
    if (step === undefined) return '—';
    return step.ok ? 'ok' : 'FAIL';
  };
  const columns: StepName[] = ['install', 'browser', 'typecheck', 'dry-run', 'run', 'semantic-run', 'drivers', 'sequence', 'replay'];
  const header = `| cell | ${columns.join(' | ')} | verdict |\n|${'---|'.repeat(columns.length + 2)}`;
  // An install that went through leaves no outcome of its own: the checks after it say it did.
  const installMark = (verdict: CellVerdict): string => (verdict.steps.some((step) => step.name === 'install') ? 'FAIL' : verdict.steps.length > 0 ? 'ok' : '—');
  const lines = verdicts.map(
    (verdict) =>
      `| ${verdict.id} | ${[installMark(verdict), ...columns.slice(1).map((name) => mark(verdict, name))].join(' | ')} | ${verdict.status}${verdict.reason === undefined ? '' : `: ${verdict.reason}`} |`,
  );
  const failures = verdicts.flatMap((verdict) => verdict.steps.filter((step) => !step.ok).map((step) => `- ${verdict.id} · ${step.name}: ${step.reason}`));
  return [header, ...lines, ...(failures.length > 0 ? ['', ...failures] : [])].join('\n');
}
