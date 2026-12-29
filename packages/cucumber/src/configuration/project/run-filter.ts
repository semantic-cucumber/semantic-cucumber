import { RefusedInput } from '../../support/failures/refused-input';
import path from 'node:path';
import type { ISourcesCoordinates } from '@cucumber/cucumber/api';
import { allOf } from './run-stacks';
import { NO_STACK } from './run-timings';

type LoadSources = (sources: ISourcesCoordinates) => Promise<{ readonly plan: readonly unknown[] }>;
type LoadNamedSources = (sources: ISourcesCoordinates) => Promise<{ readonly plan: readonly { readonly name: string }[] }>;

/** The sources of a run narrowed by a tag filter, and the share of the suite they keep. */
export interface FilteredSources {
  readonly sources: ISourcesCoordinates;
  readonly played: number;
  readonly declared: number;
}

/**
 * Narrows a run to the scenarios a filter selects, on top of what the suite's own
 * configuration already filters: `declared` counts what the suite plays without the stacks, so
 * that « 3/5 » says how far a migration has come, not how many scenarios are tagged @wip.
 */
export async function filterScenariosByTags(
  loadSources: LoadSources,
  sources: ISourcesCoordinates,
  filter: string | undefined,
): Promise<FilteredSources | undefined> {
  if (filter === undefined) return undefined;
  const narrowed = { ...sources, tagExpression: allOf([sources.tagExpression, filter]) ?? '' };
  const declared = (await loadSources(sources)).plan.length;
  const played = (await loadSources(narrowed)).plan.length;
  return { sources: narrowed, played, declared };
}

/**
 * Narrows a run to the folders, files or lines given on the command line, counting against the whole suite: « 3 of 13 »
 * says that only part of it plays, which nothing said before.
 */
export async function narrowToPaths(
  loadSources: LoadSources,
  sources: ISourcesCoordinates,
  targets: readonly string[],
): Promise<FilteredSources | undefined> {
  if (targets.length === 0) return undefined;
  const narrowed = { ...sources, paths: [...targets] };
  const declared = (await loadSources(sources)).plan.length;
  const played = (await loadSources(narrowed)).plan.length;
  return { sources: narrowed, played, declared };
}

/** How many scenarios the sources hold, once every filter is applied. */
export async function plannedScenarios(loadSources: LoadSources, sources: ISourcesCoordinates): Promise<number> {
  return (await loadSources(sources)).plan.length;
}

/** The names of the cases Cucumber will play, one per case: an outline's examples share their name. */
export async function plannedScenarioNames(loadSources: LoadNamedSources, sources: ISourcesCoordinates): Promise<string[]> {
  return (await loadSources(sources)).plan.map((pickle) => pickle.name);
}

/**
 * A run narrowed by hand — paths or `--tags` — plays part of the suite. Its model must not replace the one of the
 * whole suite, which the report and the reference check read. A stack narrower than the default one is
 * told apart by `stackNarrowsTheSuite`: its point still joins its own curve of the history.
 */
export function isPartialRun(targets: readonly string[], tags: string | undefined): boolean {
  return targets.length > 0 || (tags !== undefined && tags.trim() !== '');
}

/**
 * What a run played of the suite, written by whoever started it: the whole of it, the share of a stack narrower than
 * the default one, or a part chosen by hand. Written once, so that nothing reading the run has to count it again.
 */
export type SuitePlayed = 'whole' | 'narrowerStack' | 'part';

/**
 * What `run` played, which knows its arguments and its stack: paths or `--tags` choose a part, on whatever stack. A
 * Cucumber profile may play less than the project does by default, which the arguments do not tell: none is said
 * then, and the formatter reads it from what was played, as under the project's own command.
 */
export function suitePlayedBy({ partial, narrowed, profiled = false }: { readonly partial: boolean; readonly narrowed: boolean; readonly profiled?: boolean }): SuitePlayed | undefined {
  if (partial) return 'part';
  if (narrowed) return 'narrowerStack';
  return profiled ? undefined : 'whole';
}

/**
 * What a run played of the scenarios the project plays by default, each named by its file and line. A project that
 * always leaves some scenarios out plans without them: its run without arguments is its whole suite.
 */
export function suitePlayedAmong(planned: readonly string[], played: readonly string[]): SuitePlayed {
  const reached = new Set(played);
  return planned.length > 0 && planned.every((scenario) => reached.has(scenario)) ? 'whole' : 'part';
}

/** The stack a run's point joins the history on, with the tags that stack plays when it plays part of the suite. */
export interface HistoryStack {
  readonly label: string;
  readonly tags?: string;
}

/**
 * Where a run's point goes in the history: on its stack, whose curve says the tags it plays; nowhere for a partial
 * run, whatever folder it writes to — a scenario run from the IDE moved the suite's curve.
 */
export function historyStackOf(partial: boolean, stack: { readonly label: string; readonly tags?: string } | undefined): HistoryStack | undefined {
  if (partial) return undefined;
  if (stack === undefined) return { label: NO_STACK };
  return { label: stack.label, ...(stack.tags !== undefined ? { tags: stack.tags } : {}) };
}

/** A partial run writes no model where the suite's lives; in a folder of its own, an IDE's, it writes what it played. */
export function leavesTheSuiteModel(partial: boolean, reports: string, suiteReports: string): boolean {
  return partial && path.resolve(reports) === path.resolve(suiteReports);
}

/** What a run plays: the scenarios its filter keeps, or all of them, classified against the stack's. */
export interface RunSelection {
  /** The tag expression that narrows the run, if any. */
  readonly filter?: string;
  /** With `--all-scenarios`: the stack's expression, which marks the scenarios already migrated. */
  readonly migration?: string;
}

/**
 * `--all-scenarios` plays a filtered stack without its filter, to find what passes already: the
 * stack's expression then marks scenarios instead of leaving the others out. A `--tags` given by
 * hand still narrows the run — one domain at a time.
 */
export function selectScenarios(stackTags: string | undefined, tags: string | undefined, allScenarios: boolean): RunSelection {
  if (!allScenarios) {
    const filter = allOf([stackTags, tags]);
    return filter === undefined ? {} : { filter };
  }
  if (stackTags === undefined) {
    throw new RefusedInput(
      '--all-scenarios plays a stack without its "tags", to tell which scenarios pass on it already: ' +
        'the chosen stacks declare none.',
    );
  }
  return { ...(tags !== undefined && tags.trim() !== '' ? { filter: tags } : {}), migration: stackTags };
}
