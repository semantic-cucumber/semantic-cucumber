import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BatchCompiler } from './batch-compiler';
import { ProjectCompiler } from './written-project';

const FILES = {
  'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'es2022', strict: true, noEmit: true, types: [] }, include: ['**/*.ts'] }),
  'orders.ts': 'export const orders = { placed: 1 };\n',
  'systems.ts': "import { orders } from './orders';\nexport const systems = { orders };\n",
  'steps.ts': "import { systems } from './systems';\nexport const read: number = systems.orders.placed;\n",
  'registry.ts': 'export interface Actors { customer: string }\n',
  'registered.ts': "declare module './registry' {\n  interface Actors { visitor: string }\n}\nexport {};\n",
};

let root: string;
beforeAll(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'batch-compiler-')));
  for (const [file, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, file), text);
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const written = (files: Record<string, string>) => new Map(Object.entries(files).map(([file, text]) => [path.join(root, file), text]));
const registering = (actor: string) => `declare module './registry' {\n  interface Actors { ${actor}: string }\n}\nexport {};\n`;
const reading = (actor: string) => `import type { Actors } from './registry';\nexport const actor: keyof Actors = '${actor}';\n`;

/** The errors of the cases compiled together, once checked to be those of each compiled alone. */
function errorsOfEach(cases: readonly ReadonlyMap<string, string>[]): string[][] {
  const together = new BatchCompiler(path.join(root, 'tsconfig.json')).errorsOfEach(cases);
  const alone = new ProjectCompiler(path.join(root, 'tsconfig.json'));
  expect(together).toEqual(cases.map((texts) => alone.errorsWith(texts)));
  return together;
}

describe('cases compiled together', () => {
  it('have each their own errors, told on the file they write', () => {
    expect(errorsOfEach([written({ 'steps.ts': 'export const read: number = 1;\n' }), written({ 'steps.ts': "\nexport const read: number = 'one';\n" })])).toEqual([
      [],
      ["steps.ts:2: Type 'string' is not assignable to type 'number'."],
    ]);
  });

  it('read what they write themselves through a file they leave as it is', () => {
    const steps = "import { systems } from './systems';\nexport const read: number = systems.orders.shipped;\n";

    expect(errorsOfEach([written({ 'orders.ts': 'export const orders = { shipped: 1 };\n', 'steps.ts': steps }), written({ 'steps.ts': steps })])).toEqual([
      [],
      ["steps.ts:2: Property 'shipped' does not exist on type '{ placed: number; }'."],
    ]);
  });

  it('import a file only they create', () => {
    const steps = "import { created } from './created';\nexport const read = created;\n";

    const [creating, missing] = errorsOfEach([written({ 'created.ts': 'export const created = 1;\n', 'steps.ts': steps }), written({ 'steps.ts': steps })]);

    expect(creating).toEqual([]);
    expect(missing).toHaveLength(1);
  });

  it('do not take the types another case adds to the project', () => {
    const [seller, other, visitor] = errorsOfEach([
      written({ 'registered.ts': registering('seller'), 'steps.ts': reading('seller') }),
      written({ 'registered.ts': registering('buyer'), 'steps.ts': reading('seller') }),
      written({ 'steps.ts': reading('visitor') }),
    ]);

    expect(seller).toEqual([]);
    expect(other).toHaveLength(1);
    expect(visitor).toEqual([]);
  });
});
