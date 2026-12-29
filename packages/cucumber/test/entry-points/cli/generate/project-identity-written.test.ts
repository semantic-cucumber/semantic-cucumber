import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { drawnId } from '../../../../src/workspace/registry/identity/project-id';
import { runInit } from '../../../../src/entry-points/cli/generate/start';
import { BACK_ANSWERS, FRONT_ANSWERS, projectWith, scriptedPrompter } from './fixtures';

const translate = createTranslator(CATALOGS.en, 'en');
const ID = /^[a-z][a-z0-9]{11}$/;

const SUITE = {
  'package.json': '{ "name": "@shop/orders", "devDependencies": { "@cucumber/cucumber": "^11.0.0" } }\n',
  'features/orders.feature': 'Feature: orders\n  Scenario: s\n    Given a step\n',
  'steps/orders.steps.ts': "import { Given } from '@cucumber/cucumber';\nexport const BASE = process.env.TEST_API_BASE_URL ?? 'http://localhost:8080';\nGiven('a step', () => {});\n",
};

async function init(root: string, argv: readonly string[], more: Partial<Parameters<typeof runInit>[2]> = {}) {
  const printed: string[] = [];
  const console = { out: (line: string) => printed.push(line), err: (line: string) => printed.push(line) };
  return { code: await runInit(argv, console, { translate, cwd: root, ...more }), said: printed.join('\n') };
}

const configurationOf = (root: string) => JSON.parse(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')) as { project?: { id?: string; name?: string } };
const isWritten = (root: string) => fs.existsSync(path.join(root, 'semantic-cucumber.json')) || fs.existsSync(path.join(root, 'semantics')) || fs.existsSync(path.join(root, 'test'));

describe('the identity init gives a project', () => {
  it('asks its name, proposing that of its package without the scope, and writes the answer', async () => {
    const root = projectWith({ 'package.json': '{ "name": "@shop/orders" }' });
    const prompter = scriptedPrompter(BACK_ANSWERS, { projectName: ' Commandes // v2 ' });

    expect((await init(root, [], { prompter: async () => prompter })).code).toBe(0);

    expect(prompter.proposed).toContain('orders');
    expect(configurationOf(root).project).toEqual({ id: expect.stringMatching(ID), name: 'Commandes // v2' });
  });

  it('writes the name proposed when it is accepted, beside the paths of the APIs', async () => {
    const root = projectWith({ 'package.json': '{ "name": "tasks" }' });
    const answers = [...FRONT_ANSWERS.slice(0, -5), 'api/tasks', '', '', '', true];

    await init(root, [], { prompter: async () => scriptedPrompter(answers) });

    expect(configurationOf(root)).toEqual({ project: { id: expect.stringMatching(ID), name: 'tasks' }, mocks: { mountPoints: { 'task-api': { at: '/api/tasks' } } } });
  });

  it('proposes the name of the folder when no package names the project', async () => {
    const root = projectWith({});
    const prompter = scriptedPrompter(BACK_ANSWERS);

    await init(root, [], { prompter: async () => prompter });

    expect(prompter.proposed).toContain(path.basename(root));
  });

  it('asks nothing of the name --name gives, in a terminal too', async () => {
    const root = projectWith({ 'package.json': '{ "name": "@shop/orders" }' });
    const prompter = scriptedPrompter(BACK_ANSWERS);

    await init(root, ['--name', 'Commandes'], { prompter: async () => prompter });

    expect(prompter.proposed).not.toContain('orders');
    expect(configurationOf(root).project?.name).toBe('Commandes');
  });

  it('shows both before it writes, and writes neither when the person declines', async () => {
    const root = projectWith({ 'package.json': '{ "name": "orders" }' });

    const { said } = await init(root, [], { drawId: () => 'k3v9x2mq4tza', prompter: async () => scriptedPrompter([...BACK_ANSWERS.slice(0, -1), false], { projectName: 'Commandes' }) });

    expect(said).toContain('Commandes');
    expect(said).toContain('k3v9x2mq4tza');
    expect(isWritten(root)).toBe(false);
  });

  it('draws another id for each project', async () => {
    const roots = [projectWith(SUITE), projectWith(SUITE)];
    for (const root of roots) await init(root, ['--name', 'Orders']);

    const [first, second] = roots.map((root) => configurationOf(root).project?.id);
    expect(first).not.toBe(second);
  });

  it('draws ids that all start with a letter', () => {
    expect(Array.from({ length: 200 }, drawnId).filter((id) => !ID.test(id))).toEqual([]);
  });

  it('says which id a suite that already runs was given, and that it stays', async () => {
    const { said } = await init(projectWith(SUITE), ['--name', 'Orders'], { drawId: () => 'k3v9x2mq4tza' });

    expect(said).toMatch(/k3v9x2mq4tza.*do not change/i);
  });

  it('keeps the id its name gave a project already played on this machine: its curve goes on', async () => {
    const root = projectWith(SUITE);

    await init(root, ['--name', 'Orders'], { knownBefore: (project) => ({ playedHere: project.path === root && project.name === '@shop/orders', candidates: [] }) });

    expect(configurationOf(root).project).toEqual({ id: 'shop-orders', name: 'Orders' });
  });
});

describe('a project like one this machine knows', () => {
  const candidates = [{ id: 'k3v9x2mq4tza', name: 'Commandes', proven: true }];
  const knownBefore = () => ({ playedHere: false, candidates });

  it('takes its id once a person says it is the same, and proposes its name', async () => {
    const root = projectWith({ 'package.json': '{ "name": "@shop/orders" }' });
    const prompter = scriptedPrompter([BACK_ANSWERS[0]!, 'k3v9x2mq4tza', ...BACK_ANSWERS.slice(1)]);

    await init(root, [], { knownBefore, prompter: async () => prompter });

    expect(prompter.asked[1]).toBe('This project looks like a clone of "Commandes". Is it the same?');
    expect(configurationOf(root).project).toEqual({ id: 'k3v9x2mq4tza', name: 'Commandes' });
  });

  it('gets an id of its own in a script, which says what it is like and how to tie them', async () => {
    const root = projectWith(SUITE);

    const { code, said } = await init(root, ['--name', 'Orders'], { knownBefore });

    expect(code).toBe(0);
    expect(configurationOf(root).project?.id).toMatch(ID);
    expect(said).toContain('Commandes');
    expect(said).toContain('k3v9x2mq4tza');
  });
});

describe('the name of a project in a script', () => {
  it.each([[[]], [['--name', ' ']], [['--dry-run']]])('is asked of whoever runs init %j without it, and nothing is written', async (argv) => {
    const root = projectWith(SUITE);

    const { code, said } = await init(root, argv);

    expect(code).toBe(2);
    expect(said).toContain('--name');
    expect(isWritten(root)).toBe(false);
  });

  it('is written with --name, in a file that keeps what it held', async () => {
    const root = projectWith({ ...SUITE, 'semantic-cucumber.json': '{\n    "reports": "out"\n}\n' });

    expect((await init(root, ['--name', 'Orders'], { drawId: () => 'k3v9x2mq4tza' })).code).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')).toBe('{\n    "reports": "out",\n    "project": { "id": "k3v9x2mq4tza", "name": "Orders" }\n}\n');
  });

  it('is not asked again of a project whose file gives it, which stays as it is', async () => {
    const own = '{ "project": { "id": "orders", "name": "Commandes" } }\n';
    const root = projectWith({ ...SUITE, 'semantic-cucumber.json': own });

    expect((await init(root, [])).code).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')).toBe(own);
  });

  it('is added beside the id a file gives alone', async () => {
    const root = projectWith({ ...SUITE, 'semantic-cucumber.json': '{\n  "project": { "id": "orders" },\n  "reports": "out"\n}\n' });

    await init(root, ['--name', 'Commandes']);

    expect(configurationOf(root)).toEqual({ project: { id: 'orders', name: 'Commandes' }, reports: 'out' });
  });

  it.each([
    ['another name than --name', '{ "project": { "id": "orders", "name": "Orders" } }', 'Orders'],
    ['a name without its id', '{ "project": { "name": "Orders" } }', '"id": "shop-orders"'],
    ['no JSON', '{ "project": ', 'semantic-cucumber.json'],
  ])('is refused beside a file that holds %s, left as it is', async (_case, own, saying) => {
    const root = projectWith({ ...SUITE, 'semantic-cucumber.json': own });

    const { code, said } = await init(root, ['--name', 'Commandes']);

    expect(code).toBe(2);
    expect(said).toContain(saying);
    expect(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')).toBe(own);
    expect(fs.existsSync(path.join(root, 'semantics'))).toBe(false);
  });
});
