import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cucumberSuite } from './project-templates';
import { RAISED_AND_TORN_DOWN, SCENARIO_TIMEOUT_MS, ScratchRuns, TAGGED_FEATURE, freePort, run, semanticCucumber, upOf } from './run-environment-project';
import type { ProjectFiles, ScratchProject } from './scratch-project';

const runs = new ScratchRuns();
const servers: http.Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
  await runs.removeAll();
});

interface ScenarioPlayed {
  readonly scenario: string;
  readonly undeclaredTables?: readonly { readonly table: string }[];
}

function runFileOf(project: ScratchProject, reports = 'reports'): readonly ScenarioPlayed[] {
  return (JSON.parse(project.read(`${reports}/semantic-exec.json`)) as { readonly runs: readonly ScenarioPlayed[] }).runs;
}

// A shop that answers in the process of its suite, and whose database is an engine of the suite's own: neither a port
// nor a container. Each order writes in two tables no view declares, and its answer holds two values under a name.
const SHOP: ProjectFiles = {
  'semantics/shop.ts': `import { type Row } from '@semantic-cucumber/system';
import { Adapters } from '@semantic-cucumber/system/adapters';

const rows: Record<string, number> = { order_history: 0, audit_log: 0 };

export const memory = Adapters.sqlEngine({
  name: 'memory',
  schemes: ['memory'],
  dialect: Adapters.dialects.mysql,
  client: () => ({
    async query(sql: string): Promise<Row[]> {
      if (sql.includes('information_schema.TABLES')) return Object.keys(rows).map((table_name) => ({ table_name }));
      if (sql.includes('information_schema')) return [{ column_name: 'id' }];
      const count = rows[/FROM \`(\\w+)\`/.exec(sql)?.[1] ?? ''] ?? 0;
      return [{ n: count, h: count }];
    },
    async close(): Promise<void> {},
  }),
});

export async function answer(): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  for (const table of Object.keys(rows)) rows[table] = (rows[table] ?? 0) + 1;
  return { status: 201, headers: {}, body: { voucherCode: 'WINTER-1', searchToken: 'page-2' } };
}
`,
  'semantics/init.ts': `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';
import { answer, memory } from './shop.ts';

initSemantics({ actors: { customer: Actors.Anonymous }, infra: back({ send: answer, extraEngines: [memory] }).withDatabase({ url: 'memory://shop' }) });
`,
  'steps/checkout.steps.ts': `import { Then, UseCases, When } from '@semantic-cucumber/cucumber';

const placeOrder = UseCases.create({ description: 'Place an order', http: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: (http) => http.call() } });
When.ActorPerforms('the {actor} checks out', ({ actor }) => actor.performs(placeOrder));
Then.HttpStatus('the {actor} is answered {int}');
`,
  'features/ordering/place-order.feature': `Feature: Check out

  Scenario: The cart is checked out
    When the customer checks out
    Then the customer is answered 201
`,
};

describe('root and reports in semantic-cucumber.json', () => {
  it(
    'are the suite run plays and the folder it writes in, without an option',
    async () => {
      const { 'package.json': manifest, ...suite } = cucumberSuite();
      const below = Object.fromEntries(Object.entries(suite).map(([file, content]) => [`checkout/${file}`, content]));
      const project = runs.project({ root: 'checkout', reports: 'nightly' }, { ...below, 'package.json': manifest!, 'features/ordering/place-order.feature': 'Feature: Another suite\n' });

      const outcome = await semanticCucumber(project, ['run', '--no-serve', '--port', String(await freePort())]);

      expect(outcome.exitCode).toBe(0);
      expect(runFileOf(project, 'nightly').map(({ scenario }) => scenario)).toEqual(['A customer places an order for an item in stock']);
      expect(project.has('reports')).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('stacks and defaultStack in semantic-cucumber.json', () => {
  it(
    'give the stack played without --stack, and the scenarios it plays',
    async () => {
      const project = runs.project(
        { env: RAISED_AND_TORN_DOWN, stacks: { full: { vars: { DB: 'mysql' } }, quick: { vars: { DB: 'sqlite' }, tags: '@smoke' } }, defaultStack: 'quick' },
        { 'features/smoke/smoke.feature': TAGGED_FEATURE },
      );

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(0);
      expect(upOf(project)).toMatchObject({ stack: 'quick', db: 'sqlite' });
      expect(runFileOf(project).map(({ scenario }) => scenario)).toEqual(['A customer places a second order for an item in stock']);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('mocks in semantic-cucumber.json, handed to the application', () => {
  it(
    'set the variable of each mounted backend to where the application reaches it, on the shared mock server or on its own',
    async () => {
      const project = runs.project({
        env: RAISED_AND_TORN_DOWN,
        mocks: {
          seenByApp: 'http://mocks:8080',
          mountPoints: {
            catalog: { at: '/catalog', overrides: 'GREETING' },
            carrier: { at: 'http://localhost:9091', seenByApp: 'http://carrier:8080', overrides: 'DB' },
          },
        },
      });

      await run(project);

      expect(upOf(project)).toMatchObject({ greeting: 'http://mocks:8080/catalog', db: 'http://carrier:8080' });
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('mocks.mountPoints in semantic-cucumber.json, for the suite', () => {
  /** A mock server that keeps what the suite asks of it, in the language of WireMock's administration. */
  async function mockServer(): Promise<{ readonly address: string; readonly placed: { readonly request?: Readonly<Record<string, unknown>> }[] }> {
    const placed: { request?: Record<string, unknown> }[] = [];
    const server = http.createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        if (request.method === 'POST' && request.url === '/__admin/mappings') placed.push(JSON.parse(body) as (typeof placed)[number]);
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ id: `mapping-${placed.length}`, requests: [], mappings: [] }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, placed };
  }

  const MOCKED: ProjectFiles = {
    ...SHOP,
    'semantics/init.ts': `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';
import { answer } from './shop.ts';

initSemantics({ actors: { customer: Actors.Anonymous }, infra: back({ send: answer }).withExternalApis({ mockUrl: process.env['MOCKS']! }) });
`,
    'steps/catalog.steps.ts': `import { Given } from '@semantic-cucumber/cucumber';
import { Operation, Systems } from '@semantic-cucumber/system';

const catalog = Systems.ExternalApi.create({
  backend: 'catalog',
  name: 'products',
  operations: { listProducts: Operation.query({ description: 'List the products', match: { method: 'GET', path: '/products' } }) },
});
Given.Fact('the catalog is stocked').applyIn(catalog.listProducts, (products) => products.succeedsWith(200, []));
`,
    'features/ordering/place-order.feature': `Feature: Check out

  Scenario: The cart is checked out
    Given the catalog is stocked
    When the customer checks out
    Then the customer is answered 201
`,
  };

  it(
    'places the mocks of a backend under the path its mount point is at, and at the root without one',
    async () => {
      const { address, placed } = await mockServer();
      await run(runs.project({}, MOCKED), [], { MOCKS: address });
      const atTheRoot = JSON.stringify(placed.splice(0));
      await run(runs.project({ mocks: { mountPoints: { catalog: { at: '/catalog-api' } } } }, MOCKED), [], { MOCKS: address });
      const mounted = JSON.stringify(placed);

      expect(atTheRoot).toContain('/products');
      expect(atTheRoot).not.toContain('/catalog-api');
      expect(mounted).toContain('/catalog-api/products');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('ways in semantic-cucumber.json', () => {
  const TWO_WAYS: ProjectFiles = {
    'semantics/init.ts': "import { Actors, initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: { customer: Actors.Anonymous } });\n",
    'steps/cart.steps.ts': "import { When } from '@semantic-cucumber/cucumber';\n\nWhen.ActorPerforms('the {actor} opens the cart', 'by its address', () => {}).via('by the menu', () => {});\n",
    'features/ordering/place-order.feature': `Feature: Cart

  Scenario: An empty cart is opened
    When the customer opens the cart

  Scenario: A full cart is opened
    When the customer opens the cart
`,
  };

  it.each([
    { ways: 'coverage', played: 3 },
    { ways: 'exhaustive', played: 4 },
  ])(
    'plays $played times two scenarios that open the cart in one of two ways, under $ways',
    async ({ ways, played }) => {
      const project = runs.project({ ways }, TWO_WAYS);

      await run(project);

      expect(runFileOf(project)).toHaveLength(played);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('watchUndeclared in semantic-cucumber.json', () => {
  it.each<{ readonly what: string; readonly watchUndeclared: object; readonly moved: readonly string[] | undefined }>([
    { what: 'every table no view declares, without it', watchUndeclared: {}, moved: ['audit_log', 'order_history'] },
    { what: 'those ignore does not name', watchUndeclared: { ignore: ['audit_*'] }, moved: ['order_history'] },
    { what: 'none once tables is false', watchUndeclared: { tables: false }, moved: undefined },
  ])(
    'tells the tables an order wrote: $what',
    async ({ watchUndeclared, moved }) => {
      const project = runs.project({ watchUndeclared }, SHOP);

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(0);
      expect(runFileOf(project)[0]?.undeclaredTables?.map(({ table }) => table).sort()).toEqual(moved);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('secrets in semantic-cucumber.json', () => {
  it(
    'masks in what a run writes the names mask adds, and shows those show takes back',
    async () => {
      const without = runs.project({}, SHOP);
      const declared = runs.project({ secrets: { mask: ['voucherCode'], show: ['searchToken'] } }, SHOP);

      await run(without);
      await run(declared);

      for (const file of ['reports/semantic-exec.json', 'reports/semantic-report.html']) {
        expect(without.read(file)).toContain('WINTER-1');
        expect(without.read(file)).not.toContain('page-2');
        expect(declared.read(file)).not.toContain('WINTER-1');
        expect(declared.read(file)).toContain('page-2');
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('sequenceTrace in semantic-cucumber.json', () => {
  it(
    'is the file the application is told to write its calls in, emptied before the environment starts',
    async () => {
      const project = runs.project(
        { env: { up: 'node env/traced-up.mjs' }, sequenceTrace: 'reports/calls.ndjson' },
        {
          'reports/calls.ndjson': '{"former":"run"}\n',
          'env/traced-up.mjs': "import fs from 'node:fs';\n\nfs.writeFileSync('told.json', JSON.stringify({ file: process.env.SEMANTIC_CUCUMBER_TRACE_FILE, former: fs.existsSync('reports/calls.ndjson') }));\n",
        },
      );

      await run(project);

      expect(JSON.parse(fs.readFileSync(path.join(project.root, 'told.json'), 'utf8'))).toEqual({ file: 'reports/calls.ndjson', former: false });
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('what a run could not observe', () => {
  // Built by a step, a view comes after the library opened those it knows.
  const LATE_VIEW: ProjectFiles = {
    'semantics/shop.ts': SHOP['semantics/shop.ts']!,
    'semantics/init.ts': SHOP['semantics/init.ts']!,
    'steps/late.steps.ts': `import { Given } from '@semantic-cucumber/cucumber';
import { Systems, table } from '@semantic-cucumber/system';

Given('the shop opens its archive', () => {
  Systems.SqlDatabase.create({ name: 'db:archive', tables: { orders: table<{ id: string }>('orders', { key: 'id' }) } });
});
`,
    'features/archive.feature': 'Feature: Archive\n\n  Scenario: The archive opens\n    Given the shop opens its archive\n\n  Scenario: The archive opens again\n    Given the shop opens its archive\n',
  };

  it(
    'is kept once by scenario in its run file, and said at its end',
    async () => {
      const project = runs.project({}, LATE_VIEW);

      const outcome = await run(project);

      const archives = (JSON.parse(project.read('reports/semantic-exec.json')) as { readonly runs: readonly { readonly scenario: string; readonly unobserved?: unknown }[] }).runs.filter(({ scenario }) => scenario.startsWith('The archive'));
      expect(archives.map(({ unobserved }) => unobserved)).toEqual([[{ reason: 'viewBuiltLate', system: 'db:archive' }], [{ reason: 'viewBuiltLate', system: 'db:archive' }]]);
      expect(`${outcome.stdout}${outcome.stderr}`).toContain('1 view was built once the run had started');
    },
    SCENARIO_TIMEOUT_MS,
  );
});
