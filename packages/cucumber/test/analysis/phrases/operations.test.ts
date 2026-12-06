import { describe, expect, it } from 'vitest';
import { readDeclarations } from '../../../src/analysis/declarations/step-declarations';
import {
  readOperations,
  readOperationBindings,
  resolveObservedOperation,
  buildApiInventory,
} from '../../../src/analysis/phrases/operations';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The corpus pattern: declarations, then the system that binds them. */
const SOURCE = `
const addAnAddress = Operation.command({
  description: 'Add an address to a customer',
  match: { method: 'POST', path: '/customers/me/addresses' },
  stub: 'customers-add-address',
});

const readACustomer = Operation.query({
  description: 'Read a customer',
  match: { method: 'GET', path: '/customers/:customerId' },
});

const searchACustomer = Operation.command({
  description: 'Search the customers by email',
  match: { method: 'GET', path: '/customers' },
});

export const profiles = Systems.ExternalAPI.create({
  name: 'customer-profiles',
  operations: {
    addAddress: addAnAddress,
    readCustomer: readACustomer,
    searchCustomer: searchACustomer,
  },
});
`;

describe('readOperations', () => {
  const operations = readOperations(SOURCE);

  it('reads a command and a query, with their route', () => {
    expect(operations).toEqual([
      { name: 'addAnAddress', description: 'Add an address to a customer', kind: 'command', route: { method: 'POST', path: '/customers/me/addresses' } },
      { name: 'readACustomer', description: 'Read a customer', kind: 'query', route: { method: 'GET', path: '/customers/:customerId' } },
      { name: 'searchACustomer', description: 'Search the customers by email', kind: 'command', route: { method: 'GET', path: '/customers' } },
    ]);
  });

  it('reads a description up to the quote that opened it, an apostrophe included', () => {
    const [operation] = readOperations(`const readAddress = Operation.query({ description: "Read a customer's default address", match: { method: 'GET', path: '/a' } });`);

    expect(operation?.description).toBe("Read a customer's default address");
  });

  it('ignores a declaration without a readable description', () => {
    expect(readOperations(`const x = Operation.command({ match: {} });`)).toEqual([]);
  });

  it('resolves a route declared through a constant (path: ME_PATH)', () => {
    const source = `
      const ME_PATH = '/customers/me';
      const readTheCaller = Operation.query({
        description: 'Read the caller',
        match: { method: 'GET', path: ME_PATH },
      });`;
    expect(readOperations(source)).toEqual([
      {
        name: 'readTheCaller',
        description: 'Read the caller',
        kind: 'query',
        route: { method: 'GET', path: '/customers/me' },
      },
    ]);
  });
});

describe('readOperationBindings', () => {
  it('ties the variable to the business name and each key to its constant', () => {
    expect(readOperationBindings(SOURCE)).toEqual([
      {
        variable: 'profiles',
        system: 'customer-profiles',
        view: 'customer-profiles',
        operations: {
          addAddress: 'addAnAddress',
          readCustomer: 'readACustomer',
          searchCustomer: 'searchACustomer',
        },
      },
    ]);
  });

  it('reads the shorthand { addAddress }', () => {
    const source = `export const customers = Systems.ExternalAPI.create({ name: 'customers', operations: { addAddress } });`;
    expect(readOperationBindings(source)[0]?.operations).toEqual({ addAddress: 'addAddress' });
  });

  it('reads the declaration whatever the order of its keys', () => {
    const source = `export const customers = Systems.ExternalAPI.create({ operations: { addAddress: addAnAddress }, name: 'customers' });`;
    expect(readOperationBindings(source)).toEqual([
      { variable: 'customers', system: 'customers', view: 'customers', operations: { addAddress: 'addAnAddress' } },
    ]);
  });

  it('does not take an operation keyed name for the system name', () => {
    const source = `export const customers = Systems.ExternalAPI.create({ operations: { name: readName }, name: 'customers' });`;
    expect(readOperationBindings(source)[0]).toMatchObject({ system: 'customers', operations: { name: 'readName' } });
  });

  // 032: a declared backend composes the canonical `backend:name`, while `view` keeps the bare name.
  it('composes backend:name when a backend is declared, and keeps the view apart', () => {
    const source = `
export const customerApi = Systems.ExternalAPI.create({ backend: 'customers', name: 'profiles', operations: { addAddress: addAnAddress } });
export const sessionApi = Systems.ExternalAPI.create({ name: 'sessions', backend: 'customers', operations: { readCustomer: readACustomer } });
`;
    expect(readOperationBindings(source)).toEqual([
      { variable: 'customerApi', system: 'customers:profiles', backend: 'customers', view: 'profiles', operations: { addAddress: 'addAnAddress' } },
      { variable: 'sessionApi', system: 'customers:sessions', backend: 'customers', view: 'sessions', operations: { readCustomer: 'readACustomer' } },
    ]);
  });

  it('reads a subclass declared with .with({ name, operations }), bound by Class.create()', () => {
    const source = `
class Mailbox extends Systems.Mailbox.with({
  name: 'mail:outbox',
  operations: { report: sendReceiptMail, orderShare: sendOrderShareMail },
}) {
  fails() { return this.driver; }
}
export const mailbox = Mailbox.create();
`;
    expect(readOperationBindings(source)).toEqual([
      { variable: 'mailbox', system: 'mail:outbox', view: 'mail:outbox', operations: { report: 'sendReceiptMail', orderShare: 'sendOrderShareMail' } },
    ]);
  });

  it('no longer reads a bare createOperations, which is not a system', () => {
    const source = `export const customers = createOperations({ name: 'customers' }, { addAddress: addAnAddress });`;
    expect(readOperationBindings(source)).toEqual([]);
  });
});

describe('resolveObservedOperation', () => {
  const operations = readOperations(SOURCE);
  const bindings = readOperationBindings(SOURCE);

  it('resolves an observed command down to its kind', () => {
    expect(resolveObservedOperation('profiles.addAddress', operations, bindings)).toEqual({
      system: 'customer-profiles',
      operation: 'addAddress',
      declaration: 'addAnAddress',
      description: 'Add an address to a customer',
      kind: 'command',
    });
  });

  it('resolves a query as such', () => {
    expect(resolveObservedOperation('profiles.readCustomer', operations, bindings)?.kind).toBe('query');
  });

  it('does not resolve a system slice — more than two segments', () => {
    expect(
      resolveObservedOperation('shippingDb.tables.shipment.created', operations, bindings),
    ).toBeUndefined();
  });

  it('does not resolve an unknown variable or key', () => {
    expect(resolveObservedOperation('carrier.findParcel', operations, bindings)).toBeUndefined();
    expect(resolveObservedOperation('profiles.unknown', operations, bindings)).toBeUndefined();
  });
});

describe('buildApiInventory', () => {
  const operations = readOperations(SOURCE);
  const bindings = readOperationBindings(SOURCE);

  it('groups endpoints by system, with their runtime key, kind and route', () => {
    expect(buildApiInventory(operations, bindings)).toEqual([
      {
        system: 'customer-profiles',
        view: 'customer-profiles',
        variable: 'profiles',
        family: 'partner',
        endpoints: [
          { key: 'customer-profiles:addAddress', operation: 'addAddress', description: 'Add an address to a customer', kind: 'command', method: 'POST', path: '/customers/me/addresses' },
          { key: 'customer-profiles:readCustomer', operation: 'readCustomer', description: 'Read a customer', kind: 'query', method: 'GET', path: '/customers/:customerId' },
          { key: 'customer-profiles:searchCustomer', operation: 'searchCustomer', description: 'Search the customers by email', kind: 'command', method: 'GET', path: '/customers' },
        ],
      },
    ]);
  });

  // 032: two views of one backend stay two entries, each carrying `backend`/`view` so the report groups them under `customers`.
  it('carries backend and view to group the views of a backend', () => {
    const source = `
const addAnAddress = Operation.command({ description: 'Add', match: { method: 'POST', path: '/a' } });
const readACustomer = Operation.query({ description: 'Read', match: { method: 'GET', path: '/s' } });
export const customerApi = Systems.ExternalAPI.create({ backend: 'customers', name: 'profiles', operations: { addAddress: addAnAddress } });
export const sessionApi = Systems.ExternalAPI.create({ backend: 'customers', name: 'sessions', operations: { readCustomer: readACustomer } });
`;
    const inventory = buildApiInventory(readOperations(source), readOperationBindings(source));
    expect(inventory.map((s) => ({ system: s.system, backend: s.backend, view: s.view }))).toEqual([
      { system: 'customers:profiles', backend: 'customers', view: 'profiles' },
      { system: 'customers:sessions', backend: 'customers', view: 'sessions' },
    ]);
    expect(inventory[0]?.endpoints[0]?.key).toBe('customers:profiles:addAddress');
  });
});

describe('capturing what a sentence observes', () => {
  const STEPS = `
Then.OperationRequested('an address is added for the customer {string}', profiles.addAddress, params('customerId'));
Then.SideEffect('no address is added', profiles.addAddress, none());
Then.SideEffect('a mail is sent to {string}', mailbox, (sent, address) => assertSent(sent, address));
Then.SideEffect('the session is closed', together('closure', a, b), within('20s'), (delta) => check(delta));
`;

  const declarations = (() => {
    const dir = mkdtempSync(join(tmpdir(), 'obs-'));
    const file = join(dir, 'steps.ts');
    writeFileSync(file, STEPS);
    return readDeclarations(file, dir);
  })();

  it('captures the operation identifier, Then.SideEffect included', () => {
    const observed = declarations.map((d) => d.observes);
    expect(observed).toEqual(['profiles.addAddress', 'profiles.addAddress', 'mailbox', undefined]);
  });

  it('resolves what is captured to an outbound command', () => {
    const operations = readOperations(SOURCE);
    const bindings = readOperationBindings(SOURCE);
    const writes = declarations
      .map((d) => (d.observes ? resolveObservedOperation(d.observes, operations, bindings) : undefined))
      .filter((r) => r?.kind === 'command');

    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatchObject({ system: 'customer-profiles', operation: 'addAddress', kind: 'command' });
  });
});

// The docs declare operations in place; the analysis read only constants, and left
// every dependency of such a system unresolved.
describe('operations declared in place, as the docs teach', () => {
  const source = `
export const stockLevels = Systems.ExternalAPI.create({
    backend: 'inventory',
    name: 'stock',
    operations: {
        readStockOfProducts: Operation.query({
            description: 'Read the stock of several products',
            match: { method: 'POST', path: '/stock/batch' },
        }),
        restock: Operation.command({ description: 'Restock a product, then announce it', match: { method: 'PUT', path: '/restocks/{sku}' } }),
    },
});`;

  it('binds each key of the map to its operation, never to a field of the match', () => {
    expect(readOperationBindings(source)).toEqual([
      {
        variable: 'stockLevels',
        system: 'inventory:stock',
        backend: 'inventory',
        view: 'stock',
        operations: { readStockOfProducts: 'stockLevels.readStockOfProducts', restock: 'stockLevels.restock' },
      },
    ]);
  });

  it('resolves a phrase on such an operation to its system and kind', () => {
    expect(resolveObservedOperation('stockLevels.readStockOfProducts', readOperations(source), readOperationBindings(source))).toEqual({
      system: 'inventory:stock',
      operation: 'readStockOfProducts',
      declaration: 'stockLevels.readStockOfProducts',
      description: 'Read the stock of several products',
      kind: 'query',
    });
    expect(readOperations(source).find((operation) => operation.name === 'stockLevels.restock')).toMatchObject({
      kind: 'command',
      route: { method: 'PUT', path: '/restocks/{sku}' },
    });
  });

  it('keeps two systems declaring the same key apart', () => {
    const two = `${source}
export const warehouse = Systems.ExternalAPI.create({
    name: 'warehouse',
    operations: { restock: Operation.query({ description: 'Read the restocks announced', match: { method: 'GET', path: '/restocks' } }) },
});`;

    expect(resolveObservedOperation('warehouse.restock', readOperations(two), readOperationBindings(two))?.kind).toBe('query');
    expect(resolveObservedOperation('stockLevels.restock', readOperations(two), readOperationBindings(two))?.kind).toBe('command');
  });
});
