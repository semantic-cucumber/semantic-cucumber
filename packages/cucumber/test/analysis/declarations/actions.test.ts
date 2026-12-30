import { describe, expect, it } from 'vitest';
import {
  actionPerformedIn,
  domainOfPath,
  readActions,
} from '../../../src/analysis/declarations/actions';
import { readDeclarationSites } from '../../../src/analysis/declarations/declaration-sites';
import { readEvents } from '../../../src/analysis/declarations/events';
import { execParametersOf } from '../../../src/analysis/declarations/exec-parameters';
import { readActorProperties } from '../../../src/analysis/declarations/actor-properties';

describe('readActorProperties', () => {
  it('ties a fact’s constant to its name', () => {
    const read = readActorProperties(`
      const notCompleted = new ActorProperty('inscription non terminée', {
        establish: (actor) => actor.markIncomplete(),
      });
    `);

    expect(read).toEqual({ declarations: [{ name: 'notCompleted', label: 'inscription non terminée' }], unread: [] });
  });

  it('follows the name of a fact to its constant', () => {
    const read = readActorProperties(`
const PROPERTIES = { restricted: 'unconfirmed email' } as const;
const restricted = new ActorProperty(PROPERTIES.restricted, { establish: () => {} });
`);

    expect(read.declarations).toEqual([{ name: 'restricted', label: 'unconfirmed email' }]);
  });

  it('follows it past generics that hold a function', () => {
    const read = readActorProperties(`
const speaks = new ActorProperty<Customer, { format: () => string; zone: string }>('a language', { establish: () => {} });
`);

    expect(read.declarations).toEqual([{ name: 'speaks', label: 'a language' }]);
  });

  it('refuses a name a function computes, with its file and line', () => {
    const read = readActorProperties(
      `\nconst x = new ActorProperty(nameOf('x'), { establish: () => {} });`,
      { file: 'semantics/facts.ts', relative: 'semantics/facts.ts' },
    );

    expect(read.declarations).toEqual([]);
    expect(read.unread).toEqual([{ file: 'semantics/facts.ts', line: 2, expression: "nameOf('x')", cause: 'call' }]);
  });
});

describe('readActions', () => {
  it('reads the description', () => {
    expect(
      readActions(`
const openSession = UseCases.create({
    description: 'Open a shipment',
    http: { route: { method: 'POST', path: '/v1/shipments/new' }, access: 'authenticated', exec: async (http, { order }: { order: Order }) => http.call({ body: order }) },
});
`),
    ).toEqual([
      {
        name: 'openSession',
        description: 'Open a shipment',
        routes: [{ method: 'POST', path: '/v1/shipments/new' }],
        access: 'authenticated',
      },
    ]);
  });

  it.each([
    ['its result alone', '<Order>'],
    ['its result and its input, over lines', '<\n  Order,\n  { sku: string; quantity?: number }\n>'],
    ['nested types and an arrow', '<Map<string, Array<Order>>, { onSold: () => void }>'],
    ['a chevron in quotes', "<Order, { operator: '>' }>"],
  ])('reads a use case whose call types %s', (_, types) => {
    const source = `export const buy = UseCases.create${types}({
  description: 'Buy a product',
  http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.post('/orders', { sku }) },
});
`;

    expect(readActions(source)).toMatchObject([{ name: 'buy', description: 'Buy a product', routes: [{ method: 'POST', path: '/orders' }] }]);
    expect(execParametersOf(source, 'buy')?.own).toEqual({ taken: true, required: ['sku'] });
    expect(readDeclarationSites('use-cases.ts', source).useCases).toEqual([{ name: 'buy', file: 'use-cases.ts', line: 0 }]);
  });

  it('gives an event declared in a use case whose call is typed the name of that use case', () => {
    const source = `const settle = UseCases.create<void, Paid>({ description: 'Settle', message: Messages.create({ topic: 'paid', name: 'order.paid' }) });`;

    expect(readActions(source)).toMatchObject([{ name: 'settle', message: 'settle' }]);
    expect(readEvents(source).map((event) => event.name)).toEqual(['settle']);
  });

  it("keeps two descriptions apart that share their words up to an apostrophe", () => {
    const actions = readActions(`
const readCustomer = UseCases.create({ description: "Read a customer's account", http: { route: { method: 'GET', path: '/customers/:id' }, access: 'authenticated', exec: () => 1 } });
const readDefaultAddress = UseCases.create({ description: "Read a customer's default address", http: { route: { method: 'GET', path: '/delivery-addresses/:email' }, access: 'authenticated', exec: () => 1 } });
`);

    expect(actions.map((action) => action.description)).toEqual(["Read a customer's account", "Read a customer's default address"]);
  });

  it('reads every trigger of a use case several endpoints serve: its name, route, access and shape', () => {
    const [listOrders] = readActions(`
const listOrders = UseCases.create({
    description: 'List the orders',
    http: {
      v1: { route: { method: 'GET', path: '/v1/orders' }, access: 'authenticated', exec: (http) => http.call() },
      v2: {
        exec: (http, { page }: { page: number }) => http.call({ query: \`?page=\${page}\` }),
        access: 'public',
        route: { path: "/v2/orders/:id", method: "get" },
      },
    },
});
`);

    expect(listOrders?.triggers).toEqual([
      { name: 'v1', routes: [{ method: 'GET', path: '/v1/orders' }], access: 'authenticated' },
      { name: 'v2', routes: [{ method: 'GET', path: '/v2/orders/:id' }], access: 'public' },
    ]);
    expect(listOrders?.routes).toEqual([
      { method: 'GET', path: '/v1/orders' },
      { method: 'GET', path: '/v2/orders/:id' },
    ]);
    expect(listOrders?.access).toBeUndefined();
  });

  it('gives a use case of several triggers the access they share', () => {
    const [placeOrder] = readActions(`
const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: () => 1 },
    legacy: { route: { method: 'POST', path: '/api/orders' }, access: 'authenticated', exec: () => 1 },
  },
});
`);

    expect(placeOrder?.access).toBe('authenticated');
    expect(placeOrder?.triggers?.map((trigger) => trigger.name)).toEqual(['current', 'legacy']);
  });

  it('gives a use case of one endpoint no triggers', () => {
    const [readOrder] = readActions(`const readOrder = UseCases.create({ description: 'Read an order', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: () => 1 } });`);

    expect(readOrder?.triggers).toBeUndefined();
  });

  it('reads the access an action declares, and only an access the library knows', () => {
    const actions = readActions(`
const signIn = UseCases.create({ description: 'Sign in', http: { route: { method: 'POST', path: '/sessions' }, access: 'login', exec: () => 1 } });
const browse = UseCases.create({ description: 'Browse', http: { route: { method: 'GET', path: '/products' }, access: "public", exec: () => 1 } });
const order = UseCases.create({ description: 'Order', http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: () => 1 } });
const odd = UseCases.create({ description: 'Odd', http: { route: { method: 'GET', path: '/odd' }, access: 'private', exec: () => 1 } });
`);

    expect(actions.map((action) => [action.description, action.access, action.accessProblem?.cause])).toEqual([
      ['Sign in', 'login', undefined],
      ['Browse', 'public', undefined],
      ['Order', 'authenticated', undefined],
      ['Odd', undefined, 'unknown'],
    ]);
  });

  // An action reached over HTTP says who may call it; nothing written meant "protected", which nobody decided.
  it('names an HTTP action that declares no access, at its line', () => {
    const [plain] = readActions(`import { UseCases } from '@semantic-cucumber/cucumber';

const plain = UseCases.create({ description: 'Plain', http: { route: { method: 'GET', path: '/plain' }, exec: () => 1 } });
`);

    expect(plain?.accessProblem).toEqual({ line: 3, cause: 'missing' });
  });

  it('reads an access through a constant, and refuses one a function computes', () => {
    const [shared, computed] = readActions(`const PUBLIC = 'public';
const shared = UseCases.create({ description: 'Shared', http: { route: { method: 'GET', path: '/shared' }, access: PUBLIC, exec: () => 1 } });
const computed = UseCases.create({ description: 'Computed', http: { route: { method: 'GET', path: '/computed' }, access: accessOf('computed'), exec: () => 1 } });
`);

    expect(shared?.access).toBe('public');
    expect(computed?.accessProblem).toEqual({ line: 3, expression: "accessOf('computed')", cause: 'call' });
  });

  it("reads the use case's own access, not one its exec passes before it", () => {
    const [share] = readActions(`const share = UseCases.create({ description: 'Share', http: { route: { method: 'POST', path: '/shares' }, exec: (http) => http.call({ body: { access: 'reader' } }), access: 'authenticated' } });`);

    expect(share?.access).toBe('authenticated');
  });

  it('reads an access written first in its entry', () => {
    const [browse] = readActions(`const browse = UseCases.create({ description: 'Browse', http: { access: 'public', route: { method: 'GET', path: '/products' }, exec: () => 1 } });`);

    expect([browse?.access, browse?.accessProblem]).toEqual(['public', undefined]);
  });

  it("reads the use case's own description, not one its entry holds before it", () => {
    const [create] = readActions(
      `const create = UseCases.create({ http: { route: { method: 'POST', path: '/products' }, access: 'public', exec: (http) => http.call({ body: { description: 'A red mug' } }) }, description: 'Create a product' });`,
    );

    expect(create?.description).toBe('Create a product');
  });

  it('reads the entry after a comment at the end of the line before it', () => {
    const [browse] = readActions(`
const browse = UseCases.create({
    description: 'Browse', // the catalog
    http: { route: { method: 'GET', path: '/products' }, access: 'public', exec: () => 1 },
});
`);

    expect([browse?.access, browse?.shapeProblem]).toEqual(['public', undefined]);
  });

  // A computed description is ignored rather than guessed.
  it('ignores a description that is not a literal', () => {
    expect(readActions(`const x = UseCases.create({ description: nom(), http: { route: { method: 'GET', path: '/x' }, access: 'public', exec: () => 1 } });`)).toEqual([]);
    expect(readActions(`const x = UseCases.create({ description: 'Create ' + NAME, http: { route: { method: 'GET', path: '/x' }, access: 'public', exec: () => 1 } });`)).toEqual([]);
  });

  it('reads a description written as a constant literal', () => {
    const [read] = readActions(`const x = UseCases.create({ description: 'Browse' as const, http: { route: { method: 'GET', path: '/x' }, access: 'public', exec: () => 1 } });`);

    expect(read?.description).toBe('Browse');
  });

  it('is not fooled by a brace inside a string', () => {
    const read = readActions(`
const x = UseCases.create({
    description: 'Envoyer { le } rapport',
    http: { route: { method: 'POST', path: '/reports' }, access: 'public', exec: () => 1 },
});
`);

    expect(read[0]?.description).toBe('Envoyer { le } rapport');
  });

  // An apostrophe in a comment (« l'effet ») used to be taken for the start of a string and broke brace balancing.
  it('is not thrown off by an apostrophe in a comment', () => {
    const read = readActions(`
const x = UseCases.create({
    description: 'Envoyer le rapport',
    http: { route: { method: 'POST', path: '/reports' }, access: 'public', exec: (http, { adresse }: { adresse: string }) => Boolean(adresse) },
});
`);

    expect(read[0]?.description).toBe('Envoyer le rapport');
  });

  it('reads several actions of the same file', () => {
    const read = readActions(`
const a = UseCases.create({ description: 'A', http: { route: { method: 'GET', path: '/a' }, access: 'public', exec: () => 1 } });
const b = UseCases.create({ description: 'B', http: { route: { method: 'GET', path: '/b' }, access: 'public', exec: () => 2 } });
`);

    expect(read.map((action) => action.description)).toEqual(['A', 'B']);
  });

  it('reads two use cases that share a route, each with its own description', () => {
    const read = readActions(`
const rename = UseCases.create({ description: 'Rename an order', http: { route: { method: 'PATCH', path: '/orders/:id' }, access: 'authenticated', exec: () => 1 } });
const archive = UseCases.create({ description: 'Archive an order', http: { route: { method: 'PATCH', path: '/orders/:id' }, access: 'authenticated', exec: () => 2 } });
`);

    expect(read.map((useCase) => [useCase.description, useCase.routes])).toEqual([
      ['Rename an order', [{ method: 'PATCH', path: '/orders/:id' }]],
      ['Archive an order', [{ method: 'PATCH', path: '/orders/:id' }]],
    ]);
  });

});

describe('readActions — the domain is the folder', () => {
  it('gives an action the domain of its folder', () => {
    const read = readActions(
      `const sendNotification = UseCases.create({ description: 'Send', http: { route: { method: 'POST', path: '/v1/notif' }, access: 'authenticated', exec: () => 1 } });`,
      'notifications',
    );

    expect(read).toEqual([
      { name: 'sendNotification', description: 'Send', access: 'authenticated', routes: [{ method: 'POST', path: '/v1/notif' }], domain: 'notifications' },
    ]);
  });

  it('leaves an action outside a domains/ folder without a domain', () => {
    expect(readActions(`const x = UseCases.create({ description: 'X', http: { route: { method: 'GET', path: '/v1/x' }, access: 'authenticated', exec: () => 1 } });`)[0]?.domain).toBeUndefined();
  });
});

describe('domainOfPath', () => {
  it('reads the segment after domains/', () => {
    expect(domainOfPath('test/integration/semantics/domains/notifications/actions.ts')).toBe('notifications');
  });

  it('says nothing outside a domains/ folder', () => {
    expect(domainOfPath('test/integration/steps/actions/order.actions.ts')).toBeUndefined();
  });

  // On Windows the action was filed under no domain while its scenarios were under theirs.
  it('reads the domain of a Windows path too', () => {
    expect(domainOfPath('C:\\Users\\shop\\semantics\\domains\\ordering\\use-cases.ts')).toBe('ordering');
  });
});

describe('actionPerformedIn', () => {
  // The analysis looks into a callback body as little as possible: it finds a call, it does not understand the code.
  it('spots the action performed', () => {
    expect(
      actionPerformedIn(`(actor, order) => actor.performs(openShipment, order)`),
    ).toBe('openShipment');
  });

  it('says nothing when no action is performed', () => {
    expect(actionPerformedIn(`(actor, route) => callApi('GET', route)`)).toBeUndefined();
  });

  // Access through the group would need resolving the local name to its constant: saying nothing beats guessing.
  it('does not yet recognise access through the group', () => {
    expect(actionPerformedIn(`(actor) => actor.shipments.openSession.exec()`)).toBeUndefined();
  });
});

describe('readActions — an action and how it is triggered', () => {
  it('reads an action triggered over HTTP: its description, route and access', () => {
    expect(
      readActions(
        `
const readOrder = UseCases.create({
  description: 'Read an order',
  http: {
    route: { method: 'GET', path: '/orders/:id' },
    access: 'authenticated',
    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
  },
});
`,
        'order',
      ),
    ).toEqual([
      {
        name: 'readOrder',
        description: 'Read an order',
        routes: [{ method: 'GET', path: '/orders/:id' }],
        domain: 'order',
        access: 'authenticated',
      },
    ]);
  });

  it('names an action nothing triggers, at its line', () => {
    const [ping] = readActions(`import { UseCases } from '@semantic-cucumber/cucumber';

const ping = UseCases.create({ description: 'Ping' });
`);

    expect(ping?.shapeProblem).toEqual({ line: 3, cause: 'noEntry' });
    expect(ping?.accessProblem).toBeUndefined();
  });

  it('names a route that does not say its method or its path, at its line', () => {
    const [readOrder, placeOrder] = readActions(`const readOrder = UseCases.create({
  description: 'Read an order',
  http: { route: { path: '/orders/:id' }, access: 'public', exec: () => 1 },
});
const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    current: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: () => 1 },
    legacy: { route: { method: 'POST' }, access: 'public', exec: () => 1 },
  },
});
`);

    expect(readOrder?.shapeProblem).toEqual({ line: 1, cause: 'routeIncomplete' });
    expect(placeOrder?.shapeProblem).toEqual({ line: 5, cause: 'routeIncomplete' });
    expect(placeOrder?.triggers?.map((trigger) => trigger.name)).toEqual(['current']);
  });

  it('keeps asking who may call an HTTP section', () => {
    const [readOrder] = readActions(`const readOrder = UseCases.create({
  description: 'Read an order',
  http: { route: { method: 'GET', path: '/orders/:id' }, exec: () => 1 },
});
`);

    expect(readOrder?.accessProblem).toEqual({ line: 1, cause: 'missing' });
  });
});

describe('readActions — an action a message triggers', () => {
  it('reads the event its message entry names, and asks it no access', () => {
    const [notify] = readActions(`const notifyOrderConfirmed = UseCases.create({
  description: 'Tell the customer their order is confirmed',
  message: orderConfirmed,
});`);

    expect(notify).toEqual({ name: 'notifyOrderConfirmed', description: 'Tell the customer their order is confirmed', routes: [], message: 'orderConfirmed' });
  });

  it('reads an event declared in the entry itself as the action’s own', () => {
    const [notify] = readActions(`const notifyShortage = UseCases.create({
  description: 'Warn of a stock shortage',
  message: Messages.create<Shortage>({ topic: 'inventory', name: 'StockShortage' }),
});`);

    expect(notify?.message).toBe('notifyShortage');
    expect(notify?.shapeProblem).toBeUndefined();
  });

  it('reads both entries of an action a request and a message trigger', () => {
    const [placeOrder] = readActions(`const placeOrder = UseCases.create({
  description: 'Place an order',
  http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http) => http.call() },
  message: orderRequested,
});`);

    expect([placeOrder?.routes, placeOrder?.access, placeOrder?.message]).toEqual([[{ method: 'POST', path: '/orders' }], 'authenticated', 'orderRequested']);
  });
});

describe('what a use case needs passed', () => {
  const declared = (entry: string) => `export const placeOrder = UseCases.create({\n  description: 'Place an order',\n  ${entry},\n});\n`;
  const ofRoute = (parameters: string) => declared(`http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (${parameters}) => http.call() }`);
  const needing = (parameters: string) => execParametersOf(ofRoute(parameters), 'placeOrder')?.own;

  it('reads each key the input of its exec needs, leaving out those it can do without', () => {
    expect(execParametersOf(ofRoute('http, { sku, quantity, gift = false }: { sku: string; quantity: number; gift?: boolean; key?: string }'), 'placeOrder')).toEqual({
      own: { taken: true, required: ['sku', 'quantity'] },
      byTrigger: new Map(),
    });
  });

  it('reads the keys of an input its exec does not destructure', () => {
    expect(needing('http, line: { sku: string, quantity?: number }')).toEqual({ taken: true, required: ['sku'] });
    expect(needing('http, _input: { readonly id: string }')).toEqual({ taken: true, required: ['id'] });
  });

  it('takes no input when its exec receives none', () => {
    expect(needing('http')).toEqual({ taken: false });
    expect(needing('')).toEqual({ taken: false });
  });

  it('still takes an input it can do without every key of, or the whole of: the call passes it', () => {
    expect(needing('http, { page = 1 }: { page?: number }')).toEqual({ taken: true, required: [] });
    expect(needing('http, input?: { sku: string }')).toEqual({ taken: true, required: [] });
  });

  it('reads them by trigger when several endpoints serve it', () => {
    const source = declared("http: {\n    current: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: (http, { sku, tags }: { sku: string; tags: Map<string, number> }) => http.call() },\n    legacy: { route: { method: 'POST', path: '/v1/orders' }, access: 'public', exec: (http) => http.call() },\n  }");

    expect(execParametersOf(source, 'placeOrder')).toEqual({
      byTrigger: new Map([
        ['current', { taken: true, required: ['sku', 'tags'] }],
        ['legacy', { taken: false }],
      ]),
    });
  });

  it('reads those of a use case of the screen, whose exec starts with the actor', () => {
    const source = declared("ui: { access: 'authenticated', exec: (actor, { orderId }: { orderId: string }) => actor.open(OrderPage, { orderId }) }");

    expect(execParametersOf(source, 'placeOrder')?.own).toEqual({ taken: true, required: ['orderId'] });
  });

  it('reads through what the type of a key holds: a callback, a union in brackets, an object, a text with a colon', () => {
    expect(needing('http, { notify, id }: { notify: (order: Order) => void; id: string }')?.required).toEqual(['notify', 'id']);
    expect(needing('http, input: { now: () => Date; ids: (string | number)[]; address: { street: string; city?: string }; id: string }')?.required).toEqual(['now', 'ids', 'address', 'id']);
    expect(needing("http, input: { mode: 'a: b' | 'c;d'; id: string }")?.required).toEqual(['mode', 'id']);
    expect(needing('http, input: {\n    sku: string\n    quantity?: number\n  }')?.required).toEqual(['sku']);
  });

  it('says an input is taken and reads none of its keys, rather than half of them, when its type is written elsewhere', () => {
    expect(needing('http, { sku }: Line')).toEqual({ taken: true });
    expect(needing('http, line: CartLine')).toEqual({ taken: true });
    expect(needing('http, input: { [key: string]: string }')).toEqual({ taken: true });
  });

  it('takes no input when its exec says the input is void', () => {
    expect(needing('http, _input: void')).toEqual({ taken: false });
  });

  it('reads nothing of an exec it cannot find the parameters of, as one written in parentheses', () => {
    expect(execParametersOf(declared("http: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: ((http, { sku }: { sku: string }) => http.call({ body: { sku } })) }"), 'placeOrder')).toEqual({ byTrigger: new Map() });
  });

  it('reads nothing of a use case the source does not declare', () => {
    expect(execParametersOf(ofRoute('http'), 'another')).toBeUndefined();
  });
});
