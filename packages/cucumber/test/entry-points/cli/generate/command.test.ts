import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describeError, runGenerate } from '../../../../src/entry-points/cli/generate/command';
import { MenusUnavailableError, PageRouteError, PageScopeError } from '../../../../src/entry-points/cli/generate/questions';
import { INIT_SOURCE, projectWith, scriptedPrompter } from './fixtures';

const translate = createTranslator(CATALOGS.en, 'en');

const PLACE_ORDER = ['use-case', '--description', 'Place an order', '--route', 'POST /orders', '--access', 'authenticated'];

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { console: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
}

describe('semantic-cucumber generate', () => {
  it('writes a use case, and says what is left to write', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(PLACE_ORDER, console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/use-cases.ts'), 'utf8')).toContain('export const placeOrder = UseCases.create({');
    const printed = out.join('\n');
    expect(printed).toContain('➜ Next step: play this use case in a scenario, with When.ActorPerforms');
    expect(printed).toContain('performs(placeOrder)');
    expect(printed).not.toContain('@use-case:');
  });

  it('writes an actor of several words under the key the sentences name it by', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['actor', 'catalog', 'merchandiser', '--kind', 'human'], console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/actors/catalog-merchandiser.actor.ts'), 'utf8')).toContain(
      'export class CatalogMerchandiser extends Actors.Human {}',
    );
    const init = fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8');
    expect(init).toContain("actors: { 'catalog merchandiser': CatalogMerchandiser },");
    expect(init).toContain("import { CatalogMerchandiser } from './actors/catalog-merchandiser.actor';");
    expect(out.join('\n')).toContain('created  semantics/actors/catalog-merchandiser.actor.ts');
  });

  it('says that an actor written without credentials nor sign-in presents nothing, and how to give it some', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    await runGenerate(['actor', 'auditor', '--kind', 'Human'], console, { translate, cwd: root });

    expect(out.join('\n')).toContain(
      '➜ Next step: if this actor must be signed in, write its credentials() or its authenticate(), as protected, in semantics/actors/auditor.actor.ts.',
    );
  });

  it('says nothing of credentials for an anonymous actor, which presents none on purpose', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    await runGenerate(['actor', 'visitor', '--kind', 'Anonymous'], console, { translate, cwd: root });

    expect(out.join('\n')).not.toContain('credentials()');
  });

  // A dry run announced « would update init.ts » without what, and kept the generated types quiet.
  it('shows, without writing, what a dry run would add to init.ts, and the generated types it would write', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['actor', 'auditor', '--kind', 'Human', '--dry-run'], console, { translate, cwd: root })).toBe(0);

    const printed = out.join('\n');
    expect(printed).toContain('would create  semantics/actors/auditor.actor.ts\n    import');
    expect(printed).toContain("would update  semantics/init.ts\n  + import { Auditor } from './actors/auditor.actor';");
    expect(printed).toContain('would create  semantics/semantic-types.generated.ts');
    expect(fs.existsSync(path.join(root, 'semantics/actors/auditor.actor.ts'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'semantics/semantic-types.generated.ts'))).toBe(false);
  });

  it('asks in a terminal what the command line left out', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const prompter = scriptedPrompter(['tasks', '/tasks', 'element', 'main', 'authenticated']);

    await runGenerate(['page'], capture().console, { translate, cwd: root, prompter: async () => prompter });

    expect(fs.existsSync(path.join(root, 'semantics/pages/tasks.page.ts'))).toBe(true);
  });

  it('refuses a missing value outside a terminal, naming the argument', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, err } = capture();

    expect(await runGenerate(['page', 'tasks'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('Missing --route');
  });

  it('writes nothing on a dry run, and shows what it would write', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    await runGenerate(['page', 'tasks', '--route', '/tasks', '--scope', 'main', '--access', 'public', '--dry-run'], console, { translate, cwd: root });

    expect(fs.existsSync(path.join(root, 'semantics/pages'))).toBe(false);
    expect(fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8')).toBe(INIT_SOURCE);
    expect(out.join('\n')).toContain("export const TasksPage = UI.page({");
    expect(out.join('\n')).toContain("scope: UI.by.css('main'),");
  });

  it('declares a page shown on the whole screen', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['page', 'sign in', '--route', '/sign-in', '--whole-screen', '--access', 'public', '--dry-run'], console, { translate, cwd: root })).toBe(0);
    expect(out.join('\n')).toContain('scope: UI.wholeScreen,');
  });

  it('refuses a page whose scope is missing outside a terminal, naming both ways to give it', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, err } = capture();

    expect(await runGenerate(['page', 'tasks', '--route', '/tasks', '--access', 'public'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('Give --scope or --whole-screen.');
  });

  // The usage alone left the reader looking for what was wrong.
  it('names a kind it does not know, and the kinds it does', async () => {
    const { console, err } = capture();

    expect(await runGenerate(['widget'], console, { translate, cwd: projectWith({}) })).toBe(2);
    expect(err.join('\n')).toBe('✖ Unknown kind "widget": use-case, actor, system, table, page.');
  });

  it('prints the usage when asked with no kind, and succeeds', async () => {
    const { console, out, err } = capture();

    expect(await runGenerate([], console, { translate, cwd: projectWith({}) })).toBe(0);
    expect(out.join('\n')).toContain('Usage: semantic-cucumber generate');
    expect(err).toEqual([]);
  });

  it('never overwrites an existing file', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE, 'semantics/systems/customers.ts': '// mine\n' });
    const { console, err } = capture();

    expect(await runGenerate(['system', 'customers'], console, { translate, cwd: root })).toBe(2);
    expect(fs.readFileSync(path.join(root, 'semantics/systems/customers.ts'), 'utf8')).toBe('// mine\n');
    expect(err.join('\n')).toContain('already exists');
  });

  // A view registers itself when its module loads, so init.ts lists nothing.
  it('writes a system of operations and leaves init.ts as it was', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });

    expect(await runGenerate(['system', 'payment-api'], capture().console, { translate, cwd: root })).toBe(0);

    expect(fs.existsSync(path.join(root, 'semantics/systems/payment-api.ts'))).toBe(true);
    expect(fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8')).toBe(INIT_SOURCE);
  });

  it('creates a database view in its domain, then adds the next table to it, init.ts left as it was', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const quiet = capture().console;

    await runGenerate(['table', 'orders', '--db', 'orders', '--domain', 'ordering'], quiet, { translate, cwd: root });
    await runGenerate(['table', 'order_lines', '--db', 'orders'], quiet, { translate, cwd: root });

    const view = fs.readFileSync(path.join(root, 'semantics/domains/ordering/views/orders.db.ts'), 'utf8');
    expect(view).toContain("orders: table<OrdersRow>('orders'),");
    expect(view).toContain("orderLines: table<OrderLinesRow>('order_lines'),");
    expect(fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8')).toBe(INIT_SOURCE);
  });

  it('starts init.ts in a project that has none, the declaration already listed', async () => {
    const root = projectWith({ 'package.json': '{}' });

    await runGenerate(['actor', 'customer', '--kind', 'Human', '--infra', 'back'], capture().console, { translate, cwd: root });

    const init = fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8');
    expect(init).toContain("import { back } from '@semantic-cucumber/system';");
    expect(init).toContain("const infra = back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000' });");
    expect(init).toContain('actors: { customer: Customer }');
    expect(init).toContain("import { Customer } from './actors/customer.actor';");
  });

  it('asks in a terminal what the missing init.ts needs', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const prompter = scriptedPrompter(['front', 'http://localhost:4300']);

    await runGenerate(['page', 'tasks', '--route', '/tasks', '--scope', 'main', '--access', 'public'], capture().console, { translate, cwd: root, prompter: async () => prompter });

    const init = fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8');
    expect(init).toContain("import { front } from '@semantic-cucumber/system';");
    expect(init).toContain("'http://localhost:4300'");
    expect(init).toContain('pages: [TasksPage]');
  });

  it('refuses to start init.ts outside a terminal without knowing what the suite tests', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, err } = capture();

    expect(await runGenerate(['system', 'customers'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('Missing --infra');
    expect(fs.existsSync(path.join(root, 'semantics'))).toBe(false);
  });

  it('stops quietly when the person interrupts a menu', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const interrupted = Object.assign(new Error('User force closed the prompt with SIGINT'), { name: 'ExitPromptError' });
    const prompter = { ...scriptedPrompter([]), input: async () => { throw interrupted; } };
    const { console, err } = capture();

    expect(await runGenerate(['page'], console, { translate, cwd: root, prompter: async () => prompter })).toBe(130);
    expect(err).toEqual(['Interrupted: nothing more is written; what was written above stays.']);
  });
});

describe('the menus that cannot open', () => {
  it('tells a project that does not declare the library to install it, naming nothing of what the library depends on', () => {
    const root = projectWith({ 'package.json': JSON.stringify({ name: 'shop', devDependencies: { '@cucumber/cucumber': '^11.0.0' } }) });

    const message = describeError(new MenusUnavailableError(), translate, root) ?? '';

    expect(message.startsWith('✖')).toBe(true);
    expect(message).toContain('@semantic-cucumber/cucumber is not installed in this project');
    expect(message).toContain('npm install --save-dev @semantic-cucumber/cucumber');
    expect(message).not.toContain('@inquirer');
  });

  it('tells a project that declares the library that its installation is incomplete, naming nothing of what it depends on', () => {
    const root = projectWith({ 'package.json': JSON.stringify({ name: 'shop', devDependencies: { '@semantic-cucumber/cucumber': '^0.1.0' } }) });

    const message = describeError(new MenusUnavailableError(), translate, root) ?? '';

    expect(message.startsWith('✖')).toBe(true);
    expect(message).toContain('The installation of @semantic-cucumber/cucumber is incomplete');
    expect(message).toContain('run npm install');
    expect(message).not.toContain('@inquirer');
  });
});

describe('a scope of a page that is no CSS', () => {
  it('says which syntax the browser does not understand', () => {
    expect(describeError(new PageScopeError('main >> .cart', '>>'), translate)).toBe('✖ --scope "main >> .cart" uses >>, which the browser does not understand. Write a CSS selector.');
  });
});

describe('a route of a page not written from its first /', () => {
  it('says why it is refused, with the route to write when there is one', () => {
    expect(describeError(new PageRouteError('orders/:orderId', '/orders/:orderId'), translate)).toBe('✖ --route "orders/:orderId" is not written from its first /. Write /orders/:orderId.');
    expect(describeError(new PageRouteError('http://localhost/orders', undefined), translate)).toBe(
      '✖ --route "http://localhost/orders" is not written from its first /. Write the path that follows the address of the application.',
    );
  });
});

