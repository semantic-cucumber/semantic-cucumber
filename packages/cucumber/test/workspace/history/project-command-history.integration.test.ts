import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createProject,
  historyPoints,
  lastRunOfTheProject,
  leaveOutForGood,
  libraryRun,
  libraryRunUnderCi,
  machineStore,
  PROJECT_NAME,
  projectFolder,
  removeProject,
  runProjectCommand,
  runsShownFromTheFiles,
  scenarioFeature,
  storeLeftForCollect,
  suiteModelText,
  suitePlayedByTheLastRun,
  write,
} from './project-probe';

beforeEach(createProject);
afterEach(removeProject);

describe('a run started by the project’s own command', () => {
  it('adds a point to the project’s history, as a run of the library does', () => {
    const run = runProjectCommand();

    expect(run.status, String(run.stderr)).toBe(0);
    expect(historyPoints()).toBe(1);
  }, 120_000);

  it('adds no point when it plays part of the suite, and says so', () => {
    const run = runProjectCommand('features/first.feature');

    expect(run.status, String(run.stderr)).toBe(0);
    expect(historyPoints()).toBe(0);
    expect(String(run.stderr)).toMatch(/1 of 2 scenarios/);
  }, 120_000);

  it('leaves the date of the last complete run to the pages, not its own', () => {
    runProjectCommand();
    const complete = lastRunOfTheProject();

    const partial = runProjectCommand('features/first.feature');

    expect(partial.status, String(partial.stderr)).toBe(0);
    expect(complete).toBeDefined();
    expect(lastRunOfTheProject()).toBe(complete);
  }, 120_000);
});

describe('a run of the library', () => {
  it('still adds a single point, not one more through its formatter', () => {
    const run = libraryRun();

    expect(run.status, String(run.stdout) + String(run.stderr)).toBe(0);
    expect(historyPoints()).toBe(1);
  }, 120_000);

  it('under CI, leaves in its reports the store a collect gathers', () => {
    const run = libraryRunUnderCi();

    expect(run.status, String(run.stdout) + String(run.stderr)).toBe(0);
    expect(storeLeftForCollect()).toBe(true);
  }, 120_000);

  it('under CI, leaves no store for a collect after a run narrowed to a feature', () => {
    const run = libraryRunUnderCi('features/first.feature');

    expect(run.status, String(run.stdout) + String(run.stderr)).toBe(0);
    expect(storeLeftForCollect()).toBe(false);
  }, 120_000);
});

describe('a run on a stack narrower than the default one', () => {
  it('joins the curve of its stack, the store keeping it for that stack, and leaves the suite model as the complete run left it', () => {
    write('semantic-cucumber.json', JSON.stringify({ stacks: { full: { vars: {} }, narrow: { vars: {}, tags: '@narrow' } }, defaultStack: 'full' }));
    write('features/first.feature', `@narrow\n${scenarioFeature('First')}`);
    const complete = libraryRun();
    expect(complete.status, String(complete.stdout) + String(complete.stderr)).toBe(0);
    const suiteModel = suiteModelText();

    const narrow = libraryRun('--stack', 'narrow');

    expect(narrow.status, String(narrow.stdout) + String(narrow.stderr)).toBe(0);
    const store = machineStore();
    const tracks = store.history.tracks(PROJECT_NAME);
    expect(tracks.flatMap((track) => store.history.track(PROJECT_NAME, track).map((point) => point.played.stack)).sort()).toEqual(['full', 'narrow']);
    expect(tracks.flatMap((track) => store.keptRuns(PROJECT_NAME).stacks(track))).toEqual(['full', 'narrow']);
    expect(suiteModelText()).toBe(suiteModel);
  }, 240_000);
});

describe('what a run writes it played of the suite', () => {
  it('is the whole suite under the project’s own command without arguments', () => {
    const run = runProjectCommand();

    expect(run.status, String(run.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['whole']);
  }, 120_000);

  it('is a part under the project’s own command narrowed to a feature', () => {
    const run = runProjectCommand('features/first.feature');

    expect(run.status, String(run.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['part']);
  }, 120_000);

  it('is the whole suite under the project’s own command when its features live in a folder its command names', () => {
    fs.renameSync(path.join(projectFolder(), 'features'), path.join(projectFolder(), 'specifications'));

    const run = runProjectCommand('specifications');

    expect(run.status, String(run.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['whole']);
  }, 120_000);

  it('is a part under the project’s own command narrowed to one scenario by its line', () => {
    const run = runProjectCommand('features/first.feature:3');

    expect(run.status, String(run.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['part']);
  }, 120_000);

  it('is the whole suite when the project’s configuration always leaves some scenarios out', () => {
    leaveOutForGood();

    const run = runProjectCommand();

    expect(run.status, String(run.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['whole']);
  }, 120_000);

  it('is the whole suite under a run of the library, a part once paths narrow it', () => {
    const whole = libraryRun();
    expect(whole.status, String(whole.stdout) + String(whole.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['whole']);

    const narrowed = libraryRun('features/first.feature');

    expect(narrowed.status, String(narrowed.stdout) + String(narrowed.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['part']);
  }, 240_000);

  it('is a part under a run of the library given a profile that plays less than the project plays by default', () => {
    write('features/first.feature', `@smoke\n${scenarioFeature('First')}`);
    write('cucumber.json', JSON.stringify({ default: { paths: ['features'], import: ['steps/steps.ts'] }, smoke: { tags: '@smoke' }, verbose: { failFast: false } }));

    const narrowed = libraryRun('--profile', 'default,smoke');
    expect(narrowed.status, String(narrowed.stdout) + String(narrowed.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['part']);

    const whole = libraryRun('--profile', 'default,verbose');

    expect(whole.status, String(whole.stdout) + String(whole.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['whole']);
  }, 240_000);

  it('is the share of its stack under a run of the library on a stack narrower than the default one', () => {
    write('semantic-cucumber.json', JSON.stringify({ stacks: { full: { vars: {} }, narrow: { vars: {}, tags: '@narrow' } }, defaultStack: 'full' }));
    write('features/first.feature', `@narrow\n${scenarioFeature('First')}`);

    const narrow = libraryRun('--stack', 'narrow');

    expect(narrow.status, String(narrow.stdout) + String(narrow.stderr)).toBe(0);
    expect(suitePlayedByTheLastRun()).toEqual(['narrowerStack']);
  }, 240_000);
});

describe('the run of reference of a project, read from the files of its runs', () => {
  it('is its whole run, with no partial one, after the project’s own command played the suite', () => {
    const run = runProjectCommand();

    expect(run.status, String(run.stderr)).toBe(0);
    expect(runsShownFromTheFiles()).toEqual({ complete: true });
  }, 120_000);

  it('is none after the project’s own command played one feature alone: that run is told partial', () => {
    const run = runProjectCommand('features/first.feature');

    expect(run.status, String(run.stderr)).toBe(0);
    expect(runsShownFromTheFiles()).toEqual({ complete: false, partial: { played: 1, total: 2 } });
  }, 120_000);

  it('stays the whole run after a run of the library narrowed to a feature, its model untouched, told as a partial one played since', () => {
    const whole = libraryRun();
    expect(whole.status, String(whole.stdout) + String(whole.stderr)).toBe(0);
    const suiteModel = suiteModelText();

    const narrowed = libraryRun('features/first.feature');

    expect(narrowed.status, String(narrowed.stdout) + String(narrowed.stderr)).toBe(0);
    expect(runsShownFromTheFiles()).toEqual({ complete: true, partial: { played: 1, total: 2 } });
    expect(suiteModelText()).toBe(suiteModel);
  }, 240_000);
});

describe('a project whose configuration always leaves some scenarios out', () => {
  it('has its run without arguments for whole run, with no partial one, and a point in its history', () => {
    leaveOutForGood();

    const run = runProjectCommand();

    expect(run.status, String(run.stderr)).toBe(0);
    expect(runsShownFromTheFiles()).toEqual({ complete: true });
    expect(historyPoints()).toBe(1);
    expect(String(run.stderr)).not.toMatch(/Partial run/);
  }, 120_000);
});
