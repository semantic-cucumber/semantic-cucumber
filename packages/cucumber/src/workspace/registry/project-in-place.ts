import { frontOfModel } from './applications/front-model';
import fs from 'node:fs';
import path from 'node:path';
import { resolveIntegrationBase } from '../../configuration/project/integration-base';
import { projectName } from './project-name';
import { loadRunConfig } from '../../configuration/project/run-config';
import { modelFileName } from '../../model/facts/run/frozen-model';
import { ReportsLayout } from '../../configuration/project/reports-layout';
import type { ProjectLaunch } from './project-launch';
import type { ProjectUse } from './project-registry';

/** Where a command was played, as its options say. */
export interface CommandPlace {
  readonly cwd: string;
  readonly root: string;
  readonly rootGiven: boolean;
  readonly reports?: string;
}

export interface ProjectInPlace {
  readonly path: string;
  readonly name: string;
  /** Where `run` writes its report and its model. */
  readonly reports: string;
}

/** The project a command plays in, if any: a suite has its `features/` or its `semantics/`. */
export function projectInPlace(place: CommandPlace): ProjectInPlace | undefined {
  const config = loadRunConfig(place.cwd);
  const base = resolveIntegrationBase(path.resolve(place.cwd, place.rootGiven ? place.root : (config.root ?? place.root)));
  if (!['features', 'semantics'].some((folder) => fs.existsSync(path.join(base, folder)))) return undefined;
  const fromCwd = path.relative(place.cwd, base);
  const insideCwd = !fromCwd.startsWith('..') && !path.isAbsolute(fromCwd);
  return {
    // The folder the project is worked from, where its reports land; a suite reached by --root from elsewhere is its own.
    path: insideCwd ? place.cwd : base,
    name: projectName(base, place.cwd),
    reports: ReportsLayout.ofRun(place.cwd, place.reports, config.reports).folder,
  };
}

/**
 * What a command did in a project. Only a run that wrote its report brings a run: one stopped before it
 * leaves the former run in place. A run narrowed to part of the suite says so, for the registry to keep the full one.
 */
export function useOf(project: ProjectInPlace, command: string, startedAt: Date, now: Date, partial = false): ProjectUse {
  const use = { path: project.path, name: project.name, at: now };
  if (command !== 'run') return use;
  const report = ReportsLayout.of(project.reports).page;
  const written = modifiedAt(report);
  if (written === undefined || written.getTime() < startedAt.getTime()) return use;
  const model = path.join(project.reports, modelFileName(project.name));
  const front = fs.existsSync(model) ? frontOfModel(model) : undefined;
  return { ...use, run: { at: written, report, ...(fs.existsSync(model) ? { model } : {}), ...(partial ? { partial: true } : {}), ...(front === undefined ? {} : { front }) } };
}

function modifiedAt(file: string): Date | undefined {
  try {
    return fs.statSync(file).mtime;
  } catch {
    return undefined;
  }
}

/**
 * The use with how the command launched its project, for the server to take it back with: only a launch of
 * the project itself, and never a run of part of the suite, which the server would replay as the whole.
 */
export function launchedBy(use: ProjectUse, launch: ProjectLaunch, partial: boolean): ProjectUse {
  return launch.path === use.path && !partial ? { ...use, launch } : use;
}
