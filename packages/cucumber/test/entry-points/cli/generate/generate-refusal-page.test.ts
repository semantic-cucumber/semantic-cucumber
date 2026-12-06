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

const FRONT_INIT = INIT_SOURCE.replace("import { back } from '@semantic-cucumber/system';", "import { front } from '@semantic-cucumber/playwright';").replace(
  "back({ baseUrl: 'http://localhost:3000' })",
  "front({ baseUrl: 'http://localhost:4200' })",
);

describe('semantic-cucumber generate page, for a page a refusal lands on', () => {
  it('writes the page with its role and no access, and lists it in init.ts', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT });

    expect(await runGenerate(['page', 'unauthorized', '--route', '/unauthorized', '--scope', 'main', '--role', 'unauthenticated'], capture().console, { translate, cwd: root })).toBe(0);

    const page = fs.readFileSync(path.join(root, 'semantics/pages/unauthorized.page.ts'), 'utf8');
    expect(page).toContain("import { PageRole, UI } from '@semantic-cucumber/cucumber';");
    expect(page).toContain('  role: PageRole.UNAUTHENTICATED,');
    expect(page).not.toContain('access');
    expect(fs.readFileSync(path.join(root, 'semantics/init.ts'), 'utf8')).toContain('pages: [UnauthorizedPage]');
  });

  it('refuses a role given with an access, a refused page having no access, and writes nothing', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT });
    const { console, err } = capture();

    expect(await runGenerate(['page', 'denied', '--route', '/denied', '--scope', 'main', '--role', 'forbidden', '--access', 'public'], console, { translate, cwd: root })).toBe(1);

    expect(err.join('\n')).toContain('--role');
    expect(err.join('\n')).toContain('--access');
    expect(fs.existsSync(path.join(root, 'semantics/pages'))).toBe(false);
  });

  it('refuses a role it does not know, naming the ones it does', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT });
    const { console, err } = capture();

    expect(await runGenerate(['page', 'denied', '--route', '/denied', '--scope', 'main', '--role', 'teapot'], console, { translate, cwd: root })).toBe(1);

    expect(err.join('\n')).toContain('unauthenticated, forbidden, not-found');
  });

  it('asks in a terminal, in one menu, who may see the page or which refusal it shows', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT });
    const prompter = scriptedPrompter(['forbidden']);

    expect(await runGenerate(['page', 'denied', '--route', '/denied', '--scope', 'main'], capture().console, { translate, cwd: root, prompter: async () => prompter })).toBe(0);

    expect(prompter.asked).toHaveLength(1);
    expect(fs.readFileSync(path.join(root, 'semantics/pages/denied.page.ts'), 'utf8')).toContain('role: PageRole.FORBIDDEN,');
  });

  it('names both options outside a terminal when neither is given', async () => {
    const root = projectWith({ 'semantics/init.ts': FRONT_INIT });
    const { console, err } = capture();

    expect(await runGenerate(['page', 'denied', '--route', '/denied', '--scope', 'main'], console, { translate, cwd: root })).toBe(1);

    expect(err.join('\n')).toContain('Give --access or --role.');
  });
});
