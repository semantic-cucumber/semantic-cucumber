import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetUnknownConfigurationKeysSaid } from '../../../src/configuration/project/schema/configuration-notice';
import { main } from '../../../src/entry-points/cli/main';
import { bareRepository, cloned } from '../../workspace/sharing/hub-fixtures';

let home: string;
let project: string;
const browser = { open: () => undefined, serve: () => undefined };

function write(relative: string, content: string): void {
  const file = path.join(project, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const configure = (configuration: Readonly<Record<string, unknown>>): void => write('semantic-cucumber.json', JSON.stringify(configuration));

async function played(...argv: string[]): Promise<{ readonly code: number; readonly said: string }> {
  const lines: string[] = [];
  const say = (line: string): void => void lines.push(line);
  const code = await main(argv, { out: say, err: say }, browser, { file: path.join(home, 'state', 'projects.json'), env: {} });
  return { code, said: lines.join('\n') };
}

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'configuration-keys-')));
  project = path.join(home, 'orders');
  write('package.json', JSON.stringify({ name: 'orders' }));
  write('features/ordering/place-order.feature', 'Feature: Place an order\n\n  Scenario: An order is placed\n    Given a step\n');
  vi.spyOn(process, 'cwd').mockReturnValue(project);
});

afterEach(() => {
  vi.restoreAllMocks();
  forgetUnknownConfigurationKeysSaid();
  fs.rmSync(home, { recursive: true, force: true });
});

describe('$schema in semantic-cucumber.json', () => {
  it('names the schema to the editor, and is no key to refuse for the strictest check', async () => {
    configure({ $schema: './node_modules/@semantic-cucumber/cucumber/schema.json' });

    const { code, said } = await played('check', '--strict');

    expect(said).not.toContain('is not read');
    expect(code).toBe(0);
  });
});

describe('root in semantic-cucumber.json', () => {
  it('is the suite a command analyses when --root is not given', async () => {
    write('checkout/features/a.feature', 'Feature: a\n\n  Scenario: s\n    Given a step\n    And another step\n');
    configure({ root: path.join(project, 'checkout') });

    expect((await played('check')).said).toContain('Checked 1 .feature file: 2 steps');
    expect((await played('check', '--root', path.join(project, 'features/ordering'))).said).toContain('Checked 1 .feature file: 1 step');
  });
});

describe('httpRoutes and domainTags in semantic-cucumber.json', () => {
  const API = {
    openapi: '3.0.0',
    info: { title: 'shop', version: '1' },
    paths: { '/purchases': { post: { tags: ['Purchases'], responses: {} } } },
  };

  /** How many routes the report's page counts outside every domain; none when it counts no route. */
  async function routesOutsideDomains(): Promise<string | undefined> {
    await played('report', '--out', 'page.html');
    return /"routesOutsideDomains":(\d+)/.exec(fs.readFileSync(path.join(project, 'page.html'), 'utf8'))?.[1];
  }

  it('give the routes the report counts, and the domain each of their tags belongs to', async () => {
    write('contract/shop-api.json', JSON.stringify(API));

    configure({});
    expect(await routesOutsideDomains()).toBeUndefined();

    configure({ httpRoutes: 'contract/shop-api.json' });
    expect(await routesOutsideDomains()).toBe('1');

    configure({ httpRoutes: 'contract/shop-api.json', domainTags: { ordering: ['Purchases'] } });
    expect(await routesOutsideDomains()).toBe('0');
  });

  it('let check name a domain of domainTags that features/ does not have', async () => {
    configure({ domainTags: { ordering: ['Purchases'] } });
    expect((await played('check')).said).not.toContain('domainTags');

    configure({ domainTags: { billing: ['Purchases'] } });
    expect((await played('check')).said).toMatch(/1 key of domainTags names no folder of features\/[\s\S]*billing/);
  });
});

describe('hub and application in semantic-cucumber.json', () => {
  it('are the repository history publish sends the results to, and the name they are shared under', async () => {
    const repository = bareRepository(home, 'results.git');
    configure({ hub: repository, application: 'marketplace' });

    const { code, said } = await played('history', 'publish', '--no-pages');

    expect(said).toContain(`Publishing marketplace to ${repository}`);
    expect(code).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(cloned(repository, home), 'hub.json'), 'utf8'))).toMatchObject({ kind: 'application', name: 'marketplace' });
  });
});
