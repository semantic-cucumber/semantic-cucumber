import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runGenerate } from '../../../../src/entry-points/cli/generate/command';
import { INIT_SOURCE, projectWith, scriptedPrompter } from './fixtures';

const translate = createTranslator(CATALOGS.en, 'en');

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { console: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
}

const configurationOf = (root: string) => fs.readFileSync(path.join(root, 'semantic-cucumber.json'), 'utf8');

describe('semantic-cucumber generate system --mount-path', () => {
  it('writes the system, then the path that tells it apart at the address of the mocks into semantic-cucumber.json', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['system', 'catalog', '--mount-path', 'catalog'], console, { translate, cwd: root })).toBe(0);

    expect(fs.existsSync(path.join(root, 'semantics/systems/catalog.ts'))).toBe(true);
    expect(JSON.parse(configurationOf(root))).toEqual({ mocks: { mountPoints: { catalog: { at: '/catalog' } } } });
    expect(out.join('\n')).toContain('semantic-cucumber.json');
  });

  it('gives the path to the system under the name the system is written with, and says that name', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['system', 'carrierApi', '--mount-path', '/api'], console, { translate, cwd: root })).toBe(0);

    expect(fs.readFileSync(path.join(root, 'semantics/systems/carrier-api.ts'), 'utf8')).toContain("name: 'carrier-api'");
    expect(JSON.parse(configurationOf(root)).mocks.mountPoints).toEqual({ 'carrier-api': { at: '/api' } });
    expect(out).toContain(translate('generate.systemNamed', { name: 'carrier-api' }));
  });

  it('says no name when the system is written with the one typed', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    await runGenerate(['system', 'catalog', '--mount-path', '/api'], console, { translate, cwd: root });

    expect(out.join('\n')).not.toContain(translate('generate.systemNamed', { name: 'catalog' }));
  });

  it('takes the path semantic-cucumber.json already gives the system, whatever the case it is typed in', async () => {
    const root = projectWith({
      'semantics/init.ts': INIT_SOURCE,
      'semantic-cucumber.json': '{\n  "mocks": {\n    "mountPoints": {\n      "carrier-api": { "at": "/api" }\n    }\n  }\n}\n',
    });

    expect(await runGenerate(['system', 'carrierApi', '--mount-path', '/api'], capture().console, { translate, cwd: root })).toBe(0);

    expect(JSON.parse(configurationOf(root)).mocks.mountPoints).toEqual({ 'carrier-api': { at: '/api' } });
  });

  it('takes the path of the whole address the test configuration gives', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });

    expect(await runGenerate(['system', 'catalog', '--mount-path', 'http://wiremock:8080/api/catalog/'], capture().console, { translate, cwd: root })).toBe(0);

    expect(JSON.parse(configurationOf(root)).mocks.mountPoints).toEqual({ catalog: { at: '/api/catalog' } });
  });

  it('joins the paths semantic-cucumber.json already gives', async () => {
    const root = projectWith({
      'semantics/init.ts': INIT_SOURCE,
      'semantic-cucumber.json': '{\n  "mocks": {\n    "mountPoints": {\n      "orders-api": { "at": "/orders-api/v1" }\n    }\n  }\n}\n',
    });

    expect(await runGenerate(['system', 'payments-api', '--mount-path', '/payments-api/v1'], capture().console, { translate, cwd: root })).toBe(0);

    expect(JSON.parse(configurationOf(root)).mocks.mountPoints).toEqual({ 'orders-api': { at: '/orders-api/v1' }, 'payments-api': { at: '/payments-api/v1' } });
  });

  it('writes nothing, the system no more than the path, when the path is refused', async () => {
    const root = projectWith({
      'semantics/init.ts': INIT_SOURCE,
      'semantic-cucumber.json': '{\n  "mocks": {\n    "mountPoints": {\n      "shop": { "at": "/api" }\n    }\n  }\n}\n',
    });
    const { console, err } = capture();

    expect(await runGenerate(['system', 'catalog', '--mount-path', 'api/catalog'], console, { translate, cwd: root })).toBe(1);
    expect(await runGenerate(['system', 'catalog', '--mount-path', 'api catalog'], console, { translate, cwd: root })).toBe(1);

    expect(err.join('\n')).toContain('/api/catalog');
    expect(err.join('\n')).toContain('api catalog');
    expect(fs.existsSync(path.join(root, 'semantics/systems/catalog.ts'))).toBe(false);
    expect(JSON.parse(configurationOf(root)).mocks.mountPoints).toEqual({ shop: { at: '/api' } });
  });

  it('says, in the language of the person, that semantic-cucumber.json cannot be read, and writes nothing', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE, 'semantic-cucumber.json': '{ broken' });
    const { console, err } = capture();

    expect(await runGenerate(['system', 'catalog', '--mount-path', 'catalog'], console, { translate, cwd: root })).toBe(1);

    expect(err.join('\n')).toBe(translate('mountPath.file.notJson', { file: 'semantic-cucumber.json' }));
    expect(fs.existsSync(path.join(root, 'semantics/systems/catalog.ts'))).toBe(false);
  });

  it('refuses a value that is no path before asking anything', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const prompter = scriptedPrompter(['ExternalAPI', '', false]);
    const { console, err } = capture();

    expect(await runGenerate(['system', 'catalog', '--mount-path', 'api catalog'], console, { translate, cwd: root, prompter: async () => prompter })).toBe(1);

    expect(prompter.asked).toEqual([]);
    expect(err.join('\n')).toContain('api catalog');
  });

  it('only says, in a dry run, that it would write semantic-cucumber.json', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });
    const { console, out } = capture();

    expect(await runGenerate(['system', 'catalog', '--mount-path', 'catalog', '--dry-run'], console, { translate, cwd: root })).toBe(0);

    expect(out.join('\n')).toContain('"catalog": { "at": "/catalog" }');
    expect(fs.existsSync(path.join(root, 'semantic-cucumber.json'))).toBe(false);
  });

  it('takes a slash alone for no path', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });

    expect(await runGenerate(['system', 'catalog', '--mount-path', '/'], capture().console, { translate, cwd: root })).toBe(0);

    expect(fs.existsSync(path.join(root, 'semantic-cucumber.json'))).toBe(false);
  });

  it('writes no semantic-cucumber.json for a system given no path', async () => {
    const root = projectWith({ 'semantics/init.ts': INIT_SOURCE });

    expect(await runGenerate(['system', 'catalog'], capture().console, { translate, cwd: root })).toBe(0);

    expect(fs.existsSync(path.join(root, 'semantic-cucumber.json'))).toBe(false);
  });
});
