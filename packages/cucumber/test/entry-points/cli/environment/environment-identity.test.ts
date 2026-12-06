import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applicationCodeState, composeNamesItself, composeProjectName, configurationFingerprint } from '../../../../src/entry-points/cli/environment/environment-identity';

describe('the compose project the library names', () => {
  it('takes the project’s name, so that two folders named alike no longer share their containers', () => {
    expect(composeProjectName('orders')).toBe('orders');
    expect(composeProjectName('inventory-api')).toBe('inventory-api');
  });

  it('turns a scoped package name into what Compose accepts: lowercase letters, digits, dashes and underscores', () => {
    expect(composeProjectName('@demo-shop/orders')).toBe('demo-shop-orders');
    expect(composeProjectName('Orders API')).toBe('orders-api');
  });

  it('starts with a letter or a digit', () => {
    expect(composeProjectName('_internal')).toBe('internal');
    expect(composeProjectName('@@@')).toBe('semantic-cucumber');
  });
});

describe('the fingerprint of an environment’s configuration', () => {
  let project: string;
  beforeEach(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-config-'));
    fs.writeFileSync(path.join(project, 'docker-compose.yml'), 'services:\n  db:\n    image: mysql:8\n');
  });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  const env = { up: 'docker compose up -d', down: 'docker compose down --volumes' };

  it('stays the same while nothing changes', () => {
    expect(configurationFingerprint(project, env, { DB: 'mysql' })).toBe(configurationFingerprint(project, env, { DB: 'mysql' }));
  });

  it('changes with a compose file', () => {
    const before = configurationFingerprint(project, env, {});
    fs.writeFileSync(path.join(project, 'docker-compose.yml'), 'services:\n  db:\n    image: mysql:9\n');
    expect(configurationFingerprint(project, env, {})).not.toBe(before);
  });

  it('changes with a compose file the up command names, whatever its name or folder', () => {
    fs.mkdirSync(path.join(project, 'ci'));
    for (const [file, up] of [
      ['docker-compose-ci.yml', 'docker compose -f docker-compose-ci.yml up -d'],
      ['ci/stack.yaml', "docker compose --file 'ci/stack.yaml' up -d"],
    ] as const) {
      fs.writeFileSync(path.join(project, file), 'services:\n  db:\n    image: mysql:8\n');
      const before = configurationFingerprint(project, { up }, {});
      fs.writeFileSync(path.join(project, file), 'services:\n  db:\n    image: mysql:9\n');
      expect(configurationFingerprint(project, { up }, {})).not.toBe(before);
    }
  });

  it('changes with the env section and with the variables of the stack', () => {
    const before = configurationFingerprint(project, env, { DB: 'mysql' });
    expect(configurationFingerprint(project, { ...env, up: 'docker compose up -d --build' }, { DB: 'mysql' })).not.toBe(before);
    expect(configurationFingerprint(project, env, { DB: 'postgres' })).not.toBe(before);
  });
});

describe('the state of the application’s code', () => {
  let project: string;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: project, stdio: 'ignore' });

  beforeEach(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-code-'));
    fs.mkdirSync(path.join(project, 'src'));
    fs.mkdirSync(path.join(project, 'test/integration/steps'), { recursive: true });
    fs.writeFileSync(path.join(project, 'src/app.ts'), 'export const port = 8080;\n');
    fs.writeFileSync(path.join(project, 'test/integration/steps/a.steps.ts'), '// a step\n');
    git('init', '-q');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '.');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'init');
  });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  const tests = () => [path.join(project, 'test/integration'), path.join(project, 'reports')];

  it('stays the same when only the tests change: they run outside the containers', () => {
    const before = applicationCodeState(project, tests());
    fs.writeFileSync(path.join(project, 'test/integration/steps/a.steps.ts'), '// another step\n');
    fs.mkdirSync(path.join(project, 'reports'));
    fs.writeFileSync(path.join(project, 'reports/semantic-exec.json'), '{}');
    expect(applicationCodeState(project, tests())).toBe(before);
  });

  it('changes when a file of the application is modified', () => {
    const before = applicationCodeState(project, tests());
    fs.writeFileSync(path.join(project, 'src/app.ts'), 'export const port = 9090;\n');
    expect(applicationCodeState(project, tests())).not.toBe(before);
  });

  it('changes when a file of the application is added', () => {
    const before = applicationCodeState(project, tests());
    fs.writeFileSync(path.join(project, 'src/new.ts'), 'export {};\n');
    expect(applicationCodeState(project, tests())).not.toBe(before);
  });

  it('changes with a new commit', () => {
    const before = applicationCodeState(project, tests());
    fs.writeFileSync(path.join(project, 'src/app.ts'), 'export const port = 9090;\n');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'port');
    expect(applicationCodeState(project, tests())).not.toBe(before);
  });

  it('is unknown outside git', () => {
    fs.rmSync(path.join(project, '.git'), { recursive: true, force: true });
    expect(applicationCodeState(project, tests())).toBeUndefined();
  });
});

describe('a compose file that names its project itself', () => {
  let project: string;
  beforeEach(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-named-'));
    fs.mkdirSync(path.join(project, 'orders'));
  });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  // Compose puts COMPOSE_PROJECT_NAME before the file's `name:`: set, it would override what the project chose.
  it('is found through the -f of the up command', () => {
    fs.writeFileSync(path.join(project, 'docker-compose.yml'), 'name: demo-shop\nservices: {}\n');
    expect(composeNamesItself(path.join(project, 'orders'), 'docker compose -f ../docker-compose.yml up -d --wait orders')).toBe(true);
  });

  it('is found among the default compose files of the project', () => {
    fs.writeFileSync(path.join(project, 'orders', 'compose.yaml'), 'name: bench\nservices: {}\n');
    expect(composeNamesItself(path.join(project, 'orders'), 'docker compose up -d')).toBe(true);
  });

  it('is not found when no file names it: the library names the project', () => {
    fs.writeFileSync(path.join(project, 'orders', 'docker-compose.yml'), 'services:\n  db:\n    container_name: db\n');
    expect(composeNamesItself(path.join(project, 'orders'), 'docker compose --profile integration-tests up -d app')).toBe(false);
  });
});
