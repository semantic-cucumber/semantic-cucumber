import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runGenerate } from '../../../../src/entry-points/cli/generate/command';
import { runInit } from '../../../../src/entry-points/cli/generate/start';
import { BACK_ANSWERS, FRONT_ANSWERS_WITH_REFUSALS, INIT_SOURCE, scriptedPrompter } from './fixtures';
import { INVENTORY_EVENTS } from './use-case/shop';
import { REPOSITORY_ROOT } from '../../../package-paths';

const translate = createTranslator(CATALOGS.en, 'en');
const repository = REPOSITORY_ROOT;
// Inside the repository, so `@cucumber/cucumber` resolves; the library itself from its sources, not a build.
const project = fs.mkdtempSync(path.join(__dirname, '.generated-'));
const fresh = fs.mkdtempSync(path.join(__dirname, '.generated-'));

afterAll(() => {
  fs.rmSync(project, { recursive: true, force: true });
  fs.rmSync(fresh, { recursive: true, force: true });
});

function typeScriptFilesIn(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => path.join(dir, file));
}

function compile(files: readonly string[]): string[] {
  const program = ts.createProgram(files, {
    strict: true,
    noEmit: true,
    noUnusedLocals: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    types: ['node'],
    paths: {
      '@semantic-cucumber/cucumber': [path.join(repository, 'packages/cucumber/src/index.ts')],
      '@semantic-cucumber/cucumber/front': [path.join(repository, 'packages/cucumber/src/entry-points/front.ts')],
      '@semantic-cucumber/system': [path.join(repository, 'packages/system/src/index.ts')],
      '@semantic-cucumber/sequence-format': [path.join(repository, 'packages/sequence-format/src/index.ts')],
      '@semantic-cucumber/playwright': [path.join(repository, 'packages/playwright/src/index.ts')],
    },
  });
  return ts
    .getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.file === undefined || !diagnostic.file.fileName.startsWith(repository) || /\.generated-/.test(diagnostic.file.fileName))
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
}

describe('every generated file compiles against the library', () => {
  it('in a project started from a bare init.ts', async () => {
    fs.mkdirSync(path.join(project, 'semantics'), { recursive: true });
    fs.writeFileSync(path.join(project, 'semantics/init.ts'), INIT_SOURCE);
    const quiet = { out: () => {}, err: (line: string) => { throw new Error(line); } };
    const generate = (...argv: string[]) => runGenerate(argv, quiet, { translate, cwd: project });

    fs.mkdirSync(path.join(project, 'semantics/messages'), { recursive: true });
    fs.writeFileSync(path.join(project, 'semantics/messages/inventory.ts'), INVENTORY_EVENTS);
    for (const kind of ['Human', 'Anonymous', 'Service', 'Consumer', 'Cron', 'Webhook', 'System']) {
      await generate('actor', `a ${kind}`, '--kind', kind);
      await generate('use-case', '--description', `Act as a ${kind}`, '--route', `POST /acts/${kind}/:id`, '--access', 'public');
    }
    await generate('use-case', '--description', 'Reorder the missing stock', '--message', 'stockShortage');
    await generate('system', 'addresses');
    await generate('system', 'customers', '--with-behaviour', '--domain', 'ordering');
    await generate('system', 'outbox', '--family', 'Mailbox');
    await generate('table', 'orders', '--db', 'orders', '--domain', 'ordering');
    await generate('table', 'audit.order_events', '--db', 'orders');
    await generate('page', 'task detail', '--route', '/tasks/:id', '--scope', 'main', '--access', 'authenticated');
    await generate('page', 'unauthorized', '--route', '/unauthorized', '--whole-screen', '--role', 'unauthenticated');

    const files = typeScriptFilesIn(project);
    expect(files).toHaveLength(16);
    expect(compile(files)).toEqual([]);
  });

  it('in a project started from nothing, back and front', async () => {
    const quiet = { out: () => {}, err: (line: string) => { throw new Error(line); } };
    const back = path.join(fresh, 'back');
    const front = path.join(fresh, 'front');
    fs.mkdirSync(back, { recursive: true });
    fs.mkdirSync(front, { recursive: true });

    await runGenerate(['actor', 'customer', '--kind', 'Human', '--infra', 'back'], quiet, { translate, cwd: back });
    await runGenerate(['use-case', '--description', 'Place an order', '--route', 'POST /orders', '--access', 'authenticated'], quiet, { translate, cwd: back });
    await runGenerate(['page', 'tasks', '--route', '/tasks', '--scope', 'main', '--access', 'public', '--infra', 'front'], quiet, { translate, cwd: front });
    await runGenerate(['page', 'task detail', '--route', '/tasks/:id', '--scope', 'main', '--access', 'authenticated'], quiet, { translate, cwd: front });
    await runGenerate(['actor', 'member', '--kind', 'Human'], quiet, { translate, cwd: front });
    await runGenerate(['use-case', '--description', 'Close a task', '--page', 'TaskDetailPage', '--access', 'authenticated'], quiet, { translate, cwd: front });

    const files = [...typeScriptFilesIn(back), ...typeScriptFilesIn(front)];
    expect(files).toHaveLength(10);
    expect(compile(files)).toEqual([]);
  });

  it('in a suite started by init, back and front', async () => {
    const quiet = { out: () => {}, err: (line: string) => { throw new Error(line); } };
    const back = path.join(fresh, 'init-back');
    const front = path.join(fresh, 'init-front');
    fs.mkdirSync(back, { recursive: true });
    fs.mkdirSync(front, { recursive: true });

    await runInit([], quiet, { translate, cwd: back, prompter: async () => scriptedPrompter(BACK_ANSWERS) });
    await runInit([], quiet, { translate, cwd: front, prompter: async () => scriptedPrompter(FRONT_ANSWERS_WITH_REFUSALS) });

    expect(compile([...typeScriptFilesIn(back), ...typeScriptFilesIn(front)])).toEqual([]);
  });
});
