import { CONFIGURATION_FILE } from '../../../configuration/project/schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { usableRunConfig } from '../../../configuration/project/run-config';
import { NO_STACK } from '../../../configuration/project/run-timings';
import { resolveStack } from '../../../configuration/project/run-stacks';
import type { HistoryDirectory } from '../history-directory';
import { MAIN_TRACK, trackLine } from './home-trends';
import type { ProjectSnapshot } from './project-snapshot';

/** A curve of a project's history: one track on one stack, whose points measure one population. */
export interface ProjectCurve {
  /** The branch on the stack shown first; the branch and the stack on another. */
  readonly name: string;
  readonly track: string;
  readonly stack: string;
  readonly snapshots: readonly ProjectSnapshot[];
  readonly forkAt?: string;
  /** The curve of main on the same stack: a branch is compared with it by default. */
  readonly main?: string;
  /** The tags its stack plays, as last measured: its points count part of the suite. */
  readonly filter?: string;
}

/**
 * Every curve of a project, the branch checked out first, on the shown stack first; the branch checked out on the
 * shown stack is kept even before its first point, the home's gauges read it.
 */
export function projectCurves(history: HistoryDirectory, projectId: string, current: string, shownStack: string, forkOf: (track: string) => string | undefined): ProjectCurve[] {
  const tracks = [...new Set([current, ...history.tracks(projectId)])];
  const ownStacks = new Map(tracks.map((track) => [track, new Set(history.track(projectId, track).map((snapshot) => snapshot.played.stack))]));
  const stacks = [...new Set([shownStack, ...[...ownStacks.values()].flatMap((own) => [...own]).sort()])];
  const curveOf = (track: string, stack: string): ProjectCurve => {
    const forkAt = track === MAIN_TRACK ? undefined : forkOf(track);
    const snapshots = trackLine(history, projectId, track, stack, forkAt);
    const filter = snapshots.at(-1)?.played.tags;
    const main = track !== MAIN_TRACK && ownStacks.get(MAIN_TRACK)?.has(stack) === true ? curveName(MAIN_TRACK, stack, shownStack) : undefined;
    return {
      name: curveName(track, stack, shownStack),
      track,
      stack,
      snapshots,
      ...(forkAt !== undefined ? { forkAt } : {}),
      ...(main !== undefined ? { main } : {}),
      ...(filter !== undefined ? { filter } : {}),
    };
  };
  return tracks.flatMap((track) =>
    stacks
      .filter((stack) => ownStacks.get(track)?.has(stack) === true || (track === current && stack === shownStack))
      .map((stack) => curveOf(track, stack)),
  );
}

function curveName(track: string, stack: string, shownStack: string): string {
  return stack === shownStack ? track : `${track} · ${stack}`;
}

/**
 * The stack a project shows first: the one its configuration plays by default. Where no configuration can tell — a
 * project known from the store only, one whose stacks name no default —, the stack it was last measured on.
 */
export function shownStackOf(projectPath: string, snapshots: readonly ProjectSnapshot[] | (() => readonly ProjectSnapshot[])): string {
  const lastMeasured = (): string => [...(typeof snapshots === 'function' ? snapshots() : snapshots)].sort((left, right) => left.at.localeCompare(right.at)).at(-1)?.played.stack ?? NO_STACK;
  if (!fs.existsSync(path.join(projectPath, CONFIGURATION_FILE))) return lastMeasured();
  try {
    return resolveStack(usableRunConfig(projectPath), undefined)?.label ?? NO_STACK;
  } catch {
    return lastMeasured();
  }
}
