import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { launchedBy, projectInPlace, useOf } from '../../../src/workspace/registry/project-in-place';

let repository: string;

beforeEach(() => {
  repository = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-place-')));
  fs.writeFileSync(path.join(repository, 'package.json'), JSON.stringify({ name: 'orders' }));
});

afterEach(() => {
  fs.rmSync(repository, { recursive: true, force: true });
});

const place = (extra: { root?: string; rootGiven?: boolean } = {}) => ({ cwd: repository, root: extra.root ?? repository, rootGiven: extra.rootGiven ?? false });

describe('the project a command plays in', () => {
  it('is the folder the command runs from, when its suite lies under test/integration', () => {
    fs.mkdirSync(path.join(repository, 'test', 'integration', 'features'), { recursive: true });

    expect(projectInPlace(place())).toEqual({ path: repository, name: 'orders', reports: path.join(repository, 'reports') });
  });

  it('is recognised by its semantics alone, as init leaves it before any feature', () => {
    fs.mkdirSync(path.join(repository, 'semantics'));

    expect(projectInPlace(place())?.path).toBe(repository);
  });

  it('is none where there is neither features nor semantics', () => {
    expect(projectInPlace(place())).toBeUndefined();
  });

  it('is the suite itself when --root reaches it from elsewhere', () => {
    const suite = path.join(repository, '..', `${path.basename(repository)}-suite`);
    fs.mkdirSync(path.join(suite, 'features'), { recursive: true });
    try {
      expect(projectInPlace(place({ root: suite, rootGiven: true }))?.path).toBe(suite);
    } finally {
      fs.rmSync(suite, { recursive: true, force: true });
    }
  });

  it('reads its reports folder from semantic-cucumber.json', () => {
    fs.mkdirSync(path.join(repository, 'features'));
    fs.writeFileSync(path.join(repository, 'semantic-cucumber.json'), JSON.stringify({ reports: 'out/reports' }));

    expect(projectInPlace(place())?.reports).toBe(path.join(repository, 'out', 'reports'));
  });
});

describe('what a command did in its project', () => {
  const project = () => ({ path: repository, name: 'orders', reports: path.join(repository, 'reports') });
  const now = new Date('2026-10-05T12:00:00Z');

  it('brings the report and the model a run wrote', () => {
    const startedAt = new Date(Date.now() - 1000);
    fs.mkdirSync(path.join(repository, 'reports'));
    fs.writeFileSync(path.join(repository, 'reports', 'semantic-report.html'), '<html>');
    fs.writeFileSync(path.join(repository, 'reports', 'orders.model.json'), '{}');

    const use = useOf(project(), 'run', startedAt, now);

    expect(use.run?.report).toBe(path.join(repository, 'reports', 'semantic-report.html'));
    expect(use.run?.model).toBe(path.join(repository, 'reports', 'orders.model.json'));
  });

  it('says the run partial when whoever launched it narrowed it to part of the suite', () => {
    const startedAt = new Date(Date.now() - 1000);
    fs.mkdirSync(path.join(repository, 'reports'));
    fs.writeFileSync(path.join(repository, 'reports', 'semantic-report.html'), '<html>');

    expect(useOf(project(), 'run', startedAt, now, true).run?.partial).toBe(true);
    expect(useOf(project(), 'run', startedAt, now).run).not.toHaveProperty('partial');
  });

  it('brings no run when the run stopped before writing its report', () => {
    fs.mkdirSync(path.join(repository, 'reports'));
    fs.writeFileSync(path.join(repository, 'reports', 'semantic-report.html'), '<html>');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(repository, 'reports', 'semantic-report.html'), old, old);

    expect(useOf(project(), 'run', new Date(), now).run).toBeUndefined();
  });

  it('brings no run for another command, a report written beside it notwithstanding', () => {
    fs.mkdirSync(path.join(repository, 'reports'));
    fs.writeFileSync(path.join(repository, 'reports', 'semantic-report.html'), '<html>');

    expect(useOf(project(), 'report', new Date(0), now)).toEqual({ path: repository, name: 'orders', at: now });
  });
});

describe('how a command launched its project, kept for the server', () => {
  const use = { path: '/p', name: 'p', at: new Date('2026-10-05T12:00:00Z') };
  const launch = { path: '/p', name: 'p', root: '/p/test', runFile: '/p/reports/semantic-exec.json', runArguments: [], node: '/usr/bin/node' };

  it('is kept for a command played in the project itself', () => {
    expect(launchedBy(use, launch, false).launch).toEqual(launch);
  });

  it('is not kept from a run of part of the suite, which the server would replay as the whole', () => {
    expect(launchedBy(use, { ...launch, runArguments: ['--reports', '/p/reports/ide'] }, true)).toEqual(use);
  });

  it('is not kept from a suite reached by --root from elsewhere', () => {
    expect(launchedBy(use, { ...launch, path: '/elsewhere' }, false)).toEqual(use);
  });
});
