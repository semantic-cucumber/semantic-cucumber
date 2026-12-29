import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { ProjectHub } from '../../../src/entry-points/server/project-hub';
import { launchOf } from '../../../src/workspace/registry/project-launch';
import { createProject, libraryRun, PROJECT_NAME, projectFolder, removeProject, write } from './project-probe';

// What the model of a run keeps of the sources it read, for the page served later to tell whether they changed since.
const git = (...args: string[]): string =>
  execFileSync('git', ['-C', projectFolder(), '-c', 'user.email=suite@example.com', '-c', 'user.name=suite', ...args], { encoding: 'utf8' });
const revisionKept = (): unknown => (JSON.parse(fs.readFileSync(path.join(projectFolder(), 'reports', `${PROJECT_NAME}.model.json`), 'utf8')) as { revision?: unknown }).revision;

function keptInGit(): void {
  write('.gitignore', 'reports/\nnode_modules\n');
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'the suite');
}

/** The banners of the page the server serves for the last run of the project. */
function bannersServed(): string[] {
  const launch = launchOf(projectFolder(), { root: '.', rootGiven: false });
  const hub = new ProjectHub({
    version: '1.2.0',
    registered: () => [],
    settings: () => ({ file: '/conf/config.json', port: 4242 }),
    translate: createTranslator(CATALOGS.en, 'en'),
    locale: () => 'en',
    runnerOf: () => ({ run: async () => true }),
  });
  hub.confide(launch);
  const page = hub.render(`/projects/${launch.name}/execution`);
  const embedded = /<script id="frameView" type="application\/json">(.*?)<\/script>/s.exec(page)?.[1];
  return ((JSON.parse(embedded ?? '{"banners":[]}') as { banners: { id: string }[] }).banners).map((banner) => banner.id);
}

/** A feature written again after the run, as a checkout and back or an editor saving it unchanged leave it. */
function writtenAgainUnchanged(): void {
  const feature = path.join(projectFolder(), 'features', 'first.feature');
  const later = new Date(Date.now() + 60_000);
  fs.writeFileSync(feature, fs.readFileSync(feature, 'utf8'));
  fs.utimesSync(feature, later, later);
}

beforeEach(createProject);
afterEach(removeProject);

describe('the model a run of the library writes in a project kept in git', () => {
  beforeEach(keptInGit);

  it('keeps the commit of the sources it read, its branch and subject, not dirty when none had changes', () => {
    const run = libraryRun();

    expect(JSON.parse(fs.readFileSync(path.join(projectFolder(), 'reports', `${PROJECT_NAME}.model.json`), 'utf8'))).toMatchObject({ suiteFolder: '', analysis: { models: expect.arrayContaining([expect.objectContaining({ feature: 'features/first.feature' })]) as unknown } });
    expect(run.status, `${String(run.stdout)}${String(run.stderr)}`).toBe(0);
    expect(revisionKept()).toEqual({ commit: git('rev-parse', 'HEAD').trim(), branch: git('rev-parse', '--abbrev-ref', 'HEAD').trim(), subject: git('log', '-1', '--format=%s').trim(), dirty: false });
  }, 120_000);

  it('says the sources were dirty when a feature had changes not committed', () => {
    write('features/first.feature', 'Feature: First\n\n  Scenario: First is played again\n    Given nothing happens\n');

    libraryRun();

    expect(revisionKept()).toMatchObject({ commit: git('rev-parse', 'HEAD').trim(), dirty: true });
  }, 120_000);
});

describe('the page served for a run, its sources written again since', () => {
  it('shows no banner of the sources on the commit the run read, nothing changed in them', () => {
    keptInGit();
    libraryRun();
    writtenAgainUnchanged();

    expect(bannersServed()).not.toContain('sourcesChangedBanner');
  }, 120_000);

  it('shows the banner once a commit was made since the run, telling by the dates of the files', () => {
    keptInGit();
    libraryRun();
    git('commit', '-q', '--allow-empty', '-m', 'later');
    writtenAgainUnchanged();

    expect(bannersServed()).toContain('sourcesChangedBanner');
  }, 120_000);

  it('shows the banner of a project outside git, telling by the dates of the files', () => {
    libraryRun();
    writtenAgainUnchanged();

    expect(bannersServed()).toContain('sourcesChangedBanner');
  }, 120_000);
});
