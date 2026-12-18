import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isLaunch, launchOf } from '../../../src/workspace/registry/project-launch';

let repository: string;

beforeEach(() => {
  repository = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-launch-')));
  fs.writeFileSync(path.join(repository, 'package.json'), JSON.stringify({ name: 'orders' }));
  fs.mkdirSync(path.join(repository, 'test', 'integration', 'features'), { recursive: true });
});

afterEach(() => {
  fs.rmSync(repository, { recursive: true, force: true });
});

describe('what a launch confides to the server', () => {
  it('resolves every path, so the server reads the project from anywhere', () => {
    const launch = launchOf(repository, { root: 'test/integration', rootGiven: true, reports: 'out', httpRoutes: 'src/routes.ts' }, '/usr/local/bin/node22');

    expect(launch).toEqual({
      path: repository,
      name: 'orders',
      root: path.join(repository, 'test', 'integration'),
      runFile: path.join(repository, 'out', 'semantic-exec.json'),
      httpRoutes: path.join(repository, 'src', 'routes.ts'),
      runArguments: ['--root', path.join(repository, 'test', 'integration'), '--reports', path.join(repository, 'out')],
      node: '/usr/local/bin/node22',
    });
  });

  // From the service's folder, the server analysed a classic suite beside the semantic one.
  it('analyses the base of the integration tests, as the command line does, when launched from the project folder', () => {
    fs.mkdirSync(path.join(repository, 'test', 'classic', 'features'), { recursive: true });

    expect(launchOf(repository, { root: '.', rootGiven: false }).root).toBe(path.join(repository, 'test', 'integration'));
  });

  // run refuses them: the button that replays the suite would have failed for a project report --features opened.
  it('replays a run without the folders an analysis was given, which run does not read', () => {
    const launch = launchOf(repository, { root: repository, rootGiven: false, features: 'specs', steps: 'specs/steps' });

    expect(launch.runArguments).toEqual([]);
    expect(launch.features).toBe('specs');
  });

  it('replays a run with no option when the launch gave none', () => {
    expect(launchOf(repository, { root: repository, rootGiven: false }).runArguments).toEqual([]);
  });
});

describe('what is taken for a launch', () => {
  const launch = () => launchOf(repository, { root: 'test/integration', rootGiven: true }, '/usr/local/bin/node22');

  it('is a launch with the node and the arguments it is replayed with', () => {
    expect(isLaunch(launch())).toBe(true);
  });

  it('is nothing that lacks them, or holds anything else than words for arguments', () => {
    const { node: _node, ...withoutNode } = launch();

    expect(isLaunch(withoutNode)).toBe(false);
    expect(isLaunch({ ...launch(), runArguments: ['run', 1] })).toBe(false);
    expect(isLaunch(null)).toBe(false);
  });
});
