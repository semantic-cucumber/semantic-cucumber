import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { check } from '../../packages/cucumber/src/model/check';
import { readReportModelFile } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import { modelFileName } from '../../packages/cucumber/src/configuration/project/reports-layout';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { httpRoutesFrom, routesSourceOf } from '../../packages/cucumber/src/model/facts/project/route-inventory';
import { buildReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { readRunAssets, readRunFile } from '../../packages/cucumber/src/model/facts/run/run-file';
import { DEMO_SHOP_STACK_LOCK, StackLock, withStackLock } from '../../apps/demo-shop/shared/src/stack-lock';
import { replaceForOneRun } from './mutation-files';
import { composeFileOf, publishedPortOf, tracedConfiguration } from './traced-service';

/** One `semantic-cucumber run` of a service, as a user types it, into a reports folder of its own. */
export interface SuiteRun {
  readonly service: string;
  readonly integrationBase: string;
  readonly stack?: string;
  readonly reports: string;
  /** The features to play; the whole suite when empty. */
  readonly targets: readonly string[];
  /** Played with the service instrumented, so the report carries its sequence diagrams. */
  readonly traced?: boolean;
  /** Played as a CI job, which keeps its history in a store beside its reports, away from the developer's. */
  readonly keepsHistory?: boolean;
  /** Plays the scenarios the stack's tags leave out too: the report tells how far the move to the stack has come. */
  readonly allScenarios?: boolean;
}

export function runArguments({ stack, reports, targets, allScenarios }: SuiteRun): string[] {
  return [
    'semantic-cucumber',
    'run',
    ...targets,
    '--reports',
    reports,
    '--no-serve',
    ...(stack === undefined ? [] : ['--stack', stack]),
    ...(allScenarios === true ? ['--all-scenarios'] : []),
  ];
}

/** A run that stopped before its scenarios, a hook of the suite failing: what it printed says why. */
export class RunStoppedBeforeScenarios extends Error {
  constructor(
    message: string,
    readonly output: string,
  ) {
    super(message);
  }
}

/** Plays the run; a failed scenario is not an error here, a run that wrote nothing is. */
export function playSuite(run: SuiteRun): ReportModel {
  fs.rmSync(run.reports, { recursive: true, force: true });
  fs.mkdirSync(run.reports, { recursive: true });
  const configuration = run.traced === true ? traceTheService(run) : undefined;
  let played;
  try {
    played = playOnce(run);
  } finally {
    configuration?.restore();
  }
  fs.writeFileSync(path.join(run.reports, 'play.log'), `${played.stdout}\n${played.stderr}`);
  const runFile = path.join(run.reports, 'semantic-exec.json');
  if (!fs.existsSync(runFile)) {
    throw new RunStoppedBeforeScenarios(
      `The run of ${run.service} wrote no ${runFile}; its output is in ${path.join(run.reports, 'play.log')}.`,
      `${played.stdout}\n${played.stderr}`,
    );
  }
  return modelOf(run, runFile);
}

// Another session may be playing the demo-shop stack: its ports are fixed and every run tears it down.
const STACK_WAITING = {
  pollMs: 5_000,
  giveUpAfterMs: 60 * 60_000,
  onWait: (current: { holder: string; command: string; since: string }) =>
    console.error(`Waiting for the demo-shop stack, held by ${current.holder} (${current.command}) since ${current.since}…`),
};

function playOnce(run: SuiteRun) {
  const play = () =>
    spawnSync('npx', runArguments(run), {
      cwd: run.service,
      encoding: 'utf8',
      env: run.keepsHistory === true ? { ...quietEnvironment(), CI: '1', CI_JOB_NAME: 'report-mutations' } : quietEnvironment(),
      maxBuffer: 64 * 1024 * 1024,
    });
  return withStackLock(new StackLock(DEMO_SHOP_STACK_LOCK), 'report-mutations (front-suite-b8)', `run ${path.basename(run.service)}`, STACK_WAITING, play);
}

/** What the run printed, as the developer reads it at the end of `run`. */
export function runConsoleOf(reports: string): string {
  return fs.readFileSync(path.join(reports, 'play.log'), 'utf8');
}

/** `check` reading the run of these reports, as the developer types it after a run. */
export function checkOf(service: string, reports: string): string {
  const checked = spawnSync('npx', ['semantic-cucumber', 'check', '--reports', reports], { cwd: service, encoding: 'utf8', env: quietEnvironment() });
  return `${checked.stdout}\n${checked.stderr}`;
}

/** `check` on the service's folder as it stands, with no run to read: what it prints, and whether it refuses. */
export function checkAlone(service: string): { readonly output: string; readonly refused: boolean } {
  const checked = spawnSync('npx', ['semantic-cucumber', 'check'], { cwd: service, encoding: 'utf8', env: quietEnvironment() });
  return { output: `${checked.stdout}\n${checked.stderr}`, refused: checked.status !== 0 };
}

// A play must not join the developer's registry of projects, nor print in their language: the readers know English.
function quietEnvironment(): NodeJS.ProcessEnv {
  return { ...process.env, SEMANTIC_CUCUMBER_NO_REGISTRY: '1', SEMANTIC_CUCUMBER_LOCALE: 'en' };
}

/** The service's configuration replaced for one run by the instrumented one; it comes back with `restore`. */
function traceTheService(run: SuiteRun): { restore(): void } {
  const file = path.join(run.service, 'semantic-cucumber.json');
  const original = JSON.parse(fs.readFileSync(file, 'utf8')) as { env?: { up?: string } };
  const composeFile = path.resolve(run.service, composeFileOf(original.env?.up));
  const service = path.basename(run.service);
  const traced = tracedConfiguration(original, {
    tool: path.join(import.meta.dirname, 'traced-service.ts'),
    composeFile,
    service,
    serviceFolder: run.service,
    traceFile: path.join(run.reports, 'sequence.ndjson'),
    port: publishedPortOf(composeFile, service),
  });
  return replaceForOneRun(file, `${JSON.stringify(traced, null, 2)}\n`);
}

/**
 * The model the run froze, the one the report shows. A run narrowed to some features freezes none, so as not
 * to replace the suite's: its model is built here, the same way, and only its scenarios are read from it.
 */
function modelOf(run: SuiteRun, runFile: string): ReportModel {
  const project = JSON.parse(fs.readFileSync(path.join(run.service, 'package.json'), 'utf8')).name as string;
  const frozen = path.join(run.reports, modelFileName(project));
  if (run.targets.length === 0) {
    if (!fs.existsSync(frozen)) throw new Error(`The run of ${run.service} froze no model; its output is in ${path.join(run.reports, 'play.log')}.`);
    return readReportModelFile(frozen);
  }
  // The same route inventory as the lib's own model, or the HTTP coverage of a partial run would differ from a full one.
  const routes = httpRoutesFrom(routesSourceOf(run.service, run.integrationBase));
  return buildReportModel(check({ root: run.integrationBase }), { http: routes, runs: readRunFile(runFile), project, replayAssets: readRunAssets(runFile) });
}

/** Where the suite's semantics, steps and features live, as `run` reads it from the service's configuration. */
export function integrationRootOf(serviceFolder: string): string {
  const configuration = path.join(serviceFolder, 'semantic-cucumber.json');
  if (!fs.existsSync(configuration)) return 'test/integration';
  const root = (JSON.parse(fs.readFileSync(configuration, 'utf8')) as { root?: unknown }).root;
  return typeof root === 'string' ? root : 'test/integration';
}
