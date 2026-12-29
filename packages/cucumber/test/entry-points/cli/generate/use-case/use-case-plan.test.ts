import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSemanticsLayout } from '../../../../../src/authoring/templates/layout';
import type { GenerationPlan } from '../../../../../src/authoring/planning/plan';
import { planUseCase, type UseCaseAnswers } from '../../../../../src/entry-points/cli/generate/use-case/use-case-plan';
import { readUseCaseProject } from '../../../../../src/entry-points/cli/generate/use-case/use-case-project';
import { projectWith } from '../fixtures';
import { CUSTOMER_ACTOR, INVENTORY_EVENTS, MERCHANDISER_ACTOR, ORDER_PAGE, ORDERING_USE_CASES, SHOP, SHOP_INIT } from './shop';

const PLACE_ORDER: UseCaseAnswers = {
  description: 'Place an order',
  name: 'placeOrder',
  domain: 'ordering',
  trigger: { kind: 'http', route: 'POST /orders', access: 'authenticated' },
};

const ON_ORDER_PAGE = { kind: 'ui', page: 'OrderPage', route: '/orders/:orderId', access: 'authenticated' } as const;

function planned(files: Readonly<Record<string, string>>, answers: UseCaseAnswers): { root: string; plan: GenerationPlan } {
  const root = projectWith(files);
  return { root, plan: planUseCase(answers, readUseCaseProject(root), readSemanticsLayout(root)) };
}

function written(plan: GenerationPlan, root: string, file: string): string | undefined {
  return plan.writes.find((write) => write.file === path.join(root, file))?.content;
}

const SUITE_WITHOUT_USE_CASES = {
  'package.json': '{ "name": "shop-tests" }\n',
  'semantics/init.ts': SHOP_INIT,
  'semantics/actors/customer.actor.ts': CUSTOMER_ACTOR,
  'semantics/actors/merchandiser.actor.ts': MERCHANDISER_ACTOR,
};

describe('a use case triggered over HTTP', () => {
  it('starts the use cases file of its domain, the actors that play it left out of it: any actor may try a route', () => {
    const { root, plan } = planned(SUITE_WITHOUT_USE_CASES, PLACE_ORDER);

    expect(written(plan, root, 'semantics/domains/ordering/use-cases.ts')).toBe(
      [
        "import { UseCases } from '@semantic-cucumber/cucumber';",
        '',
        'export const placeOrder = UseCases.create({',
        "  description: 'Place an order',",
        '  http: {',
        "    route: { method: 'POST', path: '/orders' },",
        "    access: 'authenticated',",
        '    exec: (http) => http.call(),',
        '  },',
        '});',
        '',
      ].join('\n'),
    );
    expect(plan.writes.find((write) => write.file.endsWith('use-cases.ts'))?.created).toBe(true);
  });

  // The suite's own style is in init.ts: a first use case written otherwise has to be reformatted by hand.
  it('writes the first use case of a suite in the indentation and the quotes of its init.ts', () => {
    const initInItsOwnStyle = SHOP_INIT.replace(/^  /gm, '    ').replace(/'/g, '"');
    const { root, plan } = planned({ ...SUITE_WITHOUT_USE_CASES, 'semantics/init.ts': initInItsOwnStyle }, PLACE_ORDER);

    expect(written(plan, root, 'semantics/domains/ordering/use-cases.ts')).toContain(
      ['export const placeOrder = UseCases.create({', '    description: "Place an order",', '    http: {', '        route: { method: "POST", path: "/orders" },'].join('\n'),
    );
  });

  it('completes the file its domain has, in its style, without importing twice', () => {
    const { root, plan } = planned(SHOP, PLACE_ORDER);

    const content = written(plan, root, 'semantics/domains/ordering/use-cases.ts') ?? '';
    expect(content.startsWith(ORDERING_USE_CASES)).toBe(true);
    expect(content.match(/import \{ UseCases \}/g)).toHaveLength(1);
    expect(content).toContain(
      [
        'export const placeOrder = UseCases.create({',
        "    description: 'Place an order',",
        '    http: {',
        "        route: { method: 'POST', path: '/orders' },",
        "        access: 'authenticated',",
        '',
        '        exec: (http) => http.call(),',
        '    },',
        '});',
      ].join('\n'),
    );
  });

  it('receives the parameters of its route as the keys of its input', () => {
    const { root, plan } = planned(SUITE_WITHOUT_USE_CASES, { ...PLACE_ORDER, name: 'cancelOrder', trigger: { ...PLACE_ORDER.trigger, route: 'DELETE /orders/:id' } as UseCaseAnswers['trigger'] });

    expect(written(plan, root, 'semantics/domains/ordering/use-cases.ts')).toContain('exec: (http, { id }: { id: string }) => http.call({ params: { id } }),');
  });

});

describe('a use case of a project its features do not split into domains', () => {
  it('goes in the use cases file of the project, beside the actors', () => {
    const { root, plan } = planned(SUITE_WITHOUT_USE_CASES, { ...PLACE_ORDER, domain: undefined });

    const content = written(plan, root, 'semantics/use-cases.ts') ?? '';
    expect(content).toContain("import { UseCases } from '@semantic-cucumber/cucumber';");
    expect(content).toContain('export const placeOrder = UseCases.create({');
  });
});

describe('a use case in a project that has no init.ts yet', () => {
  it('starts init.ts, and declares no actor in it', () => {
    const { root, plan } = planned({ 'package.json': '{ "name": "shop-tests" }\n' }, {
      ...PLACE_ORDER,
      domain: undefined,
      init: { infra: 'back', baseUrl: 'http://localhost:3000' },
    });

    expect(written(plan, root, 'semantics/init.ts')).toContain('back(');
    expect(written(plan, root, 'semantics/actors/customer.actor.ts')).toBeUndefined();
    expect(plan.manual).toEqual([]);
  });

  it('starts init.ts for a use case an event starts', () => {
    const { root, plan } = planned({ 'package.json': '{ "name": "shop-tests" }\n', 'semantics/messages/inventory.ts': INVENTORY_EVENTS }, {
      description: 'Reorder the missing stock',
      name: 'reorderStock',
      trigger: { kind: 'event', event: 'stockShortage' },
      init: { infra: 'back', baseUrl: 'http://localhost:3000' },
    });

    expect(written(plan, root, 'semantics/init.ts')).toContain('back(');
  });
});

describe('a use case triggered by an event it creates', () => {
  const REORDER = { description: 'Reorder the missing stock', name: 'reorderStock', domain: 'catalog' } as const;

  it('declares the event in the file of its producer, its payload type to complete, and names it', () => {
    const { root, plan } = planned(SHOP, { ...REORDER, trigger: { kind: 'event', event: 'stockLow', newEvent: { producer: 'inventory', topic: 'inventory', id: 'StockLow', name: 'stockLow' } } });

    const events = written(plan, root, 'semantics/messages/inventory.ts') ?? '';
    expect(events.startsWith(INVENTORY_EVENTS)).toBe(true);
    expect(events).toContain("export interface StockLow {}\n\nexport const stockLow = Messages.create<StockLow>({ topic: 'inventory', name: 'StockLow' });\n");
    const useCases = written(plan, root, 'semantics/domains/catalog/use-cases.ts') ?? '';
    expect(useCases).toContain("import { stockLow } from '../../messages/inventory';");
    expect(useCases).toContain('message: stockLow,');
  });

  it('starts the file of a new producer, with its format when one is chosen', () => {
    const { root, plan } = planned(SHOP, { ...REORDER, trigger: { kind: 'event', event: 'pickupBooked', newEvent: { producer: 'carrier', topic: 'pickups', id: 'PickupBooked', name: 'pickupBooked', factory: 'avro' } } });

    expect(written(plan, root, 'semantics/messages/carrier.ts')).toBe(
      [
        "import { Messages } from '@semantic-cucumber/cucumber';",
        '',
        'export interface PickupBooked {}',
        '',
        "export const pickupBooked = Messages.create<PickupBooked>({ topic: 'pickups', name: 'PickupBooked', factory: 'avro' });",
        '',
      ].join('\n'),
    );
  });

  it('keeps a payload type the file already declares', () => {
    const { root, plan } = planned(SHOP, { ...REORDER, trigger: { kind: 'event', event: 'stockBack', newEvent: { producer: 'inventory', topic: 'inventory', id: 'StockShortage2', name: 'stockBack' } } });

    expect(written(plan, root, 'semantics/messages/inventory.ts')).toContain('export interface StockShortage2 {}');
    const reused = planned(SHOP, { ...REORDER, trigger: { kind: 'event', event: 'stockBack', newEvent: { producer: 'inventory', topic: 'inventory2', id: 'StockShortage', name: 'stockBack' } } });
    expect(written(reused.plan, reused.root, 'semantics/messages/inventory.ts')?.match(/interface StockShortage\b/g)).toHaveLength(1);
  });
});

describe('a use case triggered by an event', () => {
  it('names the event it receives, imported from where it is declared, with no actor', () => {
    const { root, plan } = planned(SHOP, { description: 'Reorder the missing stock', name: 'reorderStock', domain: 'catalog', trigger: { kind: 'event', event: 'stockShortage' } });

    const content = written(plan, root, 'semantics/domains/catalog/use-cases.ts') ?? '';
    expect(content).toContain("import { stockShortage } from '../../messages/inventory';");
    expect(content).toContain(
      ['export const reorderStock = UseCases.create({', "    description: 'Reorder the missing stock',", '    message: stockShortage,', '});'].join('\n'),
    );
    expect(content).not.toContain('Customer');
  });
});

describe('a use case played on the screen', () => {
  it('opens its page first in exec, importing the page, the actors that play it left out of it: any actor may try a screen', () => {
    const { root, plan } = planned(
      { ...SUITE_WITHOUT_USE_CASES, 'semantics/pages/order.page.ts': ORDER_PAGE },
      { description: 'Cancel an order', name: 'cancelOrder', domain: 'ordering', trigger: { ...ON_ORDER_PAGE } },
    );

    expect(written(plan, root, 'semantics/domains/ordering/use-cases.ts')).toBe(
      [
        "import { UseCases } from '@semantic-cucumber/cucumber';",
        '',
        "import { OrderPage } from '../../pages/order.page';",
        '',
        'export const cancelOrder = UseCases.create({',
        "  description: 'Cancel an order',",
        '  ui: {',
        "    access: 'authenticated',",
        '    exec: async (actor, { orderId }: { orderId: string }) => {',
        '      await actor.open(OrderPage, { orderId });',
        '    },',
        '  },',
        '});',
        '',
      ].join('\n'),
    );
  });

});
