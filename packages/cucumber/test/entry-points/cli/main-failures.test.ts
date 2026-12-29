import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetUnknownConfigurationKeysSaid } from '../../../src/configuration/project/schema/configuration-notice';
import { main } from '../../../src/entry-points/cli/main';
import type { UserSettingsFile } from '../../../src/configuration/user/user-settings';

let root: string;
const browser = { open: () => undefined, serve: () => undefined };

function printed() {
  const out: string[] = [];
  const err: string[] = [];
  return { out: (line: string) => out.push(line), err: (line: string) => err.push(line), text: () => err.join('\n'), said: () => [...out, ...err].join('\n') };
}

function write(file: string, content: string): string {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'main-failures-')));
  write('features/a.feature', 'Feature: f\n  Scenario: s\n    Given a step\n');
  vi.spyOn(process, 'cwd').mockReturnValue(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  forgetUnknownConfigurationKeysSaid();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a command that meets something the user must change', () => {
  it.each([['check'], ['report'], ['run']])('refuses a semantic-cucumber.json that is not JSON, naming it, on %s', async (command) => {
    write('semantic-cucumber.json', '{ "root": ');
    const io = printed();

    expect(await main([command], io, browser)).toBe(2);
    expect(io.text()).toMatch(/^✖ semantic-cucumber\.json is not valid JSON\. .+$/);
  });

  it('refuses a language the library does not speak, naming those it does', async () => {
    vi.stubEnv('SEMANTIC_CUCUMBER_LOCALE', 'xx');
    const io = printed();

    expect(await main(['check'], io, browser)).toBe(2);
    expect(io.text()).toMatch(/^Unsupported locale "xx" in .+; supported: en, fr\.$/);
  });

  it('refuses a report written over a folder, naming it', async () => {
    fs.mkdirSync(path.join(root, 'pages'));
    const io = printed();

    expect(await main(['report', '--out', 'pages'], io, browser)).toBe(2);
    expect(io.text()).toMatch(/^✖ .*pages is a folder\. .+$/m);
  });

  it.each([['report'], ['model']])('refuses a run file named by --from-run that is not there, and %s writes nothing', async (command) => {
    const io = printed();

    expect(await main([command, '--from-run', 'gone.json', '--out', 'written'], io, browser)).toBe(2);
    expect(io.text()).toContain(path.join(root, 'gone.json'));
    expect(fs.existsSync(path.join(root, 'written'))).toBe(false);
  });

  it.each([
    ['of another shape', '{}'],
    ['that is not JSON', 'not json'],
  ])('refuses a run file %s, naming it', async (_what, content) => {
    write('run.json', content);
    const io = printed();

    expect(await main(['report', '--from-run', 'run.json', '--out', 'page.html'], io, browser)).toBe(2);
    expect(io.text()).toContain('run.json');
    expect(io.text()).not.toContain('    at ');
  });

  it.each([[['check']], [['report', '--out', 'page.html']], [['model', '--out', 'model.json']]])('counts a feature it cannot read as a fault of the project, and %j names the file and the line', async (command) => {
    write('features/broken.feature', 'Feature: f\n  Scenario: s\n    Given a step\n    oops not gherkin\n');
    const io = printed();

    expect(await main(command, io, browser)).toBe(1);
    expect(io.text()).toContain('features/broken.feature:4');
    expect(io.text()).not.toContain('    at ');
  });

  it('reads a semantic-cucumber.json an editor saved with a byte order mark', async () => {
    write('semantic-cucumber.json', '\uFEFF{ "application": "shop" }');

    expect(await main(['check'], printed(), browser)).toBe(0);
  });

  it.each(['null', '[]', '"suite"'])('refuses a semantic-cucumber.json that holds %s, naming it', async (content) => {
    write('semantic-cucumber.json', content);
    const io = printed();

    expect(await main(['check'], io, browser)).toBe(2);
    expect(io.text()).toContain('of semantic-cucumber.json');
    expect(io.text()).toContain('The file must hold a JSON object.');
    expect(io.text()).not.toContain('    at ');
  });

  it.each([['check'], ['report'], ['run']])('refuses a value of the wrong type in semantic-cucumber.json, and %s names the key', async (command) => {
    write('semantic-cucumber.json', JSON.stringify({ env: { vars: { PORT: 3001 } }, ways: 'all' }));
    const io = printed();

    expect(await main([command], io, browser)).toBe(2);
    expect(io.text()).toContain('env.vars.PORT must be a string, and it is a number. Write the value between quotes.');
    expect(io.text()).toContain('ways is "all". The values accepted are coverage and exhaustive.');
    expect(io.text()).not.toContain('    at ');
  });

  it.each(['{ "root": ', JSON.stringify({ root: 5 })])('still shows the help over a semantic-cucumber.json that holds %s', async (content) => {
    write('semantic-cucumber.json', content);
    const io = printed();

    expect(await main(['run', '--help'], io, browser)).toBe(0);
    expect(io.said()).toContain('--stack');
  });

  it('refuses a mistyped configuration in the language it declares', async () => {
    write('semantic-cucumber.json', JSON.stringify({ locale: 'fr', env: { vars: { PORT: 3001 } } }));
    const io = printed();

    expect(await main(['check'], io, browser)).toBe(2);
    expect(io.text()).toContain('env.vars.PORT doit être une chaîne, et c’est un nombre. Écrivez la valeur entre guillemets.');
  });

  it.each([
    ['of secrets', { secrets: { maks: ['token'] } }, 'secrets.maks is not read'],
    ['of a mount point', { mocks: { mountPoints: { catalog: {} } } }, 'mocks.mountPoints.catalog has no "at"'],
    ['of a variable no address is known for', { mocks: { mountPoints: { catalog: { at: '/catalog', overrides: 'CATALOG_URL' } } } }, 'CATALOG_URL needs the mock server'],
    ['of a blank application', { application: ' ' }, '"application" is " "'],
    ['of a health address no request can be sent to', { env: { health: 'localhost:3000/health' } }, 'env.health is "localhost:3000/health"'],
    ['of a default stack no one declares', { stacks: { mysql: {} }, defaultStack: 'postgres' }, 'Unknown stack "postgres"'],
    ['of a matrix that names an undeclared stack', { stacks: { mysql: {} }, defaultStack: 'mysql', matrix: ['mysql', 'postgres'] }, 'Unknown stack "postgres"'],
  ])('refuses in check a declaration %s with the code of a refused configuration, and says it once', async (_, configuration, said) => {
    write('semantic-cucumber.json', JSON.stringify(configuration));
    const io = printed();

    expect(await main(['check'], io, browser)).toBe(2);
    expect(io.said().split(said)).toHaveLength(2);
  });

  it('counts a refused declaration among the problems that fail check', async () => {
    write('semantic-cucumber.json', JSON.stringify({ application: ' ' }));
    const io = printed();

    await main(['check'], io, browser);

    expect(io.said()).toMatch(/^✖ \d+ problems?: .*an application name that cannot be used/m);
  });

  it('refuses in check a declaration it cannot use before looking for features, as run does', async () => {
    fs.rmSync(path.join(root, 'features'), { recursive: true });
    write('semantic-cucumber.json', JSON.stringify({ secrets: { maks: ['token'] } }));
    const io = printed();

    expect(await main(['check'], io, browser)).toBe(2);
    expect(io.said()).toContain('secrets.maks is not read');
  });

  it('accepts in check stacks chosen on the command line alone', async () => {
    write('semantic-cucumber.json', JSON.stringify({ stacks: { mysql: {}, postgres: {} } }));

    expect(await main(['check'], printed(), browser)).toBe(0);
  });

  // The file holds on its own, and the code may be what is wrong: the run too fails once the suite is loaded.
  it('counts a mount point for a backend the code does not declare as a fault of the project', async () => {
    write('semantic-cucumber.json', JSON.stringify({ mocks: { mountPoints: { catalog: { at: '/catalog' } } } }));

    expect(await main(['check'], printed(), browser)).toBe(1);
  });

  it('says once the key a misspelt one meant, and plays the command', async () => {
    write('semantic-cucumber.json', JSON.stringify({ sequenceTrce: 'trace.ndjson' }));
    const io = printed();

    expect(await main(['report', '--out', 'page.html'], io, browser)).toBe(0);
    expect(io.text().match(/sequenceTrce is not read\. Did you mean sequenceTrace\?/g)).toHaveLength(1);
  });

  it.each([['run'], ['check']])('refuses with %s, as a declaration no run can use, the name of a project without its id', async (command) => {
    write('package.json', JSON.stringify({ name: '@shop/orders' }));
    write('semantic-cucumber.json', JSON.stringify({ project: { name: 'Orders' } }));
    const io = printed();

    expect(await main([command], io, browser)).toBe(2);
    expect(io.said()).toContain('"id": "shop-orders"');
  });

  it('reports a misspelt key in check, which fails on it under --strict alone', async () => {
    write('semantic-cucumber.json', JSON.stringify({ env: { helth: 'http://localhost' } }));
    const io = printed();
    const strict = printed();

    expect(await main(['check'], io, browser)).toBe(0);
    expect(await main(['check', '--strict'], strict, browser)).toBe(1);
    expect(io.said().match(/env\.helth is not read\. Did you mean env\.health\?/g)).toHaveLength(1);
  });

  it.each(['taken/page.html', 'taken/below/page.html'])('refuses to write %s below a file, naming what stands in the way', async (page) => {
    write('taken', '');
    const io = printed();

    expect(await main(['report', '--out', page], io, browser)).toBe(2);
    expect(io.text()).toMatch(/^✖ .*taken.*a file stands where a folder is needed/m);
  });

  it('refuses a project with two semantics folders, naming both', async () => {
    write('a/semantics/init.ts', '');
    write('b/semantics/init.ts', '');
    const io = printed();

    expect(await main(['types'], io, browser)).toBe(2);
    expect(io.text()).toContain('a/semantics');
    expect(io.text()).toContain('b/semantics');
    expect(io.text()).not.toContain('    at ');
  });

  it('attaches nothing when package.json is not JSON', async () => {
    write('package.json', '{ "name": ');
    const steps = write('steps.ts', "import { Given } from '@cucumber/cucumber';\n");
    const io = printed();

    expect(await main(['attach', '--root', root], io, browser)).toBe(2);
    expect(io.text()).toMatch(/^✖ package\.json is not valid JSON\./);
    expect(fs.readFileSync(steps, 'utf8')).toContain("'@cucumber/cucumber'");
  });

  it('still writes the analysis when the usual run file is not there: no one named it', async () => {
    expect(await main(['report', '--out', 'page.html'], printed(), browser)).toBe(0);
  });
});

describe('a command the library fails', () => {
  const failingSettings = (fail: () => never): UserSettingsFile => ({ file: 'config.json', read: fail }) as unknown as UserSettingsFile;

  it('answers 70 and shows the stack, for the error to be reported', async () => {
    const io = printed();
    const settings = failingSettings(() => {
      throw new TypeError('planted');
    });

    expect(await main(['check'], io, browser, undefined, settings)).toBe(70);
    expect(io.text()).toContain('TypeError: planted');
    expect(io.text()).toMatch(/^ {4}at /m);
  });
});
