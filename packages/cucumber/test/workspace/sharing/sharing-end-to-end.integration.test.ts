import { execFileSync, type spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { HubControl } from '../../../src/entry-points/server/hub-control';
import { gitWithoutPrompt } from '../../../src/workspace/sharing/git-runner';
import { choicesAmong } from '../../../src/workspace/registry/applications/project-choices';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { readReportModelFile } from '../../../src/model/facts/run/frozen-model';
import {
  createProject,
  environmentOf,
  homeFolder,
  keptProjectFolder,
  libraryCommandIn,
  PROJECT_NAME,
  projectFolder,
  removeProject,
  storeOfMachine,
  write,
} from '../history/project-probe';
import { bareRepository, cloned, pushFolder, scratch } from './hub-fixtures';

let root: string;
const otherFolders: string[] = [];

beforeEach(() => {
  createProject();
  root = scratch();
});

afterEach(() => {
  removeProject();
  for (const folder of otherFolders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
});

interface Machine {
  readonly home: string;
  readonly project: string;
}

const firstMachine = (): Machine => ({ home: homeFolder(), project: projectFolder() });

// The probe lives in the library's repository: committed in a repository of its own, its runs land on a branch the
// test chooses, whatever branch — or detached head, in CI — the library is on.
function commitTheSuiteOn(branch: string): void {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: projectFolder() });
  git('init', '--quiet', `--initial-branch=${branch}`);
  fs.writeFileSync(path.join(projectFolder(), '.gitignore'), 'node_modules\nreports\n');
  git('add', '--all');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'the suite');
}

function otherMachine(): Machine {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'history-other-home-'));
  const project = keptProjectFolder();
  otherFolders.push(home, project);
  fs.rmdirSync(project);
  execFileSync('git', ['clone', '--quiet', projectFolder(), project]);
  fs.symlinkSync(fs.readlinkSync(path.join(projectFolder(), 'node_modules')), path.join(project, 'node_modules'), 'dir');
  return { home, project };
}

function succeeded(answer: ReturnType<typeof spawnSync>): void {
  expect(answer.status, `${String(answer.stdout)}${String(answer.stderr)}`).toBe(0);
}

function command(machine: Machine, ...argumentsOfTheCommand: string[]): void {
  succeeded(libraryCommandIn(machine.project, environmentOf(machine.home), ...argumentsOfTheCommand));
}

// No command fetches: the project's page does, through the server's control, which this calls as the page would.
function fetchOn(machine: Machine): void {
  const control = new HubControl({
    build: 'build-1',
    choices: () => choicesAmong([{ path: machine.project, name: PROJECT_NAME }], undefined),
    store: () => storeOfMachine(machine.home),
    git: gitWithoutPrompt,
    translate: createTranslator(CATALOGS.en, 'en'),
    now: () => new Date(),
  });
  const reply = control.fetch({ owner: { kind: 'project', id: PROJECT_NAME } });
  expect(reply.status, reply.body).toBe(200);
}

function heldBy(store: ProjectStore) {
  return store.history.tracks(PROJECT_NAME).map((track) => {
    const latest = store.latest(PROJECT_NAME, track);
    return {
      track,
      points: store.history.track(PROJECT_NAME, track),
      model: latest === undefined ? undefined : fs.readFileSync(latest.model, 'utf8'),
      at: latest?.at.toISOString(),
    };
  });
}

describe('results shared through a repository, from one machine to a fresh clone on another', () => {
  it('brings the other machine the points and the last run the first one published, as they were', () => {
    write('semantic-cucumber.json', JSON.stringify({ hub: bareRepository(root) }));
    commitTheSuiteOn('main');
    const first = firstMachine();
    command(first, 'run', '--no-serve');
    command(first, 'history', 'publish');
    const other = otherMachine();

    fetchOn(other);

    const published = heldBy(storeOfMachine(first.home));
    expect(published.map(({ track, points }) => [track, points.length])).toEqual([['main', 1]]);
    expect(published[0]!.model).toContain('First is played');
    expect(heldBy(storeOfMachine(other.home))).toEqual(published);
  }, 240_000);
});

const RESULTS = 'team/results';
const PUSHING_ADDRESS = `https://gitlab-ci-token:job@gitlab.example/${RESULTS}.git`;

// A job checks the commit out afresh and its reports reach the last job as an artifact, kept under the job's name.
function ciJob(job: string, stack: string, artifacts: string): void {
  fs.rmSync(path.join(projectFolder(), 'reports'), { recursive: true, force: true });
  const environment = { ...environmentOf(homeFolder()), CI: 'true', CI_JOB_NAME: job, CI_COMMIT_REF_NAME: 'main' };
  succeeded(libraryCommandIn(projectFolder(), environment, 'run', '--no-serve', '--stack', stack));
  fs.cpSync(path.join(projectFolder(), 'reports'), path.join(artifacts, job, 'reports'), { recursive: true });
}

// git itself leads GitLab's address of the results repository to the one on disk: the command runs unchanged.
function collect(repository: string, artifacts: string): void {
  const environment = {
    ...environmentOf(homeFolder()),
    CI: 'true',
    CI_SERVER_URL: 'https://gitlab.example',
    CI_JOB_TOKEN: 'job',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${repository}.insteadOf`,
    GIT_CONFIG_VALUE_0: PUSHING_ADDRESS,
  };
  succeeded(libraryCommandIn(artifacts, environment, 'history', 'collect', '--into', RESULTS));
}

describe('a pipeline that plays the project on two stacks, collected, then fetched by a machine that runs it', () => {
  it('keeps a curve and a last run per stack, the machine’s own run on the default stack replacing none of the other', () => {
    const repository = bareRepository(root);
    write('semantic-cucumber.json', JSON.stringify({ hub: repository, stacks: { full: { vars: {} }, narrow: { vars: {}, tags: '@narrow' } }, defaultStack: 'full' }));
    write('features/first.feature', '@narrow\nFeature: First\n\n  Scenario: First is played\n    Given nothing happens\n');
    commitTheSuiteOn('main');
    const first = firstMachine();
    command(first, 'run', '--no-serve');
    command(first, 'history', 'publish');
    const artifacts = path.join(root, 'artifacts');
    ciJob('tests-full', 'full', artifacts);
    ciJob('tests-narrow', 'narrow', artifacts);
    const narrowModel = fs.readFileSync(new ProjectStore(path.join(artifacts, 'tests-narrow', 'reports', 'store')).latest(PROJECT_NAME, 'main', 'narrow')!.model, 'utf8');

    collect(repository, artifacts);
    const other = otherMachine();
    fetchOn(other);
    // Its own commit: the machines of the test bear one host's name, so a run of the same commit would measure it again.
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '--allow-empty', '-m', 'later'], { cwd: other.project });
    command(other, 'run', '--no-serve');

    const store = storeOfMachine(other.home);
    expect(store.history.tracks(PROJECT_NAME)).toEqual(['main']);
    expect(store.history.track(PROJECT_NAME, 'main').map((point) => `${point.played.stack}:${point.measuredBy.kind}`).sort()).toEqual(['full:ci', 'full:local', 'full:local', 'narrow:ci']);
    expect(store.keptRuns(PROJECT_NAME).stacks('main')).toEqual(['full', 'narrow']);
    expect(fs.readFileSync(store.latest(PROJECT_NAME, 'main', 'narrow')!.model, 'utf8')).toBe(narrowModel);
    expect(fs.readFileSync(store.latest(PROJECT_NAME, 'main', 'full')!.model, 'utf8')).toBe(fs.readFileSync(path.join(other.project, 'reports', `${PROJECT_NAME}.model.json`), 'utf8'));
  }, 600_000);
});

/**
 * The results repository a project of two passing scenarios published with semantic-cucumber 0.1.2, the last version
 * before 1.0: its pages left out, which every publication writes again, and the machine's name made neutral.
 */
const PUBLISHED_BY_0_1_2 = path.join(__dirname, 'fixtures', 'results-0.1.2');

function repositoryPublishedBy012(): string {
  const repository = bareRepository(root);
  pushFolder(repository, root, PUBLISHED_BY_0_1_2);
  return repository;
}

const publishedFile = (relative: string): string => fs.readFileSync(path.join(PUBLISHED_BY_0_1_2, 'projects', PROJECT_NAME, relative), 'utf8');

describe('a results repository a 0.1.2 published, taken up by this version', () => {
  it('is fetched whole, its last run read as the report of its two passing scenarios', () => {
    write('semantic-cucumber.json', JSON.stringify({ hub: repositoryPublishedBy012() }));
    const machine = firstMachine();

    fetchOn(machine);

    const store = storeOfMachine(machine.home);
    expect(store.history.tracks(PROJECT_NAME)).toEqual(['main']);
    expect(store.history.track(PROJECT_NAME, 'main').map((point) => point.libraryVersion)).toEqual(['0.1.2']);
    const report = readReportModelFile(store.latest(PROJECT_NAME, 'main')!.model);
    expect(report.scenarios.map((scenario) => scenario.scenario)).toEqual(['First is played', 'Second is played']);
    expect(report.execution?.summary).toMatchObject({ passed: 2, total: 2 });
  }, 240_000);

  it('keeps every line and the last run the 0.1.2 published when this version publishes a run of its own, never fetched', () => {
    const repository = repositoryPublishedBy012();
    write('semantic-cucumber.json', JSON.stringify({ hub: repository }));
    commitTheSuiteOn('next');
    const machine = firstMachine();
    command(machine, 'run', '--no-serve');

    command(machine, 'history', 'publish');

    const published = path.join(cloned(repository, root), 'projects', PROJECT_NAME);
    for (const file of ['history/main.jsonl', 'latest/main/model.json', 'latest/main/run.json', 'latest/main/at.json']) {
      expect(fs.readFileSync(path.join(published, file), 'utf8'), file).toBe(publishedFile(file));
    }
    expect(fs.readdirSync(path.join(published, 'history')).sort()).toEqual(['main.jsonl', 'next.jsonl']);
  }, 240_000);
});
