import { RefusedInput, parsedJson } from '../../../support/failures/refused-input';
import { OtherFormat } from '../../../support/failures/other-format';
import { numberIn, readFormat, type PersistedFormat } from '../../../support/files/persisted-format';
import * as fs from 'node:fs';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { restoreKeyframe, SharedNodeTable, type SharedNode } from '@semantic-cucumber/replay/internal';
import type { ScenarioRun, ScenarioStatus } from './execution';
import type { HeldSystems } from './held-systems';
import { persistedRunOf, runRead, type PersistedRun } from './persisted-run';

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
export const RUN_FORMAT = 3;

const PERSISTED: PersistedFormat = { current: RUN_FORMAT, numberOf: (content) => numberIn(content, 'format') ?? numberIn(content, 'version') };

/** What played a run, and when it started: whoever reads the run back or merges it keeps it, never the version that reads. */
export interface RunProvenance {
  readonly libraryVersion?: string;
  /** In ISO. */
  readonly startedAt?: string;
  readonly environment?: { readonly node: string; readonly cucumber: string; readonly os: string; readonly osVersion: string };
}

export interface RunFile extends RunProvenance {
  readonly format: typeof RUN_FORMAT;
  readonly runs: readonly PersistedRun[];
  /** The assets the replays reference, shared by the whole run. */
  readonly assets?: Adapters.ReplayAssets;
  /** The replays' DOM subtrees, each kept once: a keyframe holds only its root's hash. */
  readonly replayNodes?: Readonly<Record<string, SharedNode>>;
  readonly testRunHookFailed?: true;
  /** What the loaded steps held: absent from an earlier run, its analysis then reads the sources alone. */
  readonly heldSystems?: HeldSystems;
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

export interface RunCircumstances {
  readonly assets?: Adapters.ReplayAssets;
  readonly testRunHookFailed?: boolean;
  readonly provenance?: RunProvenance;
  readonly heldSystems?: HeldSystems;
}

export function writeRunFile(
  target: string,
  runs: readonly ScenarioRun[],
  { assets, testRunHookFailed = false, provenance = {}, heldSystems }: RunCircumstances = {},
): void {
  // Compact: replay snapshots are deep trees that indentation more than doubles.
  fs.writeFileSync(target, JSON.stringify({ ...withProvenance(runFileOf(runs, assets), provenance), ...(testRunHookFailed ? { testRunHookFailed: true } : {}), ...(heldSystems === undefined ? {} : { heldSystems }) }));
}

/** What a run file holds: the frozen model keeps the same, so that both read back alike. */
export function runFileOf(runs: readonly ScenarioRun[], assets?: Adapters.ReplayAssets): RunFile {
  const { shared, replayNodes } = sharedRuns(runs);
  return {
    format: RUN_FORMAT,
    runs: shared.map(persistedRunOf),
    ...(assets !== undefined ? { assets } : {}),
    ...(Object.keys(replayNodes).length > 0 ? { replayNodes } : {}),
  };
}

export function withProvenance({ format, ...run }: RunFile, provenance: RunProvenance): RunFile {
  return { format, ...provenance, ...run };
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
export function readRunAssets(source: string): Adapters.ReplayAssets | undefined {
  return (contentOf(source) as { assets?: Adapters.ReplayAssets }).assets;
}

export function readRunProvenance(source: string): RunProvenance {
  const { libraryVersion, startedAt, environment } = contentOf(source) as RunProvenance;
  return { ...(libraryVersion === undefined ? {} : { libraryVersion }), ...(startedAt === undefined ? {} : { startedAt }), ...(environment === undefined ? {} : { environment }) };
}

/** The runs as they are written, their replays not rebuilt. */
export function runsWrittenIn(source: string): readonly ScenarioRun[] | undefined {
  const { runs } = contentOf(source) as Partial<RunFile>;
  return Array.isArray(runs) ? runs.map(runRead) : undefined;
}

export function readTestRunHookFailed(source: string): boolean {
  return (contentOf(source) as { testRunHookFailed?: true }).testRunHookFailed === true;
}

export function readRunHeldSystems(source: string): HeldSystems | undefined {
  return (contentOf(source) as { heldSystems?: HeldSystems }).heldSystems;
}

export function readRunFile(source: string): readonly ScenarioRun[] {
  const content = contentOf(source);
  if (!isRunFile(content)) {
    throw new RefusedInput(`Unreadable run file: ${source} (expected format: { format, runs[] })`);
  }
  return runsOf(content);
}

// An earlier format is refused rather than brought up to date: the scenarios write the file again, and nothing else
// is lost with it. What a store keeps of a run is its model.
function contentOf(source: string): unknown {
  const content = parsedJson(fs.readFileSync(source, 'utf8'), source);
  const reading = readFormat(content, PERSISTED);
  if (reading.kind === 'newer' || reading.kind === 'older') throw new OtherFormat(source, reading.format, RUN_FORMAT);
  return reading.kind === 'read' ? reading.content : content;
}

/** The runs of a run file, each replay keyframe given back its nodes. */
export function runsOf(file: RunFile): readonly ScenarioRun[] {
  const runs = file.runs.map(runRead);
  const nodes = file.replayNodes;
  if (nodes === undefined) return runs;
  return runs.map((run) => (run.replay === undefined ? run : { ...run, replay: run.replay.map((keyframe) => restoreKeyframe(keyframe, nodes)) }));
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
