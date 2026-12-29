import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { runInit } from '../../../../../src/entry-points/cli/generate/start';
import { projectWith, scriptedPrompter } from '../fixtures';

const translate = createTranslator(CATALOGS.en, 'en');

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { console: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
}

const CI_SCRIPT =
  'mkdir -p reports && cucumber-js test/integration/features/ --require test/integration/steps/**/*.ts --require-module ts-node/register --format pretty --exit';

/** A suite shaped like a back service's: an npm script, a shell script, steps, support files reading variables. */
function ordersLikeProject(): string {
  return projectWith({
    'package.json': `${JSON.stringify(
      {
        name: 'orders-like',
        scripts: { 'test:integration': './scripts/run_integration_tests.sh', 'test:integration:ci': CI_SCRIPT },
        devDependencies: { '@cucumber/cucumber': '^11.0.0', 'ts-node': '^10.0.0', mysql2: '^3.0.0' },
      },
      null,
      4,
    )}\n`,
    'scripts/run_integration_tests.sh': [
      '#!/bin/bash',
      '# Raises the stack, then runs cucumber-js.',
      'docker compose up -d',
      '  npx cucumber-js test/integration/features/ --require test/integration/steps/**/*.ts --require-module ts-node/register --format pretty --exit',
      '',
    ].join('\n'),
    'test/integration/features/order-history/order-history.feature': 'Feature: order history\n  Scenario: s\n    Given a step\n',
    'test/integration/steps/order-history.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
    'test/integration/steps/test.context.ts': "export const BASE = process.env.TEST_API_BASE_URL ?? 'http://localhost:8080';\n",
    'test/integration/utils/db.ts':
      "export const db = { host: process.env.TEST_DB_HOST ?? 'localhost', port: process.env.TEST_DB_PORT ?? '3306', user: process.env.TEST_DB_USER ?? 'root', name: process.env.TEST_DB_NAME ?? 'shop' };\n",
  });
}

/** A suite shaped like a front's: a cucumber.mjs, its own world driving Playwright, a WireMock. */
const FRONT_PACKAGES = { '@semantic-cucumber/system': '*', '@semantic-cucumber/playwright': '*' };

function storefrontLikeProject(dependencies: Readonly<Record<string, string>> = FRONT_PACKAGES): string {
  return projectWith({
    'package.json': `${JSON.stringify(
      {
        name: 'storefront-like',
        scripts: { 'test:integration:bdd': 'TS_NODE_PROJECT=tests/integration/tsconfig.json cucumber-js' },
        devDependencies: { '@cucumber/cucumber': '13.2.1', '@playwright/test': '1.63.0', 'ts-node': '^10.0.0', ...dependencies },
      },
      null,
      4,
    )}\n`,
    'cucumber.mjs':
      "export default { paths: ['tests/integration/features/**/*.feature'], requireModule: ['ts-node/register'], require: ['tests/integration/cucumber/**/*.ts', 'tests/integration/steps/**/*.ts'] };\n",
    'tests/integration/features/order-list/order-list-page.feature': 'Feature: orders\n  Scenario: s\n    Given a step\n',
    'tests/integration/steps/order-list.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
    'tests/integration/cucumber/hooks.ts':
      "import { BeforeAll } from '@cucumber/cucumber';\nimport { chromium } from '@playwright/test';\nBeforeAll(async () => { await chromium.launch({ headless: true }); });\n",
    'tests/integration/cucumber/test.context.ts':
      "export const APP_BASE_URL = process.env.APP_BASE_URL ?? 'http://localhost:4201';\nexport const MOCK_BASE_URL = process.env.MOCK_BASE_URL ?? 'http://localhost:8081';\nexport const DB = process.env.TEST_DB_HOST;\n",
  });
}

const read = (root: string, file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('semantic-cucumber init --existing, outside a terminal', () => {
  it('hooks into a Cucumber suite it finds without being told --existing, and says so', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    expect(await runInit(['--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    expect(out[0]).toBe('A Cucumber suite is already here: init hooks into it — its steps, commands and variables are kept.');
    expect(fs.existsSync(path.join(root, 'test/integration/semantics/init.ts'))).toBe(true);
  });

  it('still asks for a terminal where no Cucumber suite is found, and names --existing for one it missed', async () => {
    const root = projectWith({ 'package.json': '{"name":"empty"}\n' });
    const { console, err } = capture();

    expect(await runInit(['--name', 'Orders'], console, { translate, cwd: root })).toBe(2);

    expect(err.join('\n')).toContain('init --existing hooks into it from a script');
  });

  it('flags, in the output and in init.ts, a bus variable init.ts does not use', async () => {
    const root = projectWith({
      'package.json': `${JSON.stringify({ name: 'bus', devDependencies: { '@cucumber/cucumber': '^11.0.0', 'ts-node': '^10.0.0' } })}\n`,
      'test/integration/features/a.feature': 'Feature: a\n  Scenario: s\n    Given a step\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
      'test/integration/utils/context.ts':
        "export const BASE = process.env.TEST_API_BASE_URL;\nexport const BROKER = process.env.TEST_KAFKA_BROKER;\nexport const PREFIX = process.env.KAFKA_TOPIC_PREFIX ?? 'staging.shop';\n",
    });
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain('KAFKA_TOPIC_PREFIX');
    const init = read(root, 'test/integration/semantics/init.ts');
    expect(init).toContain("// ⚠ withBus configuration may be incomplete");
    expect(init).toMatch(/may be incomplete[\s\S]*\/\/ Remove this warning once init\.ts reads these variables\.\n\ninitSemantics/);
    expect(init).toContain("topicPrefix: env.KAFKA_TOPIC_PREFIX ?? 'staging.shop'");
    expect(init).toContain('// No effect until a view declares a topic.');
  });

  // The file holds the project's own stacks, environment, secrets and reports.
  it('keeps what the semantic-cucumber.json of the project holds, byte for byte, but for the project it adds', async () => {
    const root = ordersLikeProject();
    const own = '{\n    "reports": "out",\n    "stacks": { "pg": {} }\n}\n';
    fs.writeFileSync(path.join(root, 'semantic-cucumber.json'), own);

    expect(await runInit(['--existing', '--name', 'Orders'], capture().console, { translate, cwd: root })).toBe(0);

    expect(read(root, 'semantic-cucumber.json').replace(/,\n {4}"project": .*\n/, '\n')).toBe(own);
  });

  it('says "Would write:" under --dry-run, nothing being written', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders', '--dry-run'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain('Would write:');
    expect(out.join('\n')).not.toContain('Written:');
  });

  // The dry-run listed init.ts without showing it.
  it('shows the content of each file it would create, and only that of created files', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    await runInit(['--existing', '--name', 'Orders', '--dry-run'], console, { translate, cwd: root });

    const printed = out.join('\n');
    expect(printed).toContain("    import { initSemantics");
    expect(printed).toContain('        .withDatabase({');
  });

  it('takes the folder above when --tests names the scenarios’ folder, and says so', async () => {
    const root = projectWith({
      'package.json': `${JSON.stringify({ name: 'cart', scripts: { test: 'cucumber-js' }, devDependencies: { '@cucumber/cucumber': '^11.0.0' } }, null, 2)}\n`,
      'features/cart.feature': 'Feature: cart\n  Scenario: s\n    Given a step\n',
      'features/step_definitions/cart.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
    });
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders', '--tests', 'features', '--base-url', 'http://localhost:5060'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain("--tests features is the scenarios' folder: the suite is ., the folder that holds features/.");
    expect(JSON.parse(read(root, 'semantic-cucumber.json'))).toEqual({ project: expect.anything(), root: '.' });
    expect(fs.existsSync(path.join(root, 'semantics', 'init.ts'))).toBe(true);
  });

  it('hooks into the suite: init.ts from its variables, its commands patched, a script for the migrated scenarios, its steps attached', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    const init = read(root, 'test/integration/semantics/init.ts');
    expect(init).toContain("const infra = back({ baseUrl: env.TEST_API_BASE_URL ?? 'http://localhost:8080' })");
    expect(init).toContain('\n    .withDatabase(');
    expect(init).toContain(
      ".withDatabase({\n        url: `mysql://${env.TEST_DB_USER ?? 'root'}@${env.TEST_DB_HOST ?? 'localhost'}:${env.TEST_DB_PORT ?? '3306'}/${env.TEST_DB_NAME ?? 'shop'}`,\n    })",
    );
    expect(JSON.parse(read(root, 'semantic-cucumber.json'))).toEqual({ project: expect.anything(), root: 'test/integration' });

    const scripts = JSON.parse(read(root, 'package.json')).scripts as Record<string, string>;
    // An npm script runs under cmd on Windows, where an apostrophe quotes nothing; the shell script keeps its own.
    expect(scripts['test:integration:ci']).toContain('--require "test/integration/semantics/**/!(*.test).ts" --require "test/integration/steps/**/*.ts"');
    expect(scripts['test:integration:ci']).toContain('@semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream');
    expect(scripts['test:integration:semantic']).toMatch(/^npm run test:integration:ci -- --tags @semantic --format-options "\{\\"run\\":\\"reports\/semantic\//);
    expect(read(root, 'package.json')).toMatch(/^\{\n {4}"name"/);
    expect(read(root, 'scripts/run_integration_tests.sh')).toContain("--require 'test/integration/semantics/**/!(*.test).ts' --require 'test/integration/steps");
    expect(read(root, 'scripts/run_integration_tests.sh')).toContain('# Raises the stack, then runs cucumber-js.\n');

    expect(read(root, 'test/integration/steps/order-history.steps.ts')).toContain("from '@semantic-cucumber/cucumber'");
    expect(out.join('\n')).toContain('variables read: TEST_API_BASE_URL, TEST_DB_HOST, TEST_DB_PORT, TEST_DB_USER, TEST_DB_NAME');
  });

  // 152: nothing said where the actors come from, and a suite hooked up asks for none.
  it('ends on the next steps, the actors and a first use case first', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root });

    const printed = out.join('\n');
    expect(printed).toContain(
      [
        '➜ What next?',
        '  1. declare the actors and a first use case:',
        '       npx semantic-cucumber generate actor <name> --kind <nature>',
        '       npx semantic-cucumber generate use-case',
        '  2. migrate a scenario that plays it, and tag it @semantic',
        '  3. play it: npm run test:integration:semantic',
      ].join('\n'),
    );
  });

  // Hooking the essai's suite up brought out a latent race (0/8 → 3/8 failures) in a test it did not migrate.
  it('says, once the suite is hooked up, that its timing changed and how to tell a weak wait', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root });

    const printed = out.join('\n');
    expect(printed).toContain("The library's hooks change the suite's timing");
    expect(printed).toContain('a test that turns unstable once hooked up most likely waited too little');
    expect(printed).toContain('run the suite several times');
  });

  it('lets an option replace a proposal, and none remove one', async () => {
    const root = ordersLikeProject();

    await runInit(['--existing', '--name', 'Orders', '--base-url', 'http://app:8080', '--database-url', 'none'], capture().console, { translate, cwd: root });

    const init = read(root, 'test/integration/semantics/init.ts');
    expect(init).toContain("back({ baseUrl: 'http://app:8080' })");
    expect(init).not.toContain('withDatabase');
  });

  it('refuses an address it cannot find, naming the option, without writing anything', async () => {
    const root = projectWith({
      'package.json': '{}',
      'test/integration/features/a.feature': 'Feature: a\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\n",
    });
    const { console, err } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain("Missing --base-url: init recognizes no variable of the suite as the address of the application. Give the address, for example --base-url '${APP_BASE_URL}'");
    expect(fs.existsSync(path.join(root, 'test/integration/semantics'))).toBe(false);
  });

  it('names no address the suite does not read, such as the one a dependency suggests', async () => {
    const root = projectWith({
      'package.json': '{ "devDependencies": { "mysql2": "^3", "kafkajs": "^2" } }',
      'test/integration/features/a.feature': 'Feature: a\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\n",
    });
    const { console, err } = capture();

    await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root });

    expect(err.join('\n')).toContain('init recognizes no variable of the suite as the address of the application.');
  });

  it('names the addresses the suite reads when none of them is taken for the one of the application', async () => {
    const root = projectWith({
      'package.json': '{}',
      'test/integration/features/a.feature': 'Feature: a\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\nconst api = process.env.CATALOG_URL;\nconst broker = process.env.MQ_HOST;\nconst service = process.env.SERVICE_ADDRESS;\nconst sender = process.env.EMAIL_ADDRESS;\n",
    });
    const { console, err } = capture();

    await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root });

    expect(err.join('\n')).toContain('Missing --base-url: init recognizes the address of the application in none of the variables the suite reads. Among them, these hold an address: CATALOG_URL, MQ_HOST, SERVICE_ADDRESS.');
  });

  it('shows what it would do under --dry-run, without writing or attaching anything', async () => {
    const root = ordersLikeProject();
    const packageBefore = read(root, 'package.json');
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders', '--dry-run'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain('test/integration/semantics/init.ts');
    expect(out.join('\n')).toContain('Nothing written (--dry-run); 1 file would be attached to the library:\n    test/integration/steps/order-history.steps.ts');
    expect(fs.existsSync(path.join(root, 'test/integration/semantics'))).toBe(false);
    expect(read(root, 'package.json')).toBe(packageBefore);
    expect(read(root, 'test/integration/steps/order-history.steps.ts')).toContain("from '@cucumber/cucumber'");
  });

  it('indents init.ts like the suite’s TypeScript, not like its package.json', async () => {
    const root = ordersLikeProject();
    fs.writeFileSync(path.join(root, 'package.json'), `${JSON.stringify(JSON.parse(read(root, 'package.json')), null, 2)}\n`);
    fs.writeFileSync(path.join(root, 'test/integration/steps/order-history.steps.ts'), "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {\n    return;\n});\n");

    await runInit(['--existing', '--name', 'Orders'], capture().console, { translate, cwd: root });

    expect(read(root, 'test/integration/semantics/init.ts')).toContain('\n    .withDatabase(');
  });

  it('refuses a suite already hooked up', async () => {
    const root = ordersLikeProject();
    await runInit(['--existing', '--name', 'Orders'], capture().console, { translate, cwd: root });
    const { console, err } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('init.ts');
  });

});

describe('semantic-cucumber init --existing, facing a front suite', () => {
  it('builds init.ts on front(), puts semantics/ first in cucumber.mjs, and replays the suite’s command for the migrated scenarios', async () => {
    const root = storefrontLikeProject();
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    const init = read(root, 'tests/integration/semantics/init.ts');
    expect(init).toContain("import { front } from '@semantic-cucumber/system';");
    expect(init).toContain("const infra = front({ baseUrl: env.APP_BASE_URL ?? 'http://localhost:4201' })\n    .withExternalApis({ mockUrl: env.MOCK_BASE_URL ?? 'http://localhost:8081' });");
    // A browser reaches no database, even when a support file reads one.
    expect(init).not.toContain('withDatabase');

    const scripts = JSON.parse(read(root, 'package.json')).scripts as Record<string, string>;
    // semantics/ first in the configuration: the command line only appends after the steps.
    expect(read(root, 'cucumber.mjs')).toContain("require: ['tests/integration/semantics/**/!(*.test).ts', 'tests/integration/cucumber/**/*.ts'");
    expect(scripts['test:integration:bdd']).toMatch(/^TS_NODE_PROJECT=tests\/integration\/tsconfig.json cucumber-js --format @semantic-cucumber/);
    expect(scripts['test:integration:semantic']).toMatch(/^npm run test:integration:bdd -- --tags @semantic /);
    expect(out.join('\n')).toContain('kind: front');
  });

  // The essai's tester typed npx cucumber-js: green, and no report, without a word.
  it('says that a cucumber-js typed by hand writes no report, when only the commands carry the formatter', async () => {
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: storefrontLikeProject() })).toBe(0);

    expect(out.join('\n')).toContain('A cucumber-js typed by hand writes none unless it adds the same --format');
  });

  // The third front trial's keyboard way, green under that script, was never played.
  it('says that the script of the migrated scenarios, going through cucumber-js, plays no way of doing declared by .via', async () => {
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: storefrontLikeProject() })).toBe(0);

    expect(out.join('\n')).toContain('npm run test:integration:semantic goes through cucumber-js, which plays each step in its default way only.');
  });

  it('says nothing of the ways of doing when the script of the migrated scenarios is already semantic-cucumber run', async () => {
    const root = storefrontLikeProject();
    const manifest = JSON.parse(read(root, 'package.json'));
    manifest.scripts['test:integration:semantic'] = 'semantic-cucumber run --tags @semantic';
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(manifest, null, 2));
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).not.toContain('goes through cucumber-js');
  });

  it('says nothing of a command typed by hand when its configuration declares the formatter', async () => {
    const root = storefrontLikeProject();
    fs.writeFileSync(path.join(root, 'cucumber.mjs'), read(root, 'cucumber.mjs').replace('export default {', "export default { format: ['@semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream'],"));
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).not.toContain('typed by hand');
  });

  // Cucumber adds the formats of the file to those of the command, and keeps one formatter per destination: written
  // to the destination the file gives, the formatter is there once whichever profile the command reads.
  it('gives the commands the destination of the report their configuration declares already', async () => {
    const root = storefrontLikeProject();
    const configuration = read(root, 'cucumber.mjs')
      .replace('export default {', "export const report = { format: ['@semantic-cucumber/cucumber/execution-report:out/semantic.stream'] };\nexport default {");
    fs.writeFileSync(path.join(root, 'cucumber.mjs'), configuration);

    expect(await runInit(['--existing', '--name', 'Orders'], capture().console, { translate, cwd: root })).toBe(0);

    const scripts = JSON.parse(read(root, 'package.json')).scripts as Record<string, string>;
    expect(scripts['test:integration:bdd']).toContain('--format @semantic-cucumber/cucumber/execution-report:out/semantic.stream');
    expect(scripts['test:integration:bdd']).not.toContain('.semantic-report.stream');
  });

  it('loads semantics/ through the command line, and says so, when the configuration computes its paths', async () => {
    const root = storefrontLikeProject();
    fs.writeFileSync(path.join(root, 'cucumber.mjs'), "const support = ['tests/integration/steps/**/*.ts'];\nexport default { require: support };\n");
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(0);

    const scripts = JSON.parse(read(root, 'package.json')).scripts as Record<string, string>;
    expect(scripts['test:integration:bdd']).toContain('cucumber-js --require "tests/integration/semantics/**/!(*.test).ts"');
    expect(out.join('\n')).toContain("add 'tests/integration/semantics/**/!(*.test).ts' at the head of the require (or import) list of cucumber.mjs");
  });

  it('refuses a front suite without @semantic-cucumber/playwright, without writing anything', async () => {
    const root = storefrontLikeProject({ '@semantic-cucumber/system': '*' });
    const { console, err } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('npm install --save-dev @semantic-cucumber/playwright');
    expect(fs.existsSync(path.join(root, 'tests/integration/semantics'))).toBe(false);
  });
});

describe('what init --existing prints', () => {
  it('shows what each command gained, not each long line twice, and names the files it attached', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders', '--base-url', '${TEST_API_BASE_URL}'], console, { translate, cwd: root })).toBe(0);

    const printed = out.join('\n');
    expect(printed).toContain('    test:integration:ci\n      + --require "test/integration/semantics/**/!(*.test).ts"');
    expect(printed).toContain("    + --require 'test/integration/semantics/**/!(*.test).ts'");
    expect(printed).toContain('1 file now imports @semantic-cucumber/cucumber:\n    test/integration/steps/order-history.steps.ts');
    expect(printed).not.toContain('step file(s)');
    expect(Math.max(...printed.split('\n').map((line) => line.length))).toBeLessThan(120);
  });

  // Tutorial trial of 26/10: the hooks and the world it attached hid behind « … ».
  it('names every file it attaches, support files included, the dry-run as the run', async () => {
    const root = ordersLikeProject();
    for (const name of ['hooks', 'world', 'parameters']) {
      fs.writeFileSync(path.join(root, `test/integration/steps/${name}.ts`), "import { Before } from '@cucumber/cucumber';\n");
    }
    const dryRun = capture();
    const run = capture();

    await runInit(['--existing', '--name', 'Orders', '--dry-run'], dryRun.console, { translate, cwd: root });
    await runInit(['--existing', '--name', 'Orders'], run.console, { translate, cwd: root });

    for (const printed of [dryRun.out.join('\n'), run.out.join('\n')]) {
      for (const name of ['order-history.steps', 'hooks', 'world', 'parameters']) expect(printed).toContain(`    test/integration/steps/${name}.ts`);
      expect(printed).not.toContain(', …');
    }
  });

  // Tutorial trial of 26/10: the types file appeared without having been announced.
  it('announces the types file it writes beside init.ts, and what keeps it in step', async () => {
    const root = ordersLikeProject();
    const { console, out } = capture();

    await runInit(['--existing', '--name', 'Orders', '--dry-run'], console, { translate, cwd: root });

    expect(out.join('\n')).toMatch(/\n {2}test\/integration\/semantics\/semantic-types\.generated\.ts\n +.*run, check and generate/);
  });

  it('writes the comments of init.ts in the language of its warnings', async () => {
    const root = projectWith({
      'package.json': `${JSON.stringify({ name: 'bus', devDependencies: { '@cucumber/cucumber': '^11.0.0', 'ts-node': '^10.0.0' } })}\n`,
      'test/integration/features/a.feature': 'Feature: a\n  Scenario: s\n    Given a step\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
      'test/integration/utils/context.ts': 'export const BASE = process.env.TEST_API_BASE_URL;\nexport const BROKER = process.env.TEST_KAFKA_BROKER;\n',
    });

    await runInit(['--existing', '--name', 'Orders'], capture().console, { translate: createTranslator(CATALOGS.fr, 'fr'), cwd: root });

    const init = read(root, 'test/integration/semantics/init.ts');
    expect(init).toContain('// Les variables que la suite lit déjà, avec ses propres valeurs par défaut.');
    expect(init).toContain("// Sans effet tant qu'aucune vue ne déclare de topic.");
  });

  it('says in the language of its output that semantics/ comes first among the support files of the configuration', async () => {
    const root = storefrontLikeProject();
    const { console, out } = capture();

    await runInit(['--existing', '--name', 'Orders'], console, { translate: createTranslator(CATALOGS.fr, 'fr'), cwd: root });

    expect(out.join('\n')).toContain("+ 'tests/integration/semantics/**/!(*.test).ts', en tête de ses fichiers de support");
  });

  it('says once, in a terminal, that the bus may be incomplete: init.ts shown whole already carries it', async () => {
    const root = projectWith({
      'package.json': `${JSON.stringify({ name: 'bus', devDependencies: { '@cucumber/cucumber': '^11.0.0', 'ts-node': '^10.0.0' } })}\n`,
      'test/integration/features/a.feature': 'Feature: a\n  Scenario: s\n    Given a step\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
      'test/integration/utils/context.ts':
        "export const BASE = process.env.TEST_API_BASE_URL;\nexport const BROKER = process.env.TEST_KAFKA_BROKER;\nexport const PREFIX = process.env.KAFKA_TOPIC_PREFIX ?? 'staging.shop';\n",
    });
    const { console, out } = capture();
    const prompter = scriptedPrompter(['keep', 'none', 'keep', 'none', 'none', true]);

    await runInit([], console, { translate, cwd: root, prompter: async () => prompter });

    expect(out.join('\n').match(/withBus configuration may be incomplete/g)).toHaveLength(1);
  });
});

describe('semantic-cucumber init, in a terminal, facing an existing suite', () => {
  it('shows the files to be written in the explorer, one at a time, rather than all of them in the console', async () => {
    const root = ordersLikeProject();
    const prompter = scriptedPrompter(['keep', 'none', 'none', 'none', 'none', true]);
    const { console, out } = capture();

    expect(await runInit([], console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    const [exploration] = prompter.browsed;
    const paths = exploration?.files.map((file) => file.path) ?? [];
    expect(paths).toContain('test/integration/semantics/init.ts');
    expect(paths).toContain('package.json');
    expect(exploration?.files.find((file) => file.path.endsWith('init.ts'))?.lines.join('\n')).toContain('initSemantics');
    expect(out.join('\n')).not.toContain('initSemantics');
  });

  it('hooks into it without asking, and asks for each connection with its proposal', async () => {
    const root = ordersLikeProject();
    const prompter = scriptedPrompter(['keep', 'none', 'none', 'none', 'none', true]);

    expect(await runInit([], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);
    expect(prompter.asked.slice(0, 5)).toEqual(['Address of the application under test', 'Database', 'Message bus', 'Mock server of the external HTTP APIs', 'Cache']);
    expect(read(root, 'test/integration/semantics/init.ts')).not.toContain('withDatabase');
  });
});

describe('semantic-cucumber init --existing, facing a Windows suite', () => {
  it('hooks into a suite that runs Cucumber’s script with node, its configuration completed', async () => {
    const root = projectWith({
      'package.json': `${JSON.stringify({ name: 'shop', type: 'module', scripts: { test: 'node --import tsx node_modules/@cucumber/cucumber/bin/cucumber.js' }, devDependencies: { '@cucumber/cucumber': '^11.0.0', tsx: '^4.0.0' } })}\n`,
      'cucumber.mjs': "export default { paths: ['features/**/*.feature'], import: ['steps/**/*.ts'] };\n",
      'features/orders.feature': 'Feature: orders\n  Scenario: s\n    Given a step\n',
      'steps/orders.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
    });
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders', '--base-url', 'http://localhost:8080'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain('1 command runs Cucumber:');
    expect(read(root, 'cucumber.mjs')).toContain('semantics/**/!(*.test).ts');
    const scripts = JSON.parse(read(root, 'package.json')).scripts as Record<string, string>;
    expect(scripts['test']).toContain('@semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream');
    expect(scripts['test:integration:semantic']).toMatch(/^npm run test -- --tags @semantic /);
  });

  it('says what to load by hand when no npm script runs Cucumber', async () => {
    const root = projectWith({
      'package.json': `${JSON.stringify({ name: 'shop', devDependencies: { '@cucumber/cucumber': '^11.0.0', 'ts-node': '^10.0.0' } })}\n`,
      'test/integration/features/a.feature': 'Feature: a\n  Scenario: s\n    Given a step\n',
      'test/integration/steps/a.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
    });
    const { console, out } = capture();

    expect(await runInit(['--existing', '--name', 'Orders', '--base-url', 'http://localhost:8080'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain("No npm script runs cucumber-js or @cucumber/cucumber/bin/cucumber.js: init could not make your command load semantics/. Add 'test/integration/semantics/**/!(*.test).ts'");
  });

  // init.ts imports front() from system, which builds the browser client from the Playwright package.
  it('refuses a front suite without @semantic-cucumber/system, without writing anything', async () => {
    const root = storefrontLikeProject({ '@semantic-cucumber/playwright': '*' });
    const { console, err } = capture();

    expect(await runInit(['--existing', '--name', 'Orders'], console, { translate, cwd: root })).toBe(2);
    expect(err.join('\n')).toContain('npm install --save-dev @semantic-cucumber/system');
    expect(fs.existsSync(path.join(root, 'tests/integration/semantics'))).toBe(false);
  });
});
