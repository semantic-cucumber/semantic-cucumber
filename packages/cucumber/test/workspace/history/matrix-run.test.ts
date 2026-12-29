import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { modelFileName } from '../../../src/configuration/project/reports-layout';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';
import { readReportModelFile, writeFrozenModel } from '../../../src/model/facts/run/frozen-model';
import { writeRunFile } from '../../../src/model/facts/run/run-file';
import { recordRun, machineStore } from '../../../src/workspace/history/run-history';
import { ALL_STACKS, RunRepository } from '../../../src/workspace/history/run-repository';
import { oneAct, passedRunOf, severalWhenSuite, twoActs } from '../../model/judgements/project/run/several-when-suite';

// Each stack plays in a process of its own, and its scenarios bear the end of that process.
const MYSQL_ENDED = new Date('2026-10-24T19:28:00Z');
const KAFKA_ENDED = new Date('2026-10-24T19:28:24Z');

let project: { path: string; name: string };
let access: { file: string; env: NodeJS.ProcessEnv };

beforeEach(() => {
  project = { path: fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-')), name: 'shop' };
  access = { file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'registry-')), 'projects.json'), env: {} };
  const git = (...args: string[]) => execFileSync('git', ['-C', project.path, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'start');
});

const playedOn = (stack: string, ended: Date, suitePlayed: ScenarioRun['suitePlayed'] = 'whole'): ScenarioRun[] => [oneAct, twoActs].map((scenario) => ({ ...passedRunOf(scenario), stack, suitePlayed, endedAt: ended.getTime() }));

function written(folder: string, runs: readonly ScenarioRun[]): { model: string; run: string } {
  const reports = path.join(project.path, folder);
  fs.mkdirSync(reports, { recursive: true });
  writeRunFile(path.join(reports, 'semantic-exec.json'), runs);
  writeFrozenModel(reports, 'shop', severalWhenSuite, runs);
  return { run: path.join(reports, 'semantic-exec.json'), model: path.join(reports, modelFileName('shop')) };
}

function keptOn(stack: string, runs: readonly ScenarioRun[]): void {
  const files = written(`reports/stacks/${stack}`, runs);
  expect(recordRun({ project, model: readReportModelFile(files.model), stack, files }, access)).toBeUndefined();
}

const runsOfTheClone = (run: string) => RunRepository.ofClone(project, run, machineStore(access));

describe('a run of every stack, as `run --stack all` leaves it', () => {
  it('is the run of reference, whole, and that of all stacks, though its stacks ended one after the other', () => {
    keptOn('mysql', playedOn('mysql', MYSQL_ENDED));
    keptOn('kafka', playedOn('kafka', KAFKA_ENDED));
    const files = written('reports', [...playedOn('mysql', MYSQL_ENDED), ...playedOn('kafka', KAFKA_ENDED)]);

    const runs = runsOfTheClone(files.run);

    expect(runs.reference()).toEqual({ complete: { ...files, at: KAFKA_ENDED } });
    expect(runs.runOfAllStacks()).toEqual({ track: 'main', stack: ALL_STACKS, files: { ...files, at: KAFKA_ENDED } });
    expect(runs.referenceDate()).toEqual(KAFKA_ENDED);
    expect(runs.partialCloneRun()).toBeUndefined();
  });

  it('gives way to the run of one stack played since', () => {
    keptOn('mysql', playedOn('mysql', MYSQL_ENDED));
    const matrix = written('reports', [...playedOn('mysql', MYSQL_ENDED), ...playedOn('kafka', KAFKA_ENDED)]);
    keptOn('kafka', playedOn('kafka', new Date('2026-10-24T20:00:00Z')));

    expect(runsOfTheClone(matrix.run).runOfAllStacks()).toBeUndefined();
  });
});

describe('a run of one stack, kept as it ended', () => {
  it('is known for the last run of its clone, a stack narrower than the suite too', () => {
    const narrow = playedOn('kafka', KAFKA_ENDED, 'narrowerStack').slice(0, 1);
    const files = written('reports', narrow);
    recordRun({ project, model: readReportModelFile(files.model), stack: 'kafka', files }, access);

    expect(runsOfTheClone(files.run).reference()).toEqual({ complete: files });
  });
});

describe('two narrowed runs, one after the other', () => {
  it('give no complete run: the model of the first is no model of the suite', () => {
    const files = written('reports', playedOn('mysql', MYSQL_ENDED, 'part').slice(0, 1));
    writeRunFile(files.run, playedOn('mysql', KAFKA_ENDED, 'part').slice(1));

    expect(runsOfTheClone(files.run).reference()).toEqual({ partial: { files, played: { played: 1, total: 2 }, at: KAFKA_ENDED } });
  });
});
