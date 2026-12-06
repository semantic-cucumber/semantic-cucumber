import * as fs from 'node:fs';
import type { ReplayAssets } from '@semantic-cucumber/system';
import { restoreKeyframe, SharedNodeTable, type SharedNode } from '@semantic-cucumber/replay';
import type { ScenarioRun, ScenarioStatus } from './execution';

/**
 * The durable trace of a run — the raw per-scenario outcomes, on disk.
 *
 * A run costs minutes; the report it feeds is re-derived in milliseconds. So the
 * outcomes outlive the HTML: written once here, they let `report --from-run`
 * re-render the execution report at will — after a change of the report, say — without
 * paying for the run again. The HTML embeds the same data, but reading it back
 * from a 500 KB page is scraping; this file is the contract.
 *
 * Versioned so a later shape change is a decision, not a silent misread.
 */
const FORMAT_VERSION = 2;

export interface RunFile {
  readonly version: number;
  readonly runs: readonly ScenarioRun[];
  /** The assets the replays reference, shared by the whole run. */
  readonly assets?: ReplayAssets;
  /** The replays' DOM subtrees, each kept once: a keyframe holds only its root's hash. */
  readonly replayNodes?: Readonly<Record<string, SharedNode>>;
  readonly testRunHookFailed?: true;
}

const STATUSES: ReadonlySet<string> = new Set<ScenarioStatus>([
  'passed',
  'failed',
  'pending',
  'skipped',
  'undefined',
  'ambiguous',
  'unknown',
]);

export function writeRunFile(
  target: string,
  runs: readonly ScenarioRun[],
  { assets, testRunHookFailed = false }: { readonly assets?: ReplayAssets; readonly testRunHookFailed?: boolean } = {},
): void {
  // Compact: replay snapshots are deep trees that indentation more than doubles.
  fs.writeFileSync(target, JSON.stringify({ ...runFileOf(runs, assets), ...(testRunHookFailed ? { testRunHookFailed: true } : {}) }));
}

/** What a run file holds: the frozen model keeps the same, so that both read back alike. */
export function runFileOf(runs: readonly ScenarioRun[], assets?: ReplayAssets): RunFile {
  const { shared, replayNodes } = sharedRuns(runs);
  return {
    version: FORMAT_VERSION,
    runs: shared,
    ...(assets !== undefined ? { assets } : {}),
    ...(Object.keys(replayNodes).length > 0 ? { replayNodes } : {}),
  };
}

function sharedRuns(runs: readonly ScenarioRun[]): { shared: ScenarioRun[]; replayNodes: Readonly<Record<string, SharedNode>> } {
  const nodes = new SharedNodeTable();
  const shared = runs.map((run) => (run.replay === undefined ? run : { ...run, replay: run.replay.map((keyframe) => nodes.share(keyframe)) }));
  return { shared, replayNodes: nodes.nodes() };
}

/**
 * The runs as a report read back from the run file sees them: sharing numbers the snapshot nodes
 * again, and the ids a keyframe refers to with them. A report built from the live runs must use
 * that numbering too, or an element's nodes point at other nodes of the page it shows.
 */
export function runsAsShared(runs: readonly ScenarioRun[]): ScenarioRun[] {
  const { shared, replayNodes } = sharedRuns(runs);
  return shared.map((run) => (run.replay === undefined ? run : { ...run, replay: run.replay.map((keyframe) => restoreKeyframe(keyframe, replayNodes)) }));
}

/** The assets the run's replays reference, or undefined for a run that captured none. */
export function readRunAssets(source: string): ReplayAssets | undefined {
  const parsed = JSON.parse(fs.readFileSync(source, 'utf8')) as { assets?: ReplayAssets };
  return parsed.assets;
}

export function readTestRunHookFailed(source: string): boolean {
  const parsed = JSON.parse(fs.readFileSync(source, 'utf8')) as { testRunHookFailed?: true };
  return parsed.testRunHookFailed === true;
}

export function readRunFile(source: string): readonly ScenarioRun[] {
  const parsed: unknown = JSON.parse(fs.readFileSync(source, 'utf8'));
  refuseEarlierFormat(source, parsed);
  if (!isRunFile(parsed)) {
    throw new Error(`Unreadable run file: ${source} (expected format: { version, runs[] })`);
  }
  return runsOf(parsed);
}

// A file of an earlier format is refused rather than read as best it can: format 1 records no scope of the pages, and
// every element of its replays would count for no page.
function refuseEarlierFormat(source: string, parsed: unknown): void {
  const version = typeof parsed === 'object' && parsed !== null ? (parsed as { version?: unknown }).version : undefined;
  if (typeof version !== 'number' || version >= FORMAT_VERSION) return;
  throw new Error(
    `The run file ${source} was written by an earlier version of semantic-cucumber (format ${version}, this one reads format ${FORMAT_VERSION}). Run the scenarios again to write it anew.`,
  );
}

/** The runs of a run file, each replay keyframe given back its nodes. */
export function runsOf(file: RunFile): readonly ScenarioRun[] {
  const nodes = file.replayNodes;
  if (nodes === undefined) return file.runs;
  return file.runs.map((run) => (run.replay === undefined ? run : { ...run, replay: run.replay.map((keyframe) => restoreKeyframe(keyframe, nodes)) }));
}

export function isRunFile(value: unknown): value is RunFile {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { runs?: unknown };
  return Array.isArray(candidate.runs) && candidate.runs.every(isScenarioRun);
}

function isScenarioRun(value: unknown): value is ScenarioRun {
  if (typeof value !== 'object' || value === null) return false;
  const run = value as Record<string, unknown>;
  return (
    typeof run.feature === 'string' &&
    typeof run.scenario === 'string' &&
    typeof run.durationMs === 'number' &&
    typeof run.status === 'string' &&
    STATUSES.has(run.status)
  );
}
