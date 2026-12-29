import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runInit } from '../../../../src/entry-points/cli/generate/start';
import { kebabCase } from '../../../../src/authoring/planning/naming';
import { BACK_ANSWERS, FRONT_ANSWERS, FRONT_ANSWERS_WITH_REFUSALS, INIT_SOURCE, projectWith, scriptedPrompter } from './fixtures';

const translate = createTranslator(CATALOGS.en, 'en');

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { console: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
}

const configurationIn = (root: string) => JSON.parse(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')) as { mocks?: { mountPoints: Record<string, unknown> } };

describe('semantic-cucumber init', () => {
  it('lays a back suite out from its map and its grid, its actors listed in init.ts and its views registering themselves', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(BACK_ANSWERS) })).toBe(0);

    const semantics = path.join(root, 'test/integration/semantics');
    const init = fs.readFileSync(path.join(semantics, 'init.ts'), 'utf8');
    expect(init).toContain(`.withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root@localhost:3306/${kebabCase(path.basename(root))}' })`);
    expect(init).toContain(".withBus({ url: process.env['BROKER_URL'] ?? 'kafka://localhost:9092' })");
    expect(init).toContain(".withExternalApis({ mockUrl: process.env['MOCK_BASE_URL'] ?? 'http://localhost:8080' })");
    expect(init).toContain('actors: { customer: Customer, merchandiser: Merchandiser }');
    expect(init).not.toContain('systems');
    expect(fs.readFileSync(path.join(semantics, 'domains/shipping/views/shipments.db.ts'), 'utf8')).toContain(
      "  tables: {},\n}) {}",
    );
    expect(fs.existsSync(path.join(semantics, 'domains/shipping/views/audit.db.ts'))).toBe(true);
    expect(fs.existsSync(path.join(semantics, 'domains/shipping/views/customers.ts'))).toBe(true);
    expect(fs.existsSync(path.join(semantics, 'domains/order/views/carrier.ts'))).toBe(true);
    expect(out.join('\n').match(/created +semantics\/init\.ts/g)).toHaveLength(1);
  });

  // Every scenario reaches the service at this address; a default of the wrong port failed them all.
  it('asks where the service answers, and writes it as the default of APP_BASE_URL', async () => {
    const root = projectWith({ 'package.json': '{}' });
    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(BACK_ANSWERS) });

    expect(fs.readFileSync(path.join(root, 'test/integration/semantics/init.ts'), 'utf8')).toContain(
      "back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:8081' })",
    );
  });

  // The end of init named a DB_HOST that init.ts never read.
  it('ends on the very connections init.ts reads, with their defaults, then the next steps numbered', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(BACK_ANSWERS) });

    const end = out.join('\n').slice(out.join('\n').indexOf('Connections'));
    const project = kebabCase(path.basename(root));
    expect(end).toBe(
      [
        'Connections, read from the environment first; their defaults are in test/integration/semantics/init.ts:',
        '  APP_BASE_URL   http://localhost:8081',
        `  DATABASE_URL   mysql://root@localhost:3306/${project}`,
        '  BROKER_URL     kafka://localhost:9092',
        '  MOCK_BASE_URL  http://localhost:8080',
        '➜ What next?',
        '  1. declare the tables: semantic-cucumber generate table',
        "  2. write each domain's scenarios in its folder: features/shipping/, features/order/",
        '  3. declare the use cases: semantic-cucumber generate use-case',
        "  4. write the scenarios' sentences in steps/",
        '  5. run them: semantic-cucumber run',
      ].join('\n'),
    );
  });

  // 116: a domain is a folder of features/ — named but not created, the first scenario had nowhere to go.
  it('creates the folder of each domain under features/, shown before it is written', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(BACK_ANSWERS) });

    expect(out.join('\n')).toMatch(/domain shipping: the folder of its scenarios +\(features\/shipping\/\)/);
    expect(['shipping', 'order'].map((domain) => fs.statSync(path.join(root, 'test/integration/features', domain)).isDirectory())).toEqual([true, true]);
  });

  it('names a domain typed in several words once, the same folder under features/ and under semantics/', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const answers = BACK_ANSWERS.map((answer) => (answer === 'shipping, order' ? 'Gift cards, order' : answer));
    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) });

    expect(fs.statSync(path.join(root, 'test/integration/features/gift-cards')).isDirectory()).toBe(true);
    expect(fs.existsSync(path.join(root, 'test/integration/semantics/domains/gift-cards/views/shipments.db.ts'))).toBe(true);
  });

  it('creates no domain folder when the person declines', async () => {
    const root = projectWith({ 'package.json': '{}' });
    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter([...BACK_ANSWERS.slice(0, -1), false]) });

    expect(fs.existsSync(path.join(root, 'test/integration/features'))).toBe(false);
  });

  // 116: a domain of semantics/ without its folder under features/ is refused by check.
  it('names no feature folder when the suite has no domain', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(FRONT_ANSWERS) });

    expect(out.join('\n')).not.toContain('features/');
  });

  // Tutorial trial of 26/10: « for each domain » right after answering there is none.
  it('speaks of no domain in the grid of a suite without one', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(FRONT_ANSWERS) });

    expect(out.join('\n')).toContain('Name what the suite holds');
    expect(out.join('\n')).not.toContain('For each domain');
  });

  it('shows what it will write, and writes nothing if the person declines', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    const declined = [...BACK_ANSWERS.slice(0, -1), false];

    await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(declined) });

    const recap = out.join('\n');
    expect(recap).toContain('actor customer (Human)');
    expect(recap).toMatch(/MySQL view audit · shipping +\(semantics\/domains\/shipping\/views\/audit\.db\.ts\)/);
    expect(recap).toContain('external HTTP API carrier · order');
    expect(recap).toContain('Nothing was written.');
    expect(fs.existsSync(path.join(root, 'test/integration/semantics'))).toBe(false);
  });

  it('lays a front suite out: the browser answers the API, the pages listed', async () => {
    const root = projectWith({ 'package.json': '{}' });
    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(FRONT_ANSWERS) });

    const semantics = path.join(root, 'test/integration/semantics');
    const init = fs.readFileSync(path.join(semantics, 'init.ts'), 'utf8');
    expect(init).toContain("import { front } from '@semantic-cucumber/system';");
    expect(init).toContain(".withExternalApis('interception')");
    expect(init).toContain('pages: [TasksPage, TaskDetailPage]');
    expect(fs.readFileSync(path.join(semantics, 'pages/task-detail.page.ts'), 'utf8')).toContain("route: '/task-detail',\n  scope: UI.by.css('main'),\n  access: 'public',");
    expect(fs.readFileSync(path.join(semantics, 'pages/tasks.page.ts'), 'utf8')).toContain("access: 'authenticated',");
    expect(fs.existsSync(path.join(semantics, 'systems/task-api.ts'))).toBe(true);
  });

  it('offers a front the natures of a person only, and writes its actors from the entry of the front', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const offered = new Map<string, string[]>();
    const prompter = scriptedPrompter(FRONT_ANSWERS);
    const select: typeof prompter.select = async (message, choices, ...rest) => {
      offered.set(message, choices.map((choice) => choice.name));
      return prompter.select(message, choices, ...rest);
    };

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => ({ ...prompter, select }) });

    expect(offered.get(translate('generate.ask.actorKind'))).toEqual(['Human', 'Anonymous']);
    expect(fs.readFileSync(path.join(root, 'test/integration/semantics/actors/member.actor.ts'), 'utf8')).toContain("from '@semantic-cucumber/cucumber/front';");
  });

  it('writes no connection in clear: each is read from the environment first', async () => {
    const root = projectWith({ 'package.json': '{}' });
    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(BACK_ANSWERS) });

    const init = fs.readFileSync(path.join(root, 'test/integration/semantics/init.ts'), 'utf8');
    const literals = [...init.matchAll(/(host|port|database|user|password|brokers|baseUrl|url): (.+)/g)].map((match) => match[2] ?? '');
    expect(literals.length).toBeGreaterThan(0);
    for (const value of literals) expect(value).toMatch(/process\.env\[/);
  });

  it('asks to confirm the suite its .feature files show, rather than where it lives', async () => {
    const root = projectWith({ 'e2e/features/orders.feature': '' });
    const prompter = scriptedPrompter([true, 'back', '', '', [], '', true]);

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter });

    expect(prompter.asked[0]).toBe('Integration tests found in e2e (1 .feature file). Is this the suite?');
    expect(fs.existsSync(path.join(root, 'e2e/semantics/init.ts'))).toBe(true);
  });

  it('proposes the project root for a suite with no .feature yet when the root already holds semantics/', async () => {
    const root = projectWith({ 'package.json': '{}', 'semantics/tokens.ts': '', 'test/.gitkeep': '' });
    const prompter = scriptedPrompter(BACK_ANSWERS);

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter });

    expect(prompter.proposed[0]).toBe('.');
  });

  it('proposes the usual test folder otherwise', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const prompter = scriptedPrompter(BACK_ANSWERS);

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter });

    expect(prompter.proposed[0]).toBe('test/integration');
  });

  it('lets the person choose among several suites', async () => {
    const root = projectWith({ 'api/features/a.feature': '', 'web/features/b.feature': '', 'web/features/c.feature': '' });
    const prompter = scriptedPrompter(['api', 'back', '', '', [], '', true]);

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter });

    expect(prompter.asked[0]).toBe('Several folders hold .feature files. Which one is the suite?');
    expect(fs.existsSync(path.join(root, 'api/semantics/init.ts'))).toBe(true);
  });

  it('refuses a suite already started, pointing to generate', async () => {
    const root = projectWith({ 'test/integration/semantics/init.ts': INIT_SOURCE });
    const { console, err } = capture();

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(['test/integration']) })).toBe(2);
    expect(err.join('\n')).toContain('semantic-cucumber generate');
  });

  it('refuses to run outside a terminal, pointing to generate', async () => {
    const { console, err } = capture();
    expect(await runInit([], console, { translate, cwd: projectWith({}) })).toBe(2);
    expect(err.join('\n')).toContain('generate');
  });

  it('lists an anonymous visitor in init.ts as the library declares it, with no file of its own', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    const answers = [...FRONT_ANSWERS.slice(0, 3), 'visitor', 'Anonymous', '', ...FRONT_ANSWERS.slice(6)];

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    const semantics = path.join(root, 'test/integration/semantics');
    const init = fs.readFileSync(path.join(semantics, 'init.ts'), 'utf8');
    expect(init).toContain('actors: { visitor: Actors.Anonymous }');
    expect(init).toContain("import { Actors } from '@semantic-cucumber/cucumber/front';");
    expect(fs.existsSync(path.join(semantics, 'actors'))).toBe(false);
    expect(out.join('\n')).not.toContain('visitor.actor.ts');
  });

  it('asks again for an actor named twice, the first one kept', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, err } = capture();
    const answers = [...BACK_ANSWERS.slice(0, 5), 'customer', 'merchandiser', 'Human', '', ...BACK_ANSWERS.slice(8)];

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(err.join('\n')).toContain('customer is already declared');
    expect(fs.readFileSync(path.join(root, 'test/integration/semantics/init.ts'), 'utf8')).toContain('actors: { customer: Customer, merchandiser: Merchandiser }');
  });

  // Every page of a front is most often shown in the same element: asked once, it is written in each page created.
  it('asks once, at the first page, the element the pages are shown in', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const prompter = scriptedPrompter(FRONT_ANSWERS_WITH_REFUSALS);

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked.filter((question) => question === translate('wizard.ask.pagesScope'))).toHaveLength(1);
    const pages = path.join(root, 'test/integration/semantics/pages');
    for (const page of ['tasks', 'task-detail', 'unauthorized', 'forbidden', 'not-found']) {
      expect(fs.readFileSync(path.join(pages, `${page}.page.ts`), 'utf8')).toContain("  scope: UI.by.css('main'),\n");
    }
  });

  it('writes the pages of a front shown on the whole screen when said so', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const answers = FRONT_ANSWERS.flatMap((answer) => (answer === 'element' ? ['wholeScreen'] : answer === 'main' ? [] : [answer]));

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'test/integration/semantics/pages/tasks.page.ts'), 'utf8')).toContain('  scope: UI.wholeScreen,\n');
  });

  it('declares, in a front, the page the application leads a refused user to for each code, after the pages of the grid', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(FRONT_ANSWERS_WITH_REFUSALS) })).toBe(0);

    const semantics = path.join(root, 'test/integration/semantics');
    expect(fs.readFileSync(path.join(semantics, 'init.ts'), 'utf8')).toContain('pages: [TasksPage, TaskDetailPage, UnauthorizedPage, ForbiddenPage, NotFoundPage]');
    expect(fs.readFileSync(path.join(semantics, 'pages/unauthorized.page.ts'), 'utf8')).toBe(
      [
        "import { PageRole, UI } from '@semantic-cucumber/cucumber';",
        '',
        'export const UnauthorizedPage = UI.page({',
        "  route: '/unauthorized',",
        "  scope: UI.by.css('main'),",
        '  role: PageRole.UNAUTHENTICATED,',
        "  description: 'Unauthorized',",
        '  elements: {},',
        '});',
        '',
      ].join('\n'),
    );
    expect(fs.readFileSync(path.join(semantics, 'pages/forbidden.page.ts'), 'utf8')).toContain('role: PageRole.FORBIDDEN,');
    expect(fs.readFileSync(path.join(semantics, 'pages/not-found.page.ts'), 'utf8')).toContain("description: 'Not found',");
    const recap = out.join('\n');
    expect(recap).toContain('refusal page 401 /unauthorized');
    expect(recap).toContain('refusal page 404 /not-found');
  });

  it('writes the path that tells an API apart at the address of the mocks', async () => {
    const root = projectWith({ 'package.json': '{ "name": "orders" }' });
    const { console, out } = capture();
    const answers = [...FRONT_ANSWERS.slice(0, -5), 'api/tasks/', '', '', '', true];

    expect(await runInit([], console, { translate, cwd: root, drawId: () => 'k3v9x2mq4tza', prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')).toBe(
      ['{', '  "project": {', '    "id": "k3v9x2mq4tza",', '    "name": "orders"', '  },', '  "mocks": {', '    "mountPoints": {', '      "task-api": { "at": "/api/tasks" }', '    }', '  }', '}', ''].join('\n'),
    );
    expect(out.join('\n')).toMatch(/task-api is called under <application address>\/api\/tasks +\(semantic-cucumber\.json\)/);
  });

  it('asks a back suite too, after its address of WireMock', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    const prompter = scriptedPrompter([...BACK_ANSWERS.slice(0, -3), '', 'carrier', true]);

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked.filter((question) => question.endsWith('<WireMock address>'))).toEqual(['  customers   <WireMock address>', '  carrier     <WireMock address>']);
    expect(out.filter((line) => line.includes('one WireMock stands in for every API'))).toHaveLength(1);
    expect(configurationIn(root)).toEqual({ project: expect.anything(), mocks: { mountPoints: { carrier: { at: '/carrier' } } } });
  });

  it('shows a front that calls a WireMock the address of WireMock, and an intercepting one its own', async () => {
    const withMockServer = scriptedPrompter([...FRONT_ANSWERS.slice(0, 6), 'mock', ...FRONT_ANSWERS.slice(7)]);
    const intercepting = scriptedPrompter(FRONT_ANSWERS);
    const { console, out } = capture();

    await runInit([], console, { translate, cwd: projectWith({ 'package.json': '{}' }), prompter: async () => withMockServer });
    await runInit([], console, { translate, cwd: projectWith({ 'package.json': '{}' }), prompter: async () => intercepting });

    expect(withMockServer.asked).toContain('  task-api   <WireMock address>');
    expect(intercepting.asked).toContain('  task-api   <application address>');
    expect(out.filter((line) => line.includes('one WireMock stands in for every API'))).toHaveLength(1);
    expect(out.filter((line) => line.includes('the browser intercepts the calls to the APIs'))).toHaveLength(1);
  });

  it('asks every API after the grid, says once what for, one line each, their addresses aligned', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, out } = capture();
    const prompter = scriptedPrompter([...FRONT_ANSWERS.slice(0, -6), 'catalog, payments', 'api/catalog', 'api/payments', '', '', '', true]);

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked.filter((question) => question.endsWith('<application address>'))).toEqual(['  catalog    <application address>', '  payments   <application address>']);
    expect(out.filter((line) => line.includes('the browser intercepts the calls to the APIs'))).toHaveLength(1);
  });

  it('asks the path of an API under the name its system is written with, and gives it that name', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const prompter = scriptedPrompter([...FRONT_ANSWERS.slice(0, -6), 'carrierApi', 'api/carriers', '', '', '', true]);

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked).toContain('  carrier-api   <application address>');
    expect(configurationIn(root)).toEqual({ project: expect.anything(), mocks: { mountPoints: { 'carrier-api': { at: '/api/carriers' } } } });
  });

  it('asks again for a path that is no path, or that holds the path of another API', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, err } = capture();
    const answers = [...FRONT_ANSWERS.slice(0, -6), 'catalog, payments', 'api catalog', 'api', 'api/payments', 'payments', '', '', '', true];

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(err).toHaveLength(2);
    expect(configurationIn(root)).toEqual({
      project: expect.anything(),
      mocks: { mountPoints: { catalog: { at: '/api' }, payments: { at: '/payments' } } },
    });
  });

  it('writes no path in semantic-cucumber.json when no API has one', async () => {
    const root = projectWith({ 'package.json': '{}' });

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(FRONT_ANSWERS) });

    expect(configurationIn(root).mocks).toBeUndefined();
  });

  it('asks nothing of the address of the mocks when the grid names no API', async () => {
    const withoutApi = scriptedPrompter([...BACK_ANSWERS.slice(0, 10), 'shipments, audit', '', '', '', true]);
    const withoutHttp = scriptedPrompter([...BACK_ANSWERS.slice(0, 8), ['mysql', 'kafka'], 'shipping, order', 'shipments, audit', 'customers', true]);
    const { console, out } = capture();

    expect(await runInit([], console, { translate, cwd: projectWith({ 'package.json': '{}' }), prompter: async () => withoutApi })).toBe(0);
    expect(await runInit([], console, { translate, cwd: projectWith({ 'package.json': '{}' }), prompter: async () => withoutHttp })).toBe(0);

    expect([...withoutApi.asked, ...withoutHttp.asked].filter((question) => question.includes('<WireMock address>'))).toEqual([]);
    expect(out.filter((line) => line.includes('one WireMock stands in for every API'))).toEqual([]);
  });

  // init always writes the identity of the project there: it cannot start a suite beside a file it cannot add to.
  it.each([['{ broken'], ['{ "mocks": [] }']])('refuses to start the suite beside a semantic-cucumber.json that cannot be read, %s, before any question on it', async (own) => {
    const root = projectWith({ 'package.json': '{}', 'semantic-cucumber.json': own });
    const { console, err } = capture();
    const prompter = scriptedPrompter(FRONT_ANSWERS);

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => prompter })).toBe(2);

    expect(prompter.asked).toHaveLength(1);
    expect(err.join('\n')).toMatch(/semantic-cucumber\.json.*(Fix it|mocks)/s);
    expect(fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8')).toBe(own);
    expect(fs.existsSync(path.join(root, 'test/integration/semantics'))).toBe(false);
  });

  it('lists in the recap no path semantic-cucumber.json already gives the API', async () => {
    const root = projectWith({ 'package.json': '{}', 'semantic-cucumber.json': '{\n  "mocks": {\n    "mountPoints": {\n      "task-api": { "at": "/api/tasks" }\n    }\n  }\n}\n' });
    const { console, out } = capture();

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter([...FRONT_ANSWERS.slice(0, -5), 'api/tasks', '', '', '', true]) })).toBe(0);

    expect(out.join('\n')).not.toContain('task-api is called under');
  });

  it('keeps what semantic-cucumber.json already said', async () => {
    const root = projectWith({ 'package.json': '{}', 'semantic-cucumber.json': '{\n  "locale": "fr"\n}\n' });
    const answers = [...FRONT_ANSWERS.slice(0, -5), 'api/tasks', '', '', '', true];

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) });

    expect(configurationIn(root)).toEqual({
      project: expect.anything(),
      locale: 'fr',
      mocks: { mountPoints: { 'task-api': { at: '/api/tasks' } } },
    });
  });

  // Checked only once every question was answered, a conflict with the file stopped init and lost every answer.
  it('asks again for a path semantic-cucumber.json already gives otherwise, or that holds one of the file', async () => {
    const root = projectWith({
      'package.json': '{}',
      'semantic-cucumber.json': '{\n  "mocks": {\n    "mountPoints": {\n      "task-api": { "at": "/tasks" },\n      "shop": { "at": "/shop" }\n    }\n  }\n}\n',
    });
    const { console, err } = capture();
    const answers = [...FRONT_ANSWERS.slice(0, -5), 'api/tasks', 'shop/tasks', 'tasks', '', '', '', true];

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(err).toHaveLength(2);
    expect(err[0]).toContain('already mounts task-api at /tasks');
    expect(configurationIn(root).mocks?.mountPoints['task-api']).toEqual({ at: '/tasks' });
  });

  it('asks the path of an API once, though two domains name it', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const prompter = scriptedPrompter(['test/integration', 'front', '', '', 'interception', 'shop, orders', '', 'catalog', '', 'catalog', 'api/catalog', '', '', '', true]);

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked.filter((question) => question.endsWith('<application address>'))).toEqual(['  catalog   <application address>']);
  });

  it('writes no semantic-cucumber.json when the person declines the recap', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const answers = [...FRONT_ANSWERS.slice(0, -5), 'api/tasks', '', '', '', false];

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(fs.existsSync(path.join(root, 'semantic-cucumber.json'))).toBe(false);
  });

  it('names the pages of refusal at routes of digits after their refusal, so that init.ts compiles', async () => {
    const root = projectWith({ 'package.json': '{}' });

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter([...FRONT_ANSWERS.slice(0, -4), '/401', '/403', '/404', true]) })).toBe(0);

    const semantics = path.join(root, 'test/integration/semantics');
    expect(fs.readFileSync(path.join(semantics, 'init.ts'), 'utf8')).toContain('pages: [TasksPage, TaskDetailPage, UnauthenticatedPage, ForbiddenPage, NotFoundPage]');
    expect(fs.readFileSync(path.join(semantics, 'pages/forbidden.page.ts'), 'utf8')).toContain("route: '/403',");
  });

  it('writes no page of refusal when the person answers none', async () => {
    const root = projectWith({ 'package.json': '{}' });

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => scriptedPrompter(FRONT_ANSWERS) });

    expect(fs.readdirSync(path.join(root, 'test/integration/semantics/pages')).sort()).toEqual(['task-detail.page.ts', 'tasks.page.ts']);
  });

  it('asks a back suite for no page of refusal', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const prompter = scriptedPrompter(BACK_ANSWERS);

    await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter });

    expect(prompter.asked.filter((question) => /\(40[134]\)/.test(question))).toEqual([]);
  });

  // Written after the confirmation one by one, a page name taken twice stopped init with a suite half written.
  it('asks again for an address that is no path, names no page, or is taken already', async () => {
    const root = projectWith({ 'package.json': '{}' });
    const { console, err } = capture();
    const answers = [...FRONT_ANSWERS.slice(0, -4), 'unauthorized', 'http://localhost:4200/unauthorized', '/', "/it's", '/not found', '/tasks', '/unauthorized', '/unauthorized', '/denied', '', true];

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => scriptedPrompter(answers) })).toBe(0);

    expect(err).toHaveLength(7);
    expect(fs.readFileSync(path.join(root, 'test/integration/semantics/init.ts'), 'utf8')).toContain('pages: [TasksPage, TaskDetailPage, UnauthorizedPage, DeniedPage]');
  });
});
