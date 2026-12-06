import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createProject,
  historyPoints,
  libraryRun,
  PROJECT_NAME,
  projectFolder,
  removeProject,
  runProjectCommand,
  runsOfTheLastRunFile,
  runsShownFromTheFiles,
  scenarioFeature,
  suitePlayedByTheLastRun,
  write,
} from './project-probe';

// A run Cucumber stopped before some scenarios: at its first failure under fail-fast, a step without definition
// counting as one. It is told apart by what happened, never by its option nor by a count of skipped scenarios: a
// scenario Cucumber never started has every result skipped, its hooks never run. Decided by the owner on 2026-11-28:
// the run carries a banner of its own, joins no history and leaves the model of the suite as it was, as a run of part
// of the suite does, and keeps the figures of the whole suite. A run whose project skips scenarios by a hook, and a
// run under fail-fast that nothing stopped, are runs of the whole suite.
//
// The project: three features run in the order of their names, the second failing once told to.
const FAILING_STEP = "Given('it fails', () => {\n  throw new Error('failed on purpose');\n});\n";
const STEPS = `import { Before, Given } from '@cucumber/cucumber';\n\nGiven('nothing happens', () => {});\n${FAILING_STEP}`;
const WITH_FAIL_FAST = { default: { paths: ['features'], import: ['steps/steps.ts'], failFast: true } };

function threeFeatures(): void {
  fs.rmSync(path.join(projectFolder(), 'features'), { recursive: true, force: true });
  write('features/a-first.feature', scenarioFeature('First'));
  write('features/b-second.feature', scenarioFeature('Second'));
  write('features/c-third.feature', scenarioFeature('Third'));
  write('steps/steps.ts', STEPS);
}

function secondFails(): void {
  write('features/b-second.feature', 'Feature: Second\n\n  Scenario: Second is played\n    Given it fails\n');
}

function secondHasAStepWithoutDefinition(): void {
  write('features/b-second.feature', 'Feature: Second\n\n  Scenario: Second is played\n    Given nobody defined this step\n');
}

function thirdFails(): void {
  write('features/c-third.feature', 'Feature: Third\n\n  Scenario: Third is played\n    Given it fails\n');
}

const notStartedOfTheLastRun = (): unknown[] => runsOfTheLastRunFile().filter((run) => run['notStarted'] === true).map((run) => run['scenario']);
const output = (run: { stdout: unknown; stderr: unknown }): string => `${String(run.stdout)}${String(run.stderr)}`;
const page = (): string => fs.readFileSync(path.join(projectFolder(), 'reports', 'semantic-report.html'), 'utf8');
const model = (): string => fs.readFileSync(path.join(projectFolder(), 'reports', `${PROJECT_NAME}.model.json`), 'utf8');

beforeEach(() => {
  createProject();
  threeFeatures();
});
afterEach(removeProject);

describe('a run of the library that Cucumber stopped at its first failure', () => {
  beforeEach(() => write('cucumber.json', JSON.stringify(WITH_FAIL_FAST)));

  it('writes which scenarios Cucumber never started: the ones after the failure', () => {
    secondFails();

    const run = libraryRun();

    expect(run.status, output(run)).toBe(1);
    expect(notStartedOfTheLastRun()).toEqual(['Third is played']);
  }, 120_000);

  it('adds no point to the history and leaves the model of the suite as the last complete run left it', () => {
    const complete = libraryRun();
    expect(complete.status, output(complete)).toBe(0);
    const suiteModel = model();

    secondFails();
    const interrupted = libraryRun();

    expect(interrupted.status, output(interrupted)).toBe(1);
    expect(historyPoints()).toBe(1);
    expect(model()).toBe(suiteModel);
    expect(runsShownFromTheFiles()).toEqual({ complete: true, partial: { played: 3, total: 3 }, interrupted: { started: 2, total: 3 } });
    expect(output(interrupted)).toContain(`The model reports/${PROJECT_NAME}.model.json is left as it was.`);
    expect(output(interrupted)).not.toContain('Partial run');
  }, 240_000);

  it('names no model at its end when the suite has none yet: it wrote none', () => {
    secondFails();

    const run = libraryRun();

    expect(output(run)).toContain("Interrupted run, 2 of 3 scenarios started. No point is added to the project's history.");
    expect(output(run)).not.toContain('is left as it was');
    expect(fs.existsSync(path.join(projectFolder(), 'reports', `${PROJECT_NAME}.model.json`))).toBe(false);
  }, 120_000);

  it('says at its end how many scenarios it started, and that it joins no history', () => {
    secondFails();

    const run = libraryRun();

    expect(output(run)).toContain("Interrupted run, 2 of 3 scenarios started. No point is added to the project's history.");
  }, 120_000);

  it('shows above its pages the banner of an interrupted run, with the scenarios it started', () => {
    secondFails();

    libraryRun();

    expect(page()).toContain('"id":"interruptedRunBanner"');
    expect(page()).toContain('"key":"report.interruptedRun.title","params":{"count":2,"started":2,"total":3}');
  }, 120_000);

  it('stops at a step without definition as at a failure', () => {
    secondHasAStepWithoutDefinition();

    libraryRun();

    expect(notStartedOfTheLastRun()).toEqual(['Third is played']);
    expect(historyPoints()).toBe(0);
  }, 120_000);

  it('is a run of the whole suite still: what it played of the suite does not change', () => {
    secondFails();

    libraryRun();

    expect(suitePlayedByTheLastRun()).toEqual(['whole']);
  }, 120_000);
});

describe('a run of the library that Cucumber did not stop', () => {
  it('is no interrupted run under fail-fast when every scenario passes: it keeps its point, without a banner', () => {
    write('cucumber.json', JSON.stringify(WITH_FAIL_FAST));

    const run = libraryRun();

    expect(run.status, output(run)).toBe(0);
    expect(notStartedOfTheLastRun()).toEqual([]);
    expect(historyPoints()).toBe(1);
    expect(page()).not.toContain('"id":"interruptedRunBanner"');
  }, 120_000);

  it('is no interrupted run under fail-fast when its last scenario fails: nothing was left to stop', () => {
    write('cucumber.json', JSON.stringify(WITH_FAIL_FAST));
    thirdFails();

    const run = libraryRun();

    expect(run.status, output(run)).toBe(1);
    expect(notStartedOfTheLastRun()).toEqual([]);
    expect(historyPoints()).toBe(1);
  }, 120_000);

  it('is no interrupted run when its project skips a feature by a hook: it keeps its point, without a banner', () => {
    write('steps/steps.ts', `${STEPS}Before(({ pickle }) => (pickle.uri.endsWith('b-second.feature') ? 'skipped' : undefined));\n`);

    const run = libraryRun();

    expect(run.status, output(run)).toBe(0);
    expect(notStartedOfTheLastRun()).toEqual([]);
    expect(historyPoints()).toBe(1);
    expect(page()).not.toContain('"id":"interruptedRunBanner"');
  }, 120_000);
});

describe('a run of part of the suite that Cucumber stopped at its first failure', () => {
  it('shows both banners, that of a part and that of an interrupted run, and adds no point', () => {
    write('cucumber.json', JSON.stringify(WITH_FAIL_FAST));
    secondFails();

    const run = libraryRun('features/b-second.feature', 'features/c-third.feature');

    expect(output(run)).toContain('Interrupted run, 1 of 2 scenarios started. No point is added to the project');
    expect(notStartedOfTheLastRun()).toEqual(['Third is played']);
    expect(page()).toContain('"id":"partialRunBanner"');
    expect(page()).toContain('"id":"interruptedRunBanner"');
    expect(historyPoints()).toBe(0);
  }, 120_000);
});

describe('a run of the project’s own command that Cucumber stopped at its first failure', () => {
  it('writes which scenarios Cucumber never started, as a run of the library does', () => {
    secondFails();

    const run = runProjectCommand('--fail-fast');

    expect(run.status, output(run)).toBe(1);
    expect(notStartedOfTheLastRun()).toEqual(['Third is played']);
  }, 120_000);

  it('adds no point to the history, says so, and shows the banner of an interrupted run', () => {
    secondFails();

    const run = runProjectCommand('--fail-fast');

    expect(historyPoints()).toBe(0);
    expect(output(run)).toContain("Interrupted run, 2 of 3 scenarios started. No point is added to the project's history.");
    expect(page()).toContain('"id":"interruptedRunBanner"');
  }, 120_000);

  it('writes its model with what it played, the reference of the project staying the last complete run, kept in the history', () => {
    const complete = runProjectCommand();
    expect(complete.status, output(complete)).toBe(0);

    secondFails();
    runProjectCommand('--fail-fast');

    expect(historyPoints()).toBe(1);
    expect(runsShownFromTheFiles()).toEqual({ complete: false, partial: { played: 3, total: 3 }, interrupted: { started: 2, total: 3 } });
  }, 240_000);

  it('is no interrupted run without fail-fast, whatever fails: every scenario was started', () => {
    secondFails();

    const run = runProjectCommand();

    expect(run.status, output(run)).toBe(1);
    expect(notStartedOfTheLastRun()).toEqual([]);
    expect(historyPoints()).toBe(1);
  }, 120_000);
});
