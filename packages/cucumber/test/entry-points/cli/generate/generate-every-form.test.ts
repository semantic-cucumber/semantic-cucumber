import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { runGenerate } from '../../../../src/entry-points/cli/generate/command';
import { projectWith } from './fixtures';
import { ORDER_PAGE, SHOP } from './use-case/shop';

const translate = createTranslator(CATALOGS.en, 'en');

async function generated(cwd: string, ...argv: string[]): Promise<{ readonly code: number; readonly said: string }> {
  const said: string[] = [];
  const code = await runGenerate(argv, { out: (line) => said.push(line), err: (line) => said.push(line) }, { translate, cwd });
  return { code, said: said.join('\n') };
}

function filesOf(folder: string): string[] {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).flatMap((entry) => (entry.isFile() ? [path.relative(folder, path.join(entry.parentPath, entry.name))] : []));
}

const read = (root: string, file: string): string => fs.readFileSync(path.join(root, file), 'utf8');

const FORMS = [
  { form: 'use-case', argv: ['use-case', '--description', 'Place an order', '--route', 'POST /orders', '--access', 'public'], infra: 'back', file: 'semantics/use-cases.ts' },
  { form: 'actor', argv: ['actor', 'customer', '--kind', 'Human'], infra: 'back', file: 'semantics/actors/customer.actor.ts' },
  { form: 'system', argv: ['system', 'catalog'], infra: 'back', file: 'semantics/systems/catalog.ts' },
  { form: 'table', argv: ['table', 'orders', '--db', 'orders'], infra: 'back', file: 'semantics/systems/orders.db.ts' },
  { form: 'page', argv: ['page', 'cart', '--route', '/cart', '--scope', 'main', '--access', 'public'], infra: 'front', file: 'semantics/pages/cart.page.ts' },
] as const;

describe.each(FORMS)('semantic-cucumber generate $form, in a project without semantics', ({ argv, infra, file }) => {
  it('refuses to guess what the suite tests, and starts init.ts on the kind --infra gives', async () => {
    const cwd = projectWith({ 'package.json': '{}' });

    expect(await generated(cwd, ...argv)).toMatchObject({ code: 2, said: expect.stringContaining('--infra') });
    expect(filesOf(cwd)).toEqual(['package.json']);

    expect((await generated(cwd, ...argv, '--infra', infra)).code).toBe(0);
    expect(read(cwd, 'semantics/init.ts')).toContain(`const infra = ${infra}({`);
  });

  it('starts init.ts on the address --base-url gives', async () => {
    const cwd = projectWith({ 'package.json': '{}' });

    await generated(cwd, ...argv, '--infra', infra, '--base-url', 'http://shop.test:8080');

    expect(read(cwd, 'semantics/init.ts')).toContain("'http://shop.test:8080'");
  });

  it('writes in the suite --root gives', async () => {
    const cwd = projectWith({ 'package.json': '{}' });

    expect((await generated(cwd, ...argv, '--infra', infra, '--root', 'test/integration')).code).toBe(0);

    expect(fs.existsSync(path.join(cwd, 'test/integration', file))).toBe(true);
    expect(fs.existsSync(path.join(cwd, 'semantics'))).toBe(false);
  });

  it('names what it would write with --dry-run, and writes nothing', async () => {
    const cwd = projectWith({ 'package.json': '{}' });

    const { code, said } = await generated(cwd, ...argv, '--infra', infra, '--dry-run');

    expect(code).toBe(0);
    expect(said).toContain(file);
    expect(filesOf(cwd)).toEqual(['package.json']);
  });
});

describe('semantic-cucumber generate use-case — what its options write', () => {
  it('bears the name --name gives, and the access --access gives', async () => {
    const cwd = projectWith(SHOP);

    expect((await generated(cwd, 'use-case', '--description', 'Place an order', '--name', 'orderNow', '--domain', 'ordering', '--route', 'POST /orders', '--access', 'restricted')).code).toBe(0);

    const useCases = read(cwd, 'semantics/domains/ordering/use-cases.ts');
    const orderNow = useCases.slice(useCases.indexOf('export const orderNow = UseCases.create({'));
    expect(orderNow).toContain("description: 'Place an order'");
    expect(orderNow).toContain("access: 'restricted'");
    expect(useCases).not.toContain('placeOrder');
  });

  it('declares the event of --new-message in the file of its producer, and is received on it', async () => {
    const cwd = projectWith(SHOP);

    expect((await generated(cwd, 'use-case', '--description', 'Ship an order', '--domain', 'ordering', '--new-message', 'billing:payments:OrderPaid')).code).toBe(0);

    expect(read(cwd, 'semantics/messages/billing.ts')).toContain("export const orderPaid = Messages.create<OrderPaid>({ topic: 'payments', name: 'OrderPaid' });");
    expect(read(cwd, 'semantics/domains/ordering/use-cases.ts')).toContain('message: orderPaid,');
  });

  it('opens the page --page names', async () => {
    const { 'openapi.json': _routes, ...front } = SHOP;
    const cwd = projectWith({ ...front, 'semantics/pages/order.page.ts': ORDER_PAGE });

    expect((await generated(cwd, 'use-case', '--description', 'Cancel an order', '--domain', 'ordering', '--page', 'OrderPage', '--access', 'authenticated')).code).toBe(0);

    const useCases = read(cwd, 'semantics/domains/ordering/use-cases.ts');
    expect(useCases.slice(useCases.indexOf('export const cancelOrder'))).toContain('OrderPage');
  });
});

describe('semantic-cucumber generate page --access', () => {
  it.each(['public', 'authenticated', 'restricted'])('writes a page seen as %s', async (access) => {
    const cwd = projectWith({ 'package.json': '{}' });

    await generated(cwd, 'page', 'cart', '--route', '/cart', '--scope', 'main', '--access', access, '--infra', 'front');

    expect(read(cwd, 'semantics/pages/cart.page.ts')).toContain(`access: '${access}'`);
  });
});
