import { afterEach, describe, expect, it } from 'vitest';
import { CliTerminal, TICKED } from './cli-terminal';
import { typecheck } from './project-checks';
import { cucumberSuite, emptyProject } from './project-templates';
import { ScratchProject } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const SCENARIO_TIMEOUT_MS = 180_000;
const FAMILIES_QUESTION = 'Which systems does the service use?';

function manifest(dependencies: Readonly<Record<string, string>>, devDependencies: Readonly<Record<string, string>> = {}): string {
  return `${JSON.stringify({ name: 'shop', private: true, type: 'module', dependencies, devDependencies: { '@cucumber/cucumber': '^11.0.0', ...devDependencies } }, null, 2)}\n`;
}

const INTERNAL_KIT = { '@acme/kit': { dependencies: { kafkajs: '^2.0.0', redis: '^4.0.0' } } };

describe('init proposes the systems the project shows', () => {
  let project: ScratchProject | undefined;
  let terminal: CliTerminal | undefined;

  afterEach(async () => {
    await terminal?.close();
    project?.remove();
  });

  it('ticks a driver the project depends on, and one an internal library brings that a variable confirms, but not one nothing confirms', async () => {
    project = ScratchProject.create(
      'proposals-back',
      {
        ...emptyProject(),
        'package.json': manifest({ mysql2: '^3.0.0', '@acme/kit': '1.0.0' }),
        'src/messaging.ts': "export const brokers = process.env['KAFKA_BROKERS'] ?? 'localhost:9092';\n",
      },
      INTERNAL_KIT,
    );
    terminal = await CliTerminal.start(project, 'init');

    await terminal.answer('Folder where the suite goes', 'test/integration');
    await terminal.answer('Project name', '');
    await terminal.choose('What does the suite test?', 'back');
    await terminal.answer('The address the application under test answers on', '');
    await terminal.answer('An actor of the scenarios', '');
    await terminal.waitFor(FAMILIES_QUESTION);

    expect(await terminal.lineOf('MySQL')).toContain(TICKED);
    expect(await terminal.lineOf('Kafka')).toContain(TICKED);
    expect(await terminal.lineOf('Kafka')).toContain('@acme/kit');
    expect(await terminal.lineOf('Redis')).not.toContain(TICKED);
    expect(await terminal.lineOf('Redis')).toContain('@acme/kit');

    await terminal.accept(FAMILIES_QUESTION);
    await terminal.answer('The domains, separated by commas', '');
    await terminal.answerEach('', '', 'Write these files?');
    await terminal.answer('Write these files?', 'y');

    expect(await terminal.exitCode()).toBe(0);
    const init = project.read('test/integration/semantics/init.ts');
    expect(init).toMatch(/withDatabase\(\{ url: [^)]*'mysql:\/\//);
    expect(init).toMatch(/withBus\(\{ url: [^)]*'kafka:\/\//);
    expect(init).not.toContain('withCache(');
  }, SCENARIO_TIMEOUT_MS);

  it('offers PostgreSQL, Redis and RabbitMQ, and writes a suite on them that compiles', async () => {
    project = ScratchProject.create('proposals-new-families', {
      ...emptyProject(),
      'tsconfig.json': '{"compilerOptions":{"target":"ES2022","module":"ESNext","moduleResolution":"Bundler","strict":true,"noEmit":true,"skipLibCheck":true,"types":["node"]},"include":["test/integration/semantics"]}\n',
    });
    terminal = await CliTerminal.start(project, 'init');

    await terminal.answer('Folder where the suite goes', 'test/integration');
    await terminal.answer('Project name', '');
    await terminal.choose('What does the suite test?', 'back');
    await terminal.answer('The address the application under test answers on', '');
    await terminal.answer('An actor of the scenarios', '');
    await terminal.tickExactly(FAMILIES_QUESTION, ['PostgreSQL', 'Redis', 'RabbitMQ']);
    await terminal.answer('The domains, separated by commas', 'ordering');
    await terminal.answer('PostgreSQL view', 'orders');
    await terminal.answerEach('', '', 'Write these files?');
    await terminal.answer('Write these files?', 'y');

    expect(await terminal.exitCode()).toBe(0);
    const init = project.read('test/integration/semantics/init.ts');
    expect(init).toMatch(/withDatabase\(\{ url: [^)]*'postgres:\/\//);
    expect(init).toMatch(/withCache\(\{ url: [^)]*'redis:\/\//);
    expect(init).toMatch(/withBus\(\{ url: [^)]*'amqp:\/\//);
    expect(project.read('test/integration/semantics/domains/ordering/views/orders.db.ts')).toContain('Systems.SqlDatabase');
    const checked = await typecheck(project);
    expect(checked.stdout + checked.stderr).toBe('');
    expect(checked.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);

  it('proposes a front-end suite when the project installs Playwright', async () => {
    project = ScratchProject.create('proposals-front', {
      ...emptyProject(),
      'package.json': manifest({}, { '@playwright/test': '^1.48.0', '@semantic-cucumber/system': '*', '@semantic-cucumber/playwright': '*' }),
    });
    terminal = await CliTerminal.start(project, 'init');

    await terminal.answer('Folder where the suite goes', 'test/integration');
    await terminal.answer('Project name', '');
    await terminal.accept('What does the suite test?');
    await terminal.answer('The address the application under test answers on', '');
    await terminal.answer('An actor of the scenarios', '');
    await terminal.accept("How are the application's API calls answered?");
    await terminal.answer('The domains, separated by commas', '');
    await terminal.answerEach('', '', 'Write these files?');
    await terminal.answer('Write these files?', 'y');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('test/integration/semantics/init.ts')).toContain('front(');
  }, SCENARIO_TIMEOUT_MS);
});

describe('init on a suite that already runs proposes the systems its variables do not show', () => {
  let project: ScratchProject | undefined;

  afterEach(() => project?.remove());

  it('declares the database of a driver the project depends on, on a local default, outside a terminal', async () => {
    const suite = cucumberSuite();
    const withDriver = { ...(JSON.parse(suite['package.json'] ?? '{}') as object), dependencies: { mysql2: '^3.0.0' } };
    project = ScratchProject.create('proposals-existing', { ...suite, 'package.json': JSON.stringify(withDriver, null, 2) });

    const outcome = await semanticCucumber(project, 'init', '--name', 'Shop');

    expect(outcome.exitCode).toBe(0);
    expect(project.read('semantics/init.ts')).toMatch(/withDatabase\(\{ url: [^)]*'mysql:\/\//);
  }, SCENARIO_TIMEOUT_MS);
});

describe('generate table chooses the store the project shows', () => {
  let project: ScratchProject | undefined;

  afterEach(() => project?.remove());

  it('declares a document database when the only database driver installed is MongoDB', async () => {
    project = ScratchProject.create('proposals-mongo-store', { ...emptyProject(), 'package.json': manifest({ mongodb: '^6.0.0' }) }, { mongodb: {} });

    const outcome = await semanticCucumber(project, 'generate', 'table', 'reviews', '--db', 'reviews', '--infra', 'back');

    expect(outcome.exitCode).toBe(0);
    expect(project.read('semantics/systems/reviews.db.ts')).toContain('Systems.DocumentDatabase');
  });

  it('keeps an SQL database when an SQL driver is installed', async () => {
    project = ScratchProject.create('proposals-sql-store', { ...emptyProject(), 'package.json': manifest({ mysql2: '^3.0.0' }) });

    const outcome = await semanticCucumber(project, 'generate', 'table', 'orders', '--db', 'orders', '--infra', 'back');

    expect(outcome.exitCode).toBe(0);
    expect(project.read('semantics/systems/orders.db.ts')).toContain('Systems.SqlDatabase');
  });
});
