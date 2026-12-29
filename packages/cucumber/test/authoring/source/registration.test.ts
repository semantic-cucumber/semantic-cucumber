import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addTableToView, isListed, registerInInit, specifierFrom } from '../../../src/authoring/source/registration';

const INIT = '/project/semantics/init.ts';
const customer = { property: 'actors', entry: 'customer: Customer', importName: 'Customer', file: '/project/semantics/actors/customer.actor.ts' } as const;

describe('listing a generated declaration in init.ts', () => {
  it('adds to a one-line object, and imports a relative path in its own group, after the packages', () => {
    const source = "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: { member: Member }, infra });\n";
    expect(registerInInit(source, INIT, customer)).toBe(
      "import { initSemantics } from '@semantic-cucumber/cucumber';\n\nimport { Customer } from './actors/customer.actor';\n\ninitSemantics({ actors: { member: Member, customer: Customer }, infra });\n",
    );
  });

  // Appended at the end of its group, the import broke the project's `import/order`.
  it('imports a relative path among the other relative ones, in alphabetical order of its path', () => {
    const source = "import { initSemantics } from '@semantic-cucumber/cucumber';\n\nimport { Member } from './actors/member.actor';\n\ninitSemantics({ actors: { member: Member } });\n";
    expect(registerInInit(source, INIT, customer)).toContain(
      "\n\nimport { Customer } from './actors/customer.actor';\nimport { Member } from './actors/member.actor';\n\n",
    );
  });

  it('imports a relative path after the relative ones that sort before it', () => {
    const source = "import { Admin } from './actors/admin.actor';\nimport { Member } from './actors/member.actor';\n\ninitSemantics({ actors: { admin: Admin, member: Member } });\n";
    expect(registerInInit(source, INIT, customer)).toContain(
      "import { Admin } from './actors/admin.actor';\nimport { Customer } from './actors/customer.actor';\nimport { Member } from './actors/member.actor';\n",
    );
  });

  it('adds a line to a multi-line object, in its indentation', () => {
    const source = 'initSemantics({\n    actors: {\n        member: Member,\n    },\n});\n';
    expect(registerInInit(source, INIT, customer)).toContain('    actors: {\n        member: Member,\n        customer: Customer,\n    },');
  });

  it('creates the listing when the call has none', () => {
    const source = 'initSemantics({ infra });\n';
    expect(registerInInit(source, INIT, customer)).toContain('initSemantics({ infra, actors: { customer: Customer } });');
  });

  it('adds a page to the pages array', () => {
    const source = 'initSemantics({\n  pages: [Layout, HomePage],\n  infra,\n});\n';
    const page = { property: 'pages', entry: 'TasksPage', importName: 'TasksPage', file: '/project/semantics/pages/tasks.page.ts' } as const;
    expect(registerInInit(source, INIT, page)).toContain('pages: [Layout, HomePage, TasksPage],');
  });

  it('leaves an already listed declaration alone', () => {
    const source = "import { Customer } from './actors/customer.actor';\ninitSemantics({ actors: { customer: Customer } });\n";
    expect(registerInInit(source, INIT, customer)).toBe(source);
  });

  it('gives up on a call it does not recognise, rather than guess', () => {
    expect(registerInInit('initSemantics(options);\n', INIT, customer)).toBeUndefined();
  });

  it('imports relatively, without extension, as the corpora write it', () => {
    expect(specifierFrom(INIT, '/project/semantics/domains/ordering/views/orders.db.ts')).toBe('./domains/ordering/views/orders.db');
  });
});

describe('the extension an import of the project needs', () => {
  const projects: string[] = [];
  afterAll(() => projects.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

  function specifierIn(files: Readonly<Record<string, string>>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'import-extension-'));
    projects.push(root);
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(root, name), content);
    return specifierFrom(path.join(root, 'semantics/init.ts'), path.join(root, 'semantics/actors/customer.actor.ts'));
  }
  const moduleManifest = '{ "type": "module" }';
  const nodeNext = '{ "compilerOptions": { "module": "NodeNext" } }';

  // Node resolves no extension in an ES module, and `tsc` refuses the import with TS2307.
  it('writes `.js` in an ES module project that resolves as Node does, comments and inherited options included', () => {
    expect(specifierIn({ 'package.json': moduleManifest, 'tsconfig.json': nodeNext })).toBe('./actors/customer.actor.js');
    expect(specifierIn({ 'package.json': moduleManifest, 'tsconfig.base.json': '{ /* shared */ "compilerOptions": { "moduleResolution": "node16", "module": "node16" } }', 'tsconfig.json': '{ "extends": "./tsconfig.base.json" }' })).toBe('./actors/customer.actor.js');
  });

  it('writes none in a CommonJS project, nor in one a bundler resolves', () => {
    expect(specifierIn({ 'package.json': '{}', 'tsconfig.json': nodeNext })).toBe('./actors/customer.actor');
    expect(specifierIn({ 'package.json': moduleManifest, 'tsconfig.json': '{ "compilerOptions": { "module": "ESNext", "moduleResolution": "bundler" } }' })).toBe('./actors/customer.actor');
  });
});

describe('adding a table to an existing database view', () => {
  const VIEW = [
    "import { Systems, table } from '@semantic-cucumber/system';",
    '',
    'export type OrderRow = { id: string };',
    '',
    'class OrdersDb extends Systems.SqlDatabase.with({',
    "  name: 'db:orders',",
    '  tables: {',
    "    orders: table<OrderRow>('orders', { key: 'id' }),",
    '  },',
    '}) {}',
    '',
  ].join('\n');

  it('adds the table to the declared tables, and its row type before the class', () => {
    const updated = addTableToView(VIEW, 'order_lines');
    expect(updated).toContain("    orders: table<OrderRow>('orders', { key: 'id' }),\n    orderLines: table<OrderLinesRow>('order_lines'),\n  },");
    expect(updated).toContain('export type OrderLinesRow = Record<string, unknown>;\n\nclass OrdersDb');
  });

  it('declares the key of a table added when it is known', () => {
    expect(addTableToView(VIEW, 'order_lines', 'line_id')).toContain("orderLines: table<OrderLinesRow>('order_lines', { key: 'line_id' }),");
  });

  it('leaves a table already declared alone', () => {
    expect(addTableToView(VIEW, 'orders')).toBe(VIEW);
  });

  it('imports the factory when the view declared no table yet', () => {
    const empty = "import { Systems } from '@semantic-cucumber/system';\n\nclass AuditDb extends Systems.SqlDatabase.with({\n  name: 'db:audit',\n  tables: {},\n}) {}\n";

    const updated = addTableToView(empty, 'events');

    expect(updated).toContain("import { Systems, table } from '@semantic-cucumber/system';");
    expect(updated).toContain("tables: { events: table<EventsRow>('events') },");
  });

  it('adds a collection to a document view', () => {
    const view = "import { Systems } from '@semantic-cucumber/system';\n\nclass ProductsDb extends Systems.DocumentDatabase.with({\n  name: 'db:products',\n  collections: {},\n}) {}\n";

    const updated = addTableToView(view, 'products');

    expect(updated).toContain("import { Systems, collection } from '@semantic-cucumber/system';");
    expect(updated).toContain("collections: { products: collection<ProductsRow>('products') },");
  });
});

describe('telling whether init.ts lists a key already', () => {
  // A key written in double quotes let a second « order manager » through: two properties of one name, refused by TypeScript.
  it('knows a key whatever its quotes', () => {
    const init = 'initSemantics({ actors: { "order manager": OrderManager, customer: Customer } });\n';

    expect([isListed(init, 'actors', "'order manager'"), isListed(init, 'actors', 'customer'), isListed(init, 'actors', 'auditor')]).toEqual([true, true, false]);
  });
});
