import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { outsideTheInventory, readUseCaseProject, stepsFileOfTheDomain, stepsFilePlaying } from '../../../../../src/entry-points/cli/generate/use-case/use-case-project';
import { projectWith } from '../fixtures';
import { ORDER_PAGE, SHOP } from './shop';

describe('what a project offers a new use case', () => {
  it('offers the domains of features/ and those semantics/ already has', () => {
    const root = projectWith({ ...SHOP, 'semantics/domains/billing/use-cases.ts': '' });

    expect(readUseCaseProject(root).domains).toEqual(['billing', 'catalog', 'ordering']);
  });

  it('offers no domain when its features are not split into folders', () => {
    const { 'features/ordering/place-order.feature': _ordering, 'features/catalog/browse.feature': _catalog, 'semantics/domains/ordering/use-cases.ts': _useCases, ...flat } = SHOP;
    const root = projectWith({ ...flat, 'features/place-order.feature': 'Feature: Place an order\n' });

    expect(readUseCaseProject(root).domains).toEqual([]);
  });

  it('knows whether init.ts is there', () => {
    const { 'semantics/init.ts': _init, ...unstarted } = SHOP;

    expect(readUseCaseProject(projectWith(SHOP)).started).toBe(true);
    expect(readUseCaseProject(projectWith(unstarted)).started).toBe(false);
  });

  it('knows the use cases already declared, their file and their routes', () => {
    const root = projectWith(SHOP);

    expect(readUseCaseProject(root).useCases).toEqual([
      { name: 'listOrders', file: path.join(root, 'semantics/domains/ordering/use-cases.ts'), routes: ['GET /orders'] },
    ]);
  });

  it('reads the routes of the project inventory, its parameters written as a route declares them', () => {
    const root = projectWith(SHOP);

    expect(readUseCaseProject(root).routes).toEqual(['GET /orders', 'POST /orders', 'DELETE /orders/:id']);
  });

  it('has no routes when the project keeps no inventory', () => {
    const { 'openapi.json': _left, ...withoutInventory } = SHOP;
    const root = projectWith(withoutInventory);

    expect(readUseCaseProject(root).routes).toBeUndefined();
  });

  it('knows the events declared in a constant, and where', () => {
    const root = projectWith(SHOP);

    expect(readUseCaseProject(root).events).toEqual([
      { name: 'stockShortage', file: path.join(root, 'semantics/messages/inventory.ts'), id: 'StockShortage', topic: 'inventory', producer: 'inventory' },
    ]);
  });

  it('knows the factory an event names', () => {
    const root = projectWith({
      ...SHOP,
      'semantics/messages/carrier.ts': "import { Messages } from '@semantic-cucumber/cucumber';\n\nexport const pickupBooked = Messages.create({ topic: 'pickups', name: 'PickupBooked', factory: 'avro' });\n",
    });

    expect(readUseCaseProject(root).events).toContainEqual({ name: 'pickupBooked', file: path.join(root, 'semantics/messages/carrier.ts'), id: 'PickupBooked', topic: 'pickups', producer: 'carrier', factory: 'avro' });
  });

  it('knows the message formats the channels declare', () => {
    const root = projectWith({ ...SHOP, 'semantics/channels.ts': "import { back } from '@semantic-cucumber/system';\n\nback({ baseUrl: '' }).withBus({ messageFactories: { avro: () => '', json: () => '' } });\n" });

    expect(readUseCaseProject(root).factories).toEqual([
      { name: 'avro', written: "avro: () => ''", file: path.join(root, 'semantics/channels.ts'), line: 3 },
      { name: 'json', written: "json: () => ''", file: path.join(root, 'semantics/channels.ts'), line: 3 },
    ]);
  });

  it('knows the actors init.ts lists, as the phrases name them', () => {
    const root = projectWith(SHOP);

    expect(readUseCaseProject(root).actors).toEqual(['customer', 'merchandiser']);
  });

  // A visitor of the library has no class in the project: counted by its class, the tutorial's visitor made it « no actor ».
  it('knows an anonymous actor, which has no class of its own', () => {
    const init = "import { Actors, initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ actors: { visitor: Actors.Anonymous } });\n";
    const root = projectWith({ ...SHOP, 'semantics/init.ts': init });

    expect(readUseCaseProject(root).actors).toEqual(['visitor']);
  });

  it('finds the steps file that already plays use cases of a domain, by what it imports', () => {
    const steps = "import { When } from '@semantic-cucumber/cucumber';\n\nimport { listOrders } from '../semantics/domains/ordering/use-cases';\n\nWhen.ActorPerforms('{customer} lists the orders', ({ customer }) => customer.performs(listOrders));\n";
    const root = projectWith({ ...SHOP, 'steps/ordering.steps.ts': steps });

    expect(stepsFilePlaying(root, ['listOrders'])).toBe(path.join(root, 'steps/ordering.steps.ts'));
    expect(stepsFilePlaying(root, ['reorderStock'])).toBeUndefined();
    expect(stepsFilePlaying(root, [])).toBeUndefined();
  });

  it('prefers the steps file that plays the most use cases of the domain', () => {
    const importing = (names: string) => `import { When } from '@semantic-cucumber/cucumber';\n\nimport { ${names} } from '../semantics/domains/ordering/use-cases';\n`;
    const root = projectWith({ ...SHOP, 'steps/housekeeping.steps.ts': importing('listOrders'), 'steps/ordering.steps.ts': importing('cancelOrder, listOrders') });

    expect(stepsFilePlaying(root, ['listOrders', 'cancelOrder'])).toBe(path.join(root, 'steps/ordering.steps.ts'));
  });

  it('names the steps file of the domain a new use case is declared in', () => {
    const steps = "import { When } from '@semantic-cucumber/cucumber';\n\nimport { listOrders } from '../semantics/domains/ordering/use-cases';\n";
    const root = projectWith({ ...SHOP, 'steps/ordering.steps.ts': steps });
    const useCasesFile = path.join(root, 'semantics/domains/ordering/use-cases.ts');

    expect(stepsFileOfTheDomain(root, path.join(root, 'semantics'), useCasesFile, [{ name: 'listOrders', file: useCasesFile }])).toBe(path.join(root, 'steps/ordering.steps.ts'));
  });

  it('names no steps file for a use case declared outside a domain, where every use case of the project sits together', () => {
    const steps = "import { When } from '@semantic-cucumber/cucumber';\n\nimport { browseCatalog } from '../semantics/use-cases';\n";
    const root = projectWith({ 'semantics/use-cases.ts': "export const browseCatalog = {};\n", 'steps/catalog.steps.ts': steps });
    const useCasesFile = path.join(root, 'semantics/use-cases.ts');

    expect(stepsFileOfTheDomain(root, path.join(root, 'semantics'), useCasesFile, [{ name: 'browseCatalog', file: useCasesFile }])).toBeUndefined();
  });
});

describe('the pages a project offers a use case played on the screen', () => {
  it('knows each page that has a route, its constant and its file, and no layout', () => {
    const root = projectWith({ ...SHOP, 'semantics/pages/order.page.ts': ORDER_PAGE });

    expect(readUseCaseProject(root).pages).toEqual([{ name: 'OrderPage', route: '/orders/:orderId', file: path.join(root, 'semantics/pages/order.page.ts') }]);
  });

  // init now declares the pages of refusal of every front: offered, /unauthorized became the screen of a use case.
  it('offers no page a refusal lands on, a use case opening its content first', () => {
    const refusal = "import { PageRole, UI } from '@semantic-cucumber/cucumber';\n\nexport const UnauthorizedPage = UI.page({\n  route: '/unauthorized',\n  role: PageRole.UNAUTHENTICATED,\n  description: 'Unauthorized',\n  elements: {},\n});\n";
    const root = projectWith({ ...SHOP, 'semantics/pages/unauthorized.page.ts': refusal });

    expect(readUseCaseProject(root).pages).toEqual([]);
    expect(readUseCaseProject(root).onScreen).toBe(true);
  });

  it('knows none in a project that declares no page', () => {
    expect(readUseCaseProject(projectWith(SHOP)).pages).toEqual([]);
  });
});

// A route given by --route or typed at the prompt is never chosen from the inventory: a typo would send calls nowhere.
describe('a route outside the inventory', () => {
  const routes = ['GET /orders', 'POST /orders', 'DELETE /orders/:id', 'POST /orders/:id/archive', 'GET /products/:sku'];

  it('is told with the routes of the inventory closest to it, of its method', () => {
    expect(outsideTheInventory('POST /order/:id/archive', routes)).toEqual(['POST /orders/:id/archive', 'POST /orders']);
  });

  it('is nothing to tell when the inventory has it, whatever its params are named', () => {
    expect(outsideTheInventory('DELETE /orders/:orderId', routes)).toBeUndefined();
  });

  it('is nothing to tell in a project without an inventory', () => {
    expect(outsideTheInventory('POST /anything', undefined)).toBeUndefined();
  });
});
