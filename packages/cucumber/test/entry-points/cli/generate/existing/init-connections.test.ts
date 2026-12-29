import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { runInit } from '../../../../../src/entry-points/cli/generate/start';
import { BACK_ANSWERS, projectWith, scriptedPrompter } from '../fixtures';

const translate = createTranslator(CATALOGS.en, 'en');
const SUITE = {
  'package.json': JSON.stringify({ name: 'shop', scripts: { test: 'cucumber-js' }, devDependencies: { '@cucumber/cucumber': '^11.0.0', 'ts-node': '^10.0.0' } }),
  'features/order.feature': 'Feature: Order\n  Scenario: An order is placed\n    Given a step\n',
  'steps/order.steps.ts': "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n",
};

async function initialised(cwd: string, ...argv: string[]): Promise<number> {
  return runInit(['--name', 'Orders', ...argv], { out: () => undefined, err: () => undefined }, { translate, cwd });
}

const APPLICATION = ['--base-url', 'http://shop.test:8080'];

describe('semantic-cucumber init, facing a suite that says nothing of its connections', () => {
  it.each([
    { option: '--database-url', address: 'mysql://root@db.test:3306/shop', written: "withDatabase({ url: 'mysql://root@db.test:3306/shop' })" },
    { option: '--broker-url', address: 'kafka://bus.test:9092', written: "withBus({ url: 'kafka://bus.test:9092' })" },
    { option: '--mock-url', address: 'http://mocks.test:9090', written: "withExternalApis({ mockUrl: 'http://mocks.test:9090' })" },
    { option: '--cache-url', address: 'redis://cache.test:6379', written: "withCache({ url: 'redis://cache.test:6379' })" },
  ])('writes in init.ts the address $option gives, and that connection alone', async ({ option, address, written }) => {
    const cwd = projectWith(SUITE);

    expect(await initialised(cwd, ...APPLICATION, option, address)).toBe(0);

    const init = fs.readFileSync(path.join(cwd, 'semantics/init.ts'), 'utf8');
    expect(init).toContain(written);
    expect(init.match(/\.with(Database|Bus|ExternalApis|Cache)\(/g)).toHaveLength(1);
  });

  it('writes the address of the application, which it refuses to do without', async () => {
    const cwd = projectWith(SUITE);

    expect(await initialised(cwd)).toBe(2);
    expect(await initialised(cwd, ...APPLICATION)).toBe(0);

    expect(fs.readFileSync(path.join(cwd, 'semantics/init.ts'), 'utf8')).toContain("back({ baseUrl: 'http://shop.test:8080' })");
  });

  it('hooks into the suite of the project --root gives', async () => {
    const cwd = projectWith(Object.fromEntries(Object.entries(SUITE).map(([file, content]) => [`orders/${file}`, content])));

    expect(await initialised(cwd, ...APPLICATION, '--root', 'orders')).toBe(0);

    expect(fs.existsSync(path.join(cwd, 'orders/semantics/init.ts'))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(cwd, 'orders/semantic-cucumber.json'), 'utf8'))).toEqual({ project: expect.anything(), root: '.' });
  });

  it('hooks with --existing into a suite whose steps import Cucumber through a package of the project, which init does not spot', async () => {
    const cwd = projectWith({ ...SUITE, 'steps/order.steps.ts': "import { Given } from '@shop/test-kit';\nGiven('a step', () => {});\n" });

    expect(await initialised(cwd, ...APPLICATION)).toBe(2);
    expect(fs.existsSync(path.join(cwd, 'semantics'))).toBe(false);

    expect(await initialised(cwd, '--existing', ...APPLICATION)).toBe(0);
    expect(fs.existsSync(path.join(cwd, 'semantics/init.ts'))).toBe(true);
  });

  it('hooks into the one of two suites --tests names, and refuses to choose without it', async () => {
    const { 'package.json': manifest, ...suite } = SUITE;
    const cwd = projectWith({
      'package.json': manifest,
      ...Object.fromEntries(['orders', 'shipping'].flatMap((folder) => Object.entries(suite).map(([file, content]) => [`${folder}/${file}`, content]))),
    });

    expect(await initialised(cwd, '--existing', ...APPLICATION)).toBe(2);
    expect(await initialised(cwd, '--existing', ...APPLICATION, '--tests', 'shipping')).toBe(0);

    expect(fs.existsSync(path.join(cwd, 'shipping/semantics/init.ts'))).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'orders/semantics'))).toBe(false);
  });
});

describe('semantic-cucumber init --root, in a terminal, for a new suite', () => {
  it('starts the suite in the project --root gives', async () => {
    const cwd = projectWith({ 'orders/package.json': '{}' });

    const code = await runInit(['--root', 'orders'], { out: () => undefined, err: () => undefined }, { translate, cwd, prompter: async () => scriptedPrompter(BACK_ANSWERS) });

    expect(code).toBe(0);
    expect(fs.existsSync(path.join(cwd, 'orders/test/integration/semantics/init.ts'))).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'test'))).toBe(false);
  });
});
