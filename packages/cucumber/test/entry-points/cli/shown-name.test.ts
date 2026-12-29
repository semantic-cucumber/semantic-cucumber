import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../../src/entry-points/cli/main';
import { renderRunPage } from '../../../src/entry-points/formatters/run-page';
import { check } from '../../../src/model/check';
import { readReportModelFile } from '../../../src/model/facts/run/frozen-model';
import { endRun } from '../../../src/report/generation/run-end';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';
import { gitWithoutPrompt } from '../../../src/workspace/sharing/git-runner';
import { publishToHub } from '../../../src/workspace/sharing/publication/hub-publication';
import { bareRepository, cloned } from '../../workspace/sharing/hub-fixtures';

let home: string;
let project: string;
const browser = { open: () => undefined, serve: () => undefined };

const configure = (configuration: Readonly<Record<string, unknown>>) => fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify(configuration));
const modelOf = (page: string) => /"project":"([^"]*)"/.exec(page)?.[1];

async function played(...argv: string[]): Promise<{ readonly code: number; readonly said: string }> {
  const lines: string[] = [];
  const say = (line: string): void => void lines.push(line);
  const code = await main(argv, { out: say, err: say }, browser, { file: path.join(home, 'state', 'projects.json'), env: {} });
  return { code, said: lines.join('\n') };
}

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'shown-name-')));
  project = path.join(home, 'orders');
  fs.mkdirSync(path.join(project, 'features'), { recursive: true });
  fs.mkdirSync(path.join(project, 'reports'));
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: '@shop/orders' }));
  fs.writeFileSync(path.join(project, 'features/a.feature'), 'Feature: a\n\n  Scenario: s\n    Given a step\n');
  vi.spyOn(process, 'cwd').mockReturnValue(project);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(home, { recursive: true, force: true });
});

describe('a project that chose its name', () => {
  beforeEach(() => configure({ project: { id: 'k3v9x2mq4tza', name: 'Commandes' } }));

  it('bears it in a written report', async () => {
    expect((await played('report', '--out', 'page.html')).code).toBe(0);

    expect(modelOf(fs.readFileSync(path.join(project, 'page.html'), 'utf8'))).toBe('Commandes');
  });

  it('bears it in the page of a run', () => {
    const page = renderRunPage({ cwd: project, root: project, analysis: check({ root: project }), routes: undefined, runs: [], replayAssets: undefined, runFile: path.join(home, 'run.json'), settingsFile: path.join(home, 'settings.json'), port: 4242 });

    expect(modelOf(page)).toBe('Commandes');
  });

  it('bears it in the model a run freezes, in a file its package still names', () => {
    const { model, modelFile } = endRun({ cwd: project, root: project, project: '@shop/orders', runFile: path.join(project, 'reports/run.json'), analysis: check({ root: project }), runs: [], provenance: {}, history: { kind: 'decided', stack: undefined } });

    expect(model.project).toBe('Commandes');
    expect(path.basename(modelFile ?? '')).toBe('shop-orders.model.json');
    expect(readReportModelFile(modelFile ?? '').project).toBe('Commandes');
  });

  it('bears it in the model written by the command, beside the name of its package', async () => {
    await played('model', '--out', 'model.json');

    expect(JSON.parse(fs.readFileSync(path.join(project, 'model.json'), 'utf8'))).toMatchObject({ project: '@shop/orders', projectName: 'Commandes' });
  });

  it('bears it in the repository of results, known there by its id', async () => {
    const repository = bareRepository(home, 'results.git');
    configure({ hub: repository, project: { id: 'k3v9x2mq4tza', name: 'Commandes' } });

    const { said } = await played('history', 'publish', '--no-pages');

    expect(said).toContain(`Publishing Commandes to ${repository}`);
    expect(JSON.parse(fs.readFileSync(path.join(cloned(repository, home), 'hub.json'), 'utf8'))).toMatchObject({ kind: 'project', name: 'Commandes', id: 'k3v9x2mq4tza' });
  });

  it('is told by it that it declares no repository to publish to', async () => {
    expect((await played('history', 'publish')).said).toContain('Commandes');
  });

  it('is told nothing of its identity by check', async () => {
    const { code, said } = await played('check', '--strict');

    expect(said).not.toContain('"project"');
    expect(code).toBe(0);
  });
});

describe('check in a project that declares no identity', () => {
  it('gives the line that keeps the id its package gives it, and never fails on it', async () => {
    fs.writeFileSync(path.join(project, 'features/a.feature'), 'Feature: a\n\n  Scenario: s\n    When a step\n');
    fs.writeFileSync(path.join(project, 'steps.ts'), "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('a step', (actor) => actor.performs(order));\n");

    const { code, said } = await played('check', '--strict');

    expect(said).toContain('"project": { "id": "shop-orders" }');
    expect(code).toBe(0);
  });
});

describe('check in a project whose id is that of a project of another repository', () => {
  it('names that project and its address, and never fails on it', async () => {
    fs.writeFileSync(path.join(project, 'steps.ts'), "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('a step', (actor) => actor.performs(order));\n");
    fs.writeFileSync(path.join(project, 'features/a.feature'), 'Feature: a\n\n  Scenario: s\n    When a step\n');
    const git = (...args: string[]) => execFileSync('git', ['-C', project, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
    git('init', '--quiet');
    git('remote', 'add', 'origin', 'git@example.com:shop/billing.git');
    git('commit', '--quiet', '--allow-empty', '-m', 'first');
    new ProjectStore(path.join(home, 'state', 'store')).describe({ id: 'k3v9x2mq4tza', name: 'Commandes', roots: ['r1'], repository: 'git@example.com:shop/orders.git' });
    configure({ project: { id: 'k3v9x2mq4tza', name: 'Billing' } });

    const { code, said } = await played('check', '--strict');

    expect(said).toMatch(/"Commandes".*git@example\.com:shop\/orders\.git/);
    expect(code).toBe(0);

    fs.writeFileSync(path.join(project, 'steps.ts'), "import { When } from '@cucumber/cucumber';\nWhen('a step', () => {});\n");
    expect((await played('check')).said).toContain('"Commandes"');
  });
});

describe('history publish in a project whose id is that of a project of another repository', () => {
  it('sends nothing, and names that project', async () => {
    const results = bareRepository(home, 'results.git');
    const git = (...args: string[]) => execFileSync('git', ['-C', project, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
    git('init', '--quiet');
    git('remote', 'add', 'origin', 'git@example.com:shop/billing.git');
    git('commit', '--quiet', '--allow-empty', '-m', 'first');
    new ProjectStore(path.join(home, 'state', 'store')).describe({ id: 'k3v9x2mq4tza', name: 'Commandes', roots: ['r1'], repository: 'git@example.com:shop/orders.git' });
    configure({ project: { id: 'k3v9x2mq4tza', name: 'Billing' }, hub: results });

    const { code, said } = await played('history', 'publish');

    expect(code).toBe(2);
    expect(said).toContain('Commandes (git@example.com:shop/orders.git)');
    expect(execFileSync('git', ['-C', results, 'branch', '--list'], { encoding: 'utf8' })).toBe('');
  });
});

describe('history publish of a project whose repository moved, from a machine that knows the new address alone', () => {
  it.each(['the new address', 'the former one'])('is refused, then accepted with --same-project and %s, and by the shared repository from then on', async (given) => {
    const [NEW, OLD] = ['git@example.com:moved/orders.git', 'git@example.com:shop/orders.git'];
    const results = bareRepository(home, 'results.git');
    const former = new ProjectStore(path.join(home, 'former'));
    former.describe({ id: 'k3v9x2mq4tza', name: 'Orders', repository: OLD });
    publishToHub({ url: results, descriptor: { kind: 'project', name: 'Orders', id: 'k3v9x2mq4tza' }, projects: ['k3v9x2mq4tza'], store: former }, gitWithoutPrompt);
    execFileSync('git', ['-C', project, 'init', '--quiet']);
    execFileSync('git', ['-C', project, 'remote', 'add', 'origin', NEW]);
    new ProjectStore(path.join(home, 'state', 'store')).describe({ id: 'k3v9x2mq4tza', name: 'Orders', repository: given === 'the new address' ? NEW : OLD });
    configure({ project: { id: 'k3v9x2mq4tza', name: 'Orders' }, hub: results });

    expect((await played('history', 'publish')).code).toBe(2);
    expect((await played('history', 'publish', '--same-project', given === 'the new address' ? NEW : OLD)).code).toBe(0);

    const { repository, formerAddresses } = new ProjectStore(cloned(results, home)).described('k3v9x2mq4tza')!;
    expect([repository, ...(formerAddresses ?? [])].sort()).toEqual([NEW, OLD]);
  });
});

describe('check in a project the history does not know yet', () => {
  it('writes nothing in the history', async () => {
    new ProjectRegistry(path.join(home, 'state', 'projects.json')).record({ path: project, name: '@shop/orders', at: new Date(0) });

    await played('check');

    expect(fs.existsSync(path.join(home, 'state', 'store'))).toBe(false);
  });
});

describe('a suite of another project, reached by --root', () => {
  const suite = () => path.join(home, 'loans', 'test', 'integration');

  beforeEach(() => {
    configure({ project: { id: 'k3v9x2mq4tza', name: 'Commandes' } });
    fs.mkdirSync(path.join(suite(), 'features'), { recursive: true });
    fs.writeFileSync(path.join(home, 'loans', 'package.json'), JSON.stringify({ name: 'loans' }));
    fs.writeFileSync(path.join(suite(), 'features/a.feature'), 'Feature: a\n\n  Scenario: s\n    Given a step\n');
    fs.writeFileSync(path.join(suite(), 'steps.ts'), "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('a step', (actor) => actor.performs(lend));\n");
  });

  it('bears its own name in its report, never that of the project the command runs in', async () => {
    await played('report', '--root', suite(), '--out', 'page.html');
    expect(modelOf(fs.readFileSync(path.join(project, 'page.html'), 'utf8'))).toBe('loans');

    fs.writeFileSync(path.join(home, 'loans', 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'm4c8w1zr6ybd', name: 'Prêts' } }));
    await played('report', '--root', suite(), '--out', 'page.html');
    expect(modelOf(fs.readFileSync(path.join(project, 'page.html'), 'utf8'))).toBe('Prêts');
  });

  it('gives check no id to write in the file of the project the command runs in', async () => {
    configure({});

    expect((await played('check', '--root', suite())).said).not.toContain('"project"');
  });
});

describe('a project whose file gives no id that can be read', () => {
  it('publishes nothing, for the repository not to be taken under a guessed id', async () => {
    const repository = bareRepository(home, 'results.git');
    configure({ hub: repository, project: { id: 'pay 1' } });

    const { code, said } = await played('history', 'publish', '--no-pages');

    expect(code).toBe(2);
    expect(said).toContain(project);
    expect(fs.readdirSync(cloned(repository, home))).toEqual(['.git']);
  });

  it('rebuilds no past under a guessed id', async () => {
    configure({ project: { name: 'Orders' } });

    const { code, said } = await played('history', 'backfill');

    expect(code).toBe(2);
    expect(said).toContain('project.id cannot be read');
  });
});
