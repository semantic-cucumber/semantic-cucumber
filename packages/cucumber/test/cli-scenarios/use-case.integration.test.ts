import { afterEach, describe, expect, it } from 'vitest';
import { CUSTOMER_ACTOR, INVENTORY_EVENTS, MERCHANDISER_ACTOR, OPEN_API, ORDERING_USE_CASES, SHOP_INIT } from '../entry-points/cli/generate/use-case/shop';
import { CliTerminal } from './cli-terminal';
import { everythingPrinted } from './processes';
import { cucumberDryRun, typecheck } from './project-checks';
import { emptyProject } from './project-templates';
import { ScratchProject, type ProjectFiles } from './scratch-project';
import { semanticCucumber } from './semantic-cucumber';

const SCENARIO_TIMEOUT_MS = 180_000;
const ORDERING_FILE = 'semantics/domains/ordering/use-cases.ts';
const YELLOW = 3;
const CYAN = 6;

function shop(): ProjectFiles {
  return {
    ...emptyProject(),
    'openapi.json': OPEN_API,
    'features/ordering/place-order.feature': 'Feature: Place an order\n',
    'features/catalog/browse.feature': 'Feature: Browse the catalog\n',
    'semantics/init.ts': SHOP_INIT,
    'semantics/actors/customer.actor.ts': CUSTOMER_ACTOR,
    'semantics/actors/merchandiser.actor.ts': MERCHANDISER_ACTOR,
    'semantics/domains/ordering/use-cases.ts': ORDERING_USE_CASES,
    'semantics/messages/inventory.ts': INVENTORY_EVENTS,
  };
}

const SHOP_INIT_WITH_FACTORIES = `import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';
import { Merchandiser } from './actors/merchandiser.actor';

const stampTypeAtRoot = (eventName: string, payload: unknown) => ({ ...(payload as object), type: eventName });

const infra = back({ baseUrl: 'http://localhost:3000' }).withBus({
  url: 'kafka://localhost:9092',
  messageFactories: { json: (messageName, payload) => ({ type: messageName, payload }), inventory: stampTypeAtRoot },
});

initSemantics({
  infra,
  actors: { customer: Customer, merchandiser: Merchandiser },
});
`;

async function askedFactoryOfNewEvent(terminal: CliTerminal): Promise<void> {
  await terminal.answer('What does the use case do', 'Reorder the missing stock');
  await terminal.answer('Its name', '');
  await terminal.choose('Which domain', 'catalog');
  await terminal.choose('What triggers it', 'a message received');
  await terminal.choose('Which message', 'a new message…');
  await terminal.choose('Which service publishes it', 'inventory');
  await terminal.choose('Its topic', 'inventory');
  await terminal.answer('Its name on the wire', 'StockLow');
  await terminal.answer('Its constant', '');
  await terminal.waitFor('Which factory builds its message');
}

describe('generate use-case, in a project on TypeScript 7', () => {
  // Its `typescript` exports a version and no parser: what `generate` writes with must be its own.
  it('writes the use case and its import', async () => {
    const project = ScratchProject.create('typescript-7', shop(), { typescript: { version: '7.1.2', main: 'version.cjs' } });
    try {
      project.write('node_modules/typescript/version.cjs', "module.exports = { version: '7.1.2' };\n");

      const outcome = await semanticCucumber(project, 'generate', 'use-case', '--description', 'Cancel an order', '--route', 'DELETE /orders/{id}', '--access', 'authenticated', '--domain', 'ordering');

      expect(outcome.exitCode, everythingPrinted(outcome)).toBe(0);
      expect(project.read(ORDERING_FILE)).toContain('Cancel an order');
    } finally {
      project.remove();
    }
  }, SCENARIO_TIMEOUT_MS);
});

describe('generate use-case, in a terminal', () => {
  let project: ScratchProject | undefined;
  let terminal: CliTerminal | undefined;

  afterEach(async () => {
    await terminal?.close();
    project?.remove();
  });

  it('declares a use case on a route of the inventory, named after its description, and says what is left to write', async () => {
    project = ScratchProject.create('use-case-http', shop());
    terminal = await CliTerminal.start(project, 'generate', 'use-case');

    await terminal.answer('What does the use case do', 'Place an order');
    await terminal.answer('Its name', '');
    await terminal.choose('Which domain', 'ordering');
    await terminal.choose('What triggers it', 'an HTTP call');
    await terminal.waitFor('GET ● listOrders');
    expect(await terminal.lineOf('/orders/')).toBe('/orders/');
    await terminal.browse('Which route', 'POST');
    await terminal.choose('Who may call it', 'authenticated');

    expect(await terminal.exitCode()).toBe(0);
    const useCases = project.read(ORDERING_FILE);
    expect(useCases).toContain('export const listOrders');
    expect(useCases).toContain('export const placeOrder = UseCases.create({');
    expect(useCases).toContain("route: { method: 'POST', path: '/orders' },");
    expect(useCases).toContain('exec: (http) => http.call(),');
    const screen = await terminal.screen();
    expect(screen).toContain('actor.performs(placeOrder)');
    expect(screen).not.toContain('@use-case:');
  }, SCENARIO_TIMEOUT_MS);

  it('refuses the name of a use case the project has, and takes the one typed instead', async () => {
    project = ScratchProject.create('use-case-taken', shop());
    terminal = await CliTerminal.start(project, 'generate', 'use-case');

    await terminal.answer('What does the use case do', 'List the orders');
    await terminal.waitFor('listOrders');
    await terminal.pressKey('Enter');
    await terminal.waitFor('already a use case');
    await terminal.retype('Its name', 'listAllOrders');
    await terminal.choose('Which domain', 'ordering');
    await terminal.choose('What triggers it', 'an HTTP call');
    await terminal.browse('Which route', 'GET');
    await terminal.choose('Who may call it', 'authenticated');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read(ORDERING_FILE)).toContain('export const listAllOrders = UseCases.create({');
  }, SCENARIO_TIMEOUT_MS);

  it('declares a use case an event triggers, in a new domain', async () => {
    project = ScratchProject.create('use-case-event', shop());
    terminal = await CliTerminal.start(project, 'generate', 'use-case');

    await terminal.answer('What does the use case do', 'Reorder the missing stock');
    await terminal.answer('Its name', '');
    await terminal.choose('Which domain', 'a new domain');
    await terminal.answer('The new domain', 'purchasing');
    await terminal.choose('What triggers it', 'a message received');
    await terminal.choose('Which message', 'stockShortage');

    expect(await terminal.exitCode()).toBe(0);
    const useCases = project.read('semantics/domains/purchasing/use-cases.ts');
    expect(useCases).toContain('message: stockShortage,');
    expect(await terminal.screen()).toContain('incoming.deliver(stockShortage, payload)');
    await terminal.waitFor('@use-case:reorderMissingStock');
    await terminal.waitFor('Declare a factory in semantics/init.ts');
  }, SCENARIO_TIMEOUT_MS);

  it('creates the event that triggers it, in the file of the service that publishes it', async () => {
    project = ScratchProject.create('use-case-new-event', shop());
    terminal = await CliTerminal.start(project, 'generate', 'use-case');

    await terminal.answer('What does the use case do', 'Reorder the missing stock');
    await terminal.answer('Its name', '');
    await terminal.choose('Which domain', 'catalog');
    await terminal.choose('What triggers it', 'a message received');
    await terminal.waitFor('── inventory');
    await terminal.choose('Which message', 'a new message…');
    await terminal.choose('Which service publishes it', 'inventory');
    await terminal.choose('Its topic', 'inventory');
    await terminal.answer('Its name on the wire', 'StockLow');
    await terminal.answer('Its constant', '');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/messages/inventory.ts')).toContain("export const stockLow = Messages.create<StockLow>({ topic: 'inventory', name: 'StockLow' });");
    expect(project.read('semantics/domains/catalog/use-cases.ts')).toContain('message: stockLow,');
    await terminal.waitFor('its type StockLow, empty in semantics/messages/inventory.ts');
  }, SCENARIO_TIMEOUT_MS);

  it('opens the factories on the one named after the service, each shown with its declaration and the function it names', async () => {
    project = ScratchProject.create('use-case-factories', { ...shop(), 'semantics/init.ts': SHOP_INIT_WITH_FACTORIES });
    terminal = await CliTerminal.start(project, 'generate', 'use-case');

    await askedFactoryOfNewEvent(terminal);

    expect(await terminal.lineOf('❯')).toContain('inventory (recommended)');
    expect(await terminal.screen()).toContain('inventory: stampTypeAtRoot');
    expect(await terminal.screen()).toContain('const stampTypeAtRoot = (eventName: string, payload: unknown) => ({ ...(payload as object), type: eventName });');

    await terminal.pressKey('Up');
    expect(await terminal.lineOf('❯')).toContain('json');
    expect(await terminal.screen()).toContain('json: (messageName, payload) => ({ type: messageName, payload })');
    expect(await terminal.screen()).not.toContain('inventory: stampTypeAtRoot');

    await terminal.pressKey('Down');
    await terminal.accept('Which factory builds its message');

    expect(await terminal.exitCode()).toBe(0);
    expect(project.read('semantics/messages/inventory.ts')).toContain("export const stockLow = Messages.create<StockLow>({ topic: 'inventory', name: 'StockLow', factory: 'inventory' });");
    expect(await terminal.screen()).not.toContain('no message factory is declared');
  }, SCENARIO_TIMEOUT_MS);

  it('paints the next step and the warning of a missing factory, in a terminal that shows colours', async () => {
    project = ScratchProject.create('use-case-colours', shop());
    terminal = await CliTerminal.startInColour(project, 'generate', 'use-case');

    await terminal.answer('What does the use case do', 'Reorder the missing stock');
    await terminal.answer('Its name', '');
    await terminal.choose('Which domain', 'catalog');
    await terminal.choose('What triggers it', 'a message received');
    await terminal.choose('Which message', 'stockShortage');

    expect(await terminal.exitCode()).toBe(0);
    expect(await terminal.colourOf('➜ Next step')).toBe(CYAN);
    expect(await terminal.colourOf('⚠ Before playing it')).toBe(YELLOW);
    expect(await terminal.colourOf('Declare a factory in')).toBe('default');
  }, SCENARIO_TIMEOUT_MS);

  it('closes each menu on a line, so its end shows', async () => {
    project = ScratchProject.create('use-case-menu-end', shop());
    terminal = await CliTerminal.start(project, 'generate', 'use-case');

    await terminal.answer('What does the use case do', 'Place an order');
    await terminal.answer('Its name', '');
    await terminal.waitFor('Which domain');

    const screen = (await terminal.screen()).split('\n');
    const last = screen.findIndex((line) => line.includes('a new domain'));
    expect(screen[last + 1]).toMatch(/^\s*─{4,}/);
  }, SCENARIO_TIMEOUT_MS);

  it('produces use cases that compile, and a suite Cucumber loads', async () => {
    project = ScratchProject.create('use-case-compiles', shop());
    terminal = await CliTerminal.start(project, 'generate', 'use-case');
    await terminal.answer('What does the use case do', 'Place an order');
    await terminal.answer('Its name', '');
    await terminal.choose('Which domain', 'ordering');
    await terminal.choose('What triggers it', 'an HTTP call');
    await terminal.browse('Which route', 'POST');
    await terminal.choose('Who may call it', 'authenticated');
    await terminal.exitCode();

    const compiled = await typecheck(project);
    expect(compiled.stdout + compiled.stderr).toBe('');
    expect(compiled.exitCode).toBe(0);

    const loaded = await cucumberDryRun(project, ['semantics/**/*.ts']);
    expect(loaded.stderr).toBe('');
    expect(loaded.exitCode).toBe(0);
  }, SCENARIO_TIMEOUT_MS);
});

describe('generate use-case, outside a terminal', () => {
  let project: ScratchProject | undefined;

  afterEach(() => project?.remove());

  it('declares the use case its options describe, named after its description', async () => {
    project = ScratchProject.create('use-case-options', shop());

    const outcome = await semanticCucumber(
      project, 'generate', 'use-case', '--description', 'Place an order', '--domain', 'ordering', '--route', 'POST /orders', '--access', 'authenticated',
    );

    expect(outcome.exitCode).toBe(0);
    expect(project.read(ORDERING_FILE)).toContain('export const placeOrder = UseCases.create({');
    expect(outcome.stdout).toContain('actor.performs(placeOrder)');
    expect(outcome.stdout).not.toContain('@use-case:');
  }, SCENARIO_TIMEOUT_MS);

  it('answers to usecase as well', async () => {
    project = ScratchProject.create('use-case-alias', shop());

    const outcome = await semanticCucumber(
      project, 'generate', 'usecase', '--description', 'Reorder the missing stock', '--domain', 'catalog', '--message', 'stockShortage',
    );

    expect(outcome.exitCode).toBe(0);
    expect(project.read('semantics/domains/catalog/use-cases.ts')).toContain('message: stockShortage,');
  }, SCENARIO_TIMEOUT_MS);

  it('refuses without a description, names the option, and writes nothing', async () => {
    project = ScratchProject.create('use-case-missing', shop());
    const before = project.contents();

    const outcome = await semanticCucumber(project, 'generate', 'use-case', '--domain', 'ordering', '--route', 'POST /orders', '--access', 'authenticated');

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('--description');
    expect(project.contents()).toEqual(before);
  }, SCENARIO_TIMEOUT_MS);

  it('refuses a name the project already has, saying where', async () => {
    project = ScratchProject.create('use-case-taken-option', shop());
    const before = project.contents();

    const outcome = await semanticCucumber(
      project, 'generate', 'use-case', '--description', 'List the orders', '--domain', 'ordering', '--route', 'GET /orders', '--access', 'authenticated',
    );

    expect(outcome.exitCode).toBe(2);
    expect(everythingPrinted(outcome)).toContain('listOrders');
    expect(everythingPrinted(outcome)).toContain(ORDERING_FILE);
    expect(project.contents()).toEqual(before);
  }, SCENARIO_TIMEOUT_MS);

  it('writes nothing with --dry-run, and shows what it would write', async () => {
    project = ScratchProject.create('use-case-dry', shop());
    const before = project.contents();

    const outcome = await semanticCucumber(
      project, 'generate', 'use-case', '--description', 'Place an order', '--domain', 'ordering', '--route', 'POST /orders', '--access', 'authenticated', '--dry-run',
    );

    expect(outcome.exitCode).toBe(0);
    expect(outcome.stdout).toContain('placeOrder');
    expect(project.contents()).toEqual(before);
  }, SCENARIO_TIMEOUT_MS);
});
