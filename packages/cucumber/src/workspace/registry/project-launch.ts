import path from 'node:path';
import { ReportsLayout } from '../../configuration/project/reports-layout';
import { resolveIntegrationBase } from '../../configuration/project/integration-base';
import { projectName } from './project-name';
import { loadRunConfig } from '../../configuration/project/run-config';

/** The options of a launch that say where a project's suite and reports are, as the command line gave them. */
export interface LaunchOptions {
  readonly root: string;
  readonly rootGiven: boolean;
  readonly features?: string;
  readonly steps?: string;
  readonly reports?: string;
  readonly httpRoutes?: string;
  readonly httpExclude?: string;
}

/**
 * A project confided to the server: everything resolved to absolute paths, so the server reads it from
 * anywhere, and what to replay its runs with — the node and the command line of the launch that confided it.
 */
export interface ProjectLaunch {
  /** The folder the project is worked from: its registry identity, the cwd of its runs. */
  readonly path: string;
  readonly name: string;
  /** The suite's root, as analysed: the base of the integration tests, as the command line analyses it. */
  readonly root: string;
  readonly features?: string;
  readonly steps?: string;
  readonly runFile: string;
  readonly httpRoutes?: string;
  readonly httpExclude?: string;
  /** What `semantic-cucumber run` takes again to replay the suite as it was launched. */
  readonly runArguments: readonly string[];
  /** The node that ran the launch: a project may need its own version (one runs on 22, another on 24). */
  readonly node: string;
}

export function isLaunch(value: unknown): value is ProjectLaunch {
  const candidate = value as Partial<ProjectLaunch> | null;
  return (
    typeof candidate?.path === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.root === 'string' &&
    typeof candidate.runFile === 'string' &&
    typeof candidate.node === 'string' &&
    Array.isArray(candidate.runArguments) &&
    candidate.runArguments.every((argument) => typeof argument === 'string')
  );
}

export function launchOf(cwd: string, options: LaunchOptions, node: string = process.execPath): ProjectLaunch {
  const config = loadRunConfig(cwd);
  const givenRoot = path.resolve(cwd, options.root);
  const reports = ReportsLayout.ofRun(cwd, options.reports, config.reports);
  const base = resolveIntegrationBase(path.resolve(cwd, options.rootGiven ? options.root : (config.root ?? options.root)));
  const flag = (name: string, value: string | undefined): string[] => (value === undefined ? [] : [name, value]);
  const fromCwd = path.relative(cwd, base);
  // The folder the project is worked from; a suite reached by --root from elsewhere is its own.
  const projectPath = !fromCwd.startsWith('..') && !path.isAbsolute(fromCwd) ? cwd : base;
  return {
    path: projectPath,
    name: projectName(base, projectPath),
    root: base,
    ...(options.features !== undefined ? { features: options.features } : {}),
    ...(options.steps !== undefined ? { steps: options.steps } : {}),
    runFile: reports.runFile,
    ...(options.httpRoutes !== undefined ? { httpRoutes: path.resolve(cwd, options.httpRoutes) } : {}),
    ...(options.httpExclude !== undefined ? { httpExclude: options.httpExclude } : {}),
    runArguments: [
      ...(options.rootGiven ? ['--root', givenRoot] : []),
      ...flag('--reports', options.reports === undefined ? undefined : reports.folder),
    ],
    node,
  };
}
