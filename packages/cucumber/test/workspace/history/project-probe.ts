import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPOSITORY_ROOT } from '../../package-paths';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';
import { registryFile } from '../../../src/configuration/user/registry-location';
import { shownRunsOf } from '../../../src/workspace/history/run-repository';

// A project of two scenarios, written in the repository for each test, played by the project's own command or by a
// run of the library, with a home of its own: what a run keeps in the history is read there.
const CUCUMBER = path.join(REPOSITORY_ROOT, 'node_modules/@cucumber/cucumber/bin/cucumber.js');
const SEMANTIC_CUCUMBER = path.join(REPOSITORY_ROOT, 'packages/cucumber/bin/semantic-cucumber.js');
export const PROJECT_NAME = 'history-probe';

let project: string;
let home: string;

export function projectFolder(): string {
  return project;
}

export function write(relative: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(project, relative)), { recursive: true });
  fs.writeFileSync(path.join(project, relative), content);
}

export function scenarioFeature(title: string): string {
  return `Feature: ${title}\n\n  Scenario: ${title} is played\n    Given nothing happens\n`;
}

function environment(): NodeJS.ProcessEnv {
  const { CI: _ci, SEMANTIC_CUCUMBER_NO_REGISTRY: _noRegistry, ...inherited } = process.env;
  return { ...inherited, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'AppData', 'Local'), XDG_STATE_HOME: path.join(home, 'state') };
}

/** The project's own command, as a team's script or CI calls Cucumber with the library's formatter. */
export function runProjectCommand(...argumentsOfCucumber: string[]): ReturnType<typeof spawnSync> {
  const formatOptions = { root: '.', run: 'reports/semantic-exec.json', out: 'reports/semantic-report.html', serve: false };
  const features = argumentsOfCucumber.filter((argument) => !argument.startsWith('--'));
  const options = argumentsOfCucumber.filter((argument) => argument.startsWith('--'));
  return spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      CUCUMBER,
      ...(features.length > 0 ? features : ['features']),
      ...options,
      '--import', 'steps/steps.ts',
      '--format', '@semantic-cucumber/cucumber/execution-report:reports/.execution-report.stream',
      '--format-options', JSON.stringify(formatOptions),
    ],
    { cwd: project, env: environment(), encoding: 'utf8' },
  );
}

export function machineStore(): ProjectStore {
  return new ProjectStore(path.join(path.dirname(registryFile({ platform: process.platform, env: environment(), home })), 'store'));
}

export function historyPoints(): number {
  const store = machineStore();
  return store.history.tracks(PROJECT_NAME).reduce((sum, track) => sum + store.history.track(PROJECT_NAME, track).length, 0);
}

export function libraryRun(...options: string[]): ReturnType<typeof spawnSync> {
  return spawnSync(process.execPath, [SEMANTIC_CUCUMBER, 'run', '--no-serve', ...options], { cwd: project, env: environment(), encoding: 'utf8' });
}

export function lastRunOfTheProject(): string | undefined {
  const file = registryFile({ platform: process.platform, env: environment(), home });
  return new ProjectRegistry(file).list().find((entry) => fs.realpathSync(entry.path) === fs.realpathSync(project))?.lastRun;
}

function runFilesUnder(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return runFilesUnder(full);
    return entry.name === 'semantic-exec.json' ? [full] : [];
  });
}

/** The runs of the last run file written, as it keeps them. */
export function runsOfTheLastRunFile(): readonly Record<string, unknown>[] {
  const [last] = runFilesUnder(path.join(project, 'reports')).sort((first, second) => fs.statSync(second).mtimeMs - fs.statSync(first).mtimeMs);
  return (JSON.parse(fs.readFileSync(last!, 'utf8')) as { runs: Record<string, unknown>[] }).runs;
}

/** What the last run file written says its run played of the suite, each scenario's word once. */
export function suitePlayedByTheLastRun(): unknown[] {
  return [...new Set(runsOfTheLastRunFile().map((run) => run['suitePlayed']))];
}

/** A project whose own configuration always leaves some scenarios out: its run without arguments is its whole suite. */
export function leaveOutForGood(): void {
  write('features/later.feature', `@later\n${scenarioFeature('Later')}`);
  write('cucumber.json', JSON.stringify({ default: { paths: ['features'], tags: 'not @later' } }));
}

/** The runs the pages of the project show, read from the files its runs wrote in its reports, without a store. */
export function runsShownFromTheFiles(): {
  readonly complete: boolean;
  readonly partial?: { readonly played: number; readonly total: number };
  readonly interrupted?: { readonly started: number; readonly total: number };
} {
  const reports = path.join(project, 'reports');
  const shown = shownRunsOf({ model: path.join(reports, `${PROJECT_NAME}.model.json`), run: path.join(reports, 'semantic-exec.json') }, undefined);
  return {
    complete: shown.complete !== undefined,
    ...(shown.partial === undefined ? {} : { partial: shown.partial.played }),
    ...(shown.partial?.interrupted === undefined ? {} : { interrupted: shown.partial.interrupted }),
  };
}

export function createProject(): void {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'history-home-'));
  // Inside the repository, not a temporary folder: a project the user keeps, which the registry takes in.
  project = fs.mkdtempSync(path.join(__dirname, '.probe-'));
  write('package.json', JSON.stringify({ name: PROJECT_NAME, private: true }));
  write('features/first.feature', scenarioFeature('First'));
  write('features/second.feature', scenarioFeature('Second'));
  write('steps/steps.ts', "import { Given } from '@cucumber/cucumber';\n\nGiven('nothing happens', () => {});\n");
  fs.symlinkSync(path.join(REPOSITORY_ROOT, 'node_modules'), path.join(project, 'node_modules'), 'dir');
}

export function removeProject(): void {
  fs.rmSync(project, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
}
