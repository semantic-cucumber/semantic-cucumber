import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diskSources } from '../../../src/analysis/sources/project-sources';
import { analysedProject } from '../../../src/entry-points/lsp/workspace/analysed-project';
import type { EditorProject } from '../../../src/entry-points/lsp/workspace/editor-project';
/** A file of the project, its path under the root. */
export interface FixtureFile {
  readonly path: string;
  readonly text: string;
}

/** A small project shaped like a real semantic-cucumber corpus, taken over from the plugin's tests. */
export const SOURCES: FixtureFile[] = [
  {
    path: 'semantics/actors.ts',
    text: `
      import { Actors } from '@semantic-cucumber/cucumber';
      export class Customer extends Actors.Human {}
      export class Merchandiser extends Actors.Human {}
    `,
  },
  {
    path: 'semantics/init.ts',
    text: `
      import { initSemantics } from '@semantic-cucumber/cucumber';
      import { Customer, Merchandiser } from './actors';
      initSemantics({ actors: { customer: Customer, merchandiser: Merchandiser, 'guest customer': GuestCustomer } });
    `,
  },
  {
    path: 'semantics/domains/order/use-cases.ts',
    text: `
      import { UseCases } from '@semantic-cucumber/cucumber';

      export const listOrders = UseCases.create({
        description: 'List the orders',
        http: {
          route: { method: 'GET', path: '/v1/orders' },
          access: 'authenticated',
          exec: (http) => http.call(),
        },
      });
      export const deleteOrder = UseCases.create({
        description: 'Delete an order',
        http: {
          route: { v1: { method: 'DELETE', path: '/v1/orders/:id' }, v2: { method: 'DELETE', path: '/v2/orders/:id' } },
          access: 'authenticated',
          exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
        },
      });
      export const archiveOrder = UseCases.create({
        description: 'Archive an order',
        http: {
          route: { current: { method: 'POST', path: '/v2/orders/archive' }, legacy: { path: '/v1/archive', method: 'POST' } },
          access: 'authenticated',
          exec: (http) => http.call(),
        },
      });
      export const closeEveryOngoing = UseCases.create({
        description: 'Close every ongoing shipment of a customer',
        http: {
          route: { method: 'POST', path: '/v1/shipments/close' },
          access: 'authenticated',
          exec: (http, _input: { customerId: string }) => http.call(),
        },
      });
    `,
  },
  {
    path: 'semantics/domains/order/views/order.db.ts',
    text: `
      import { Systems, table } from '@semantic-cucumber/system';
      class BaseOrderDb extends Systems.SqlDatabase.with({ name: 'db:order', tables: { order: table('order', { key: 'id' }) } }) {}
      export class OrderDb extends BaseOrderDb {}
      export const orderDb = OrderDb.create();
    `,
  },
  {
    path: 'semantics/systems/customers.ts',
    text: `
      import { Systems } from '@semantic-cucumber/system';
      export const customers = Systems.ExternalApi.create({ backend: 'customers', name: 'profiles', operations: { addAddress } });
    `,
  },
  {
    path: 'semantics/domains/order/views/liveOrders.ts',
    text: `
      import { JournalObservable } from '@semantic-cucumber/system';
      class LiveOrders extends JournalObservable<string> {}
      export const liveOrders = new LiveOrders();
      export const notASystem = new Map();
    `,
  },
  {
    path: 'steps/state.steps.ts',
    text: `
      import { Given, Then } from '@semantic-cucumber/cucumber';
      Then.SideEffect('the order {id:string} is archived', orderDb.tables.order.updated);
      Then.State('no order is left', orderDb, () => {});
      Given.Fact('customers adds the address', customers.addAddress, () => {});
      Given.Fact('a shared order exists').applyIn(orderDb, () => {}).applyIn(liveOrders, () => {});
      Then.OperationRequested('the address is added', addAddress);
      Given.ResourceInScope('a session {sessionId:resource} on order {orderId:scope}').applyIn(orderDb, (db, { sessionId, orderId }) => db.seed(sessionId, orderId));
      Given.ResourceInScope("a closed session {sessionId:resource} for the customer's account", "the customer's account").applyIn(orderDb, (db, { sessionId }) => db.seed(sessionId));
      Given.ResourceInScope('the following orders exist for another account', 'another account').applyIn(orderDb, async (db, { table }) => {
        await db.insert(table);
        return table.hashes().map((row) => row.orderId);
      });
      Given.ResourceInScope('the following warehouses exist for another account', 'another account').applyIn(orderDb, async (db, { table }) => idsOf(table));
    `,
  },
  {
    path: 'steps/legacy.steps.ts',
    text: `
      import { Given } from '@cucumber/cucumber';
      Given('the clock is frozen', () => {});
    `,
  },
  {
    path: 'steps/order.steps.ts',
    text: `
      import { When, Then } from '@semantic-cucumber/cucumber';
      When.ActorPerforms('(a ){actor} lists the orders', ({ actor }) => actor.performs(listOrders));
      When.ActorPerforms('(a ){actor} deletes the order {id:string}', ({ actor, id }) => actor.performs(deleteOrder, { id }));
      When.ActorPerforms('(a ){who:actor} closes every ongoing shipment of a customer', ({ who }) => who.performs(closeEveryOngoing, { customerId: 'x' }))
        .via('cron');
      Then.HttpStatus('the {actor} receives {int}');
    `,
  },
];

export const FEATURES: FixtureFile[] = [
  {
    path: 'features/order/orders.feature',
    text: `Feature: Orders

  Background:
    Given nothing special

  Scenario: A customer lists their orders
    When a customer lists the orders
    Then the customer receives 200

  Scenario: A merchandiser lists the orders
    When a merchandiser lists the orders

  Scenario: A customer deletes an order
    When a customer deletes the order "42"
    Then the order "42" is archived

  Scenario: Marie lists the orders
    When Marie lists the orders

  Scenario: A merchandiser closes the shipments of a customer
    When a merchandiser closes every ongoing shipment of a customer

  Scenario: A customer sees only their account's sessions
    Given a session "s-1" on order "O1"
    And a closed session "s-2" for the customer's account
    And the following orders exist for another account
      | orderId | name  |
      | O8      | Lyon  |
      | O9      | Paris |
    And the following warehouses exist for another account
      | warehouseId |
      | W1          |
    And a closed session "s-3" for the customer's account
    When a customer lists the orders

  Scenario: A legacy scenario
    Given the clock is frozen
    And nobody wrote this step
`,
  },
];

/** The project written under a temporary root, analysed as the server analyses it. */
export function fixtureProject(sources: readonly FixtureFile[] = SOURCES, features: readonly FixtureFile[] = FEATURES): { readonly root: string; readonly project: EditorProject } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-fixture-'));
  for (const file of [...sources, ...features]) {
    fs.mkdirSync(path.dirname(path.join(root, file.path)), { recursive: true });
    fs.writeFileSync(path.join(root, file.path), dedented(file.text));
  }
  return { root, project: analysedProject(root, root, diskSources) };
}

/** The text as a file holds it, without the indentation of the template literal it is written in here. */
function dedented(text: string): string {
  const lines = text.split('\n');
  const indent = Math.min(...lines.filter((line) => line.trim() !== '').map((line) => /^ */.exec(line)?.[0].length ?? 0));
  return lines.map((line) => line.slice(Math.min(indent, /^ */.exec(line)?.[0].length ?? 0))).join('\n').trimStart();
}
