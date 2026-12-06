import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExploredStart } from './explored-starts';
import { initialisedTutorialFolder } from './initialised-tutorial';

const DEMO_SHOP = fileURLToPath(new URL('../../../../../../../../apps/demo-shop', import.meta.url));

/** A project of the repository and the steps whose definition is created in it. */
export interface ExploredProject {
  readonly name: string;
  readonly directory: string;
  readonly starts: readonly ExploredStart[];
  /** Its steps are read by plain definitions: the assistant migrates them. */
  readonly migrates?: true;
}

const ALICE = ['Given Alice is a customer'];

/** A back-end project: its systems are databases, APIs, a bus. */
const ORDERS: ExploredProject = {
  name: 'orders',
  directory: path.join(DEMO_SHOP, 'orders'),
  starts: [
    { before: ALICE, step: 'Given the gift wrapping service is unavailable' },
    { before: ALICE, step: 'Given Alice has an order "o-9" that is archived' },
    {
      before: ALICE,
      step: 'Given the catalog sells these products:',
      table: [
        ['sku', 'price'],
        ['mug-blue', '12.90'],
      ],
    },
    { before: [], step: 'Given Dave is a cashier' },
    { before: [], step: 'Given Carol is a warehouse keeper' },
    { before: ALICE, step: 'When Alice archives the order "o-1"' },
    { before: ALICE, step: 'When the payment of the order "o-1" is received' },
    { before: ALICE, step: 'Then the order "o-1" is now archived' },
    { before: ALICE, step: 'Then an order is recorded for Alice' },
    { before: ALICE, step: 'Then the order "o-1" is removed' },
    { before: ALICE, step: 'Then inventory is asked to reserve the stock' },
    { before: ALICE, step: 'Then an "order placed" event is published' },
    { before: ALICE, step: 'Then Alice is told the order "o-1" is archived' },
    { before: ALICE, step: 'Then no order is ever recorded' },
    { before: ALICE, step: 'Then the order "o-1" is still placed' },
    {
      before: ALICE,
      step: 'Then the following order is kept:',
      table: [
        ['sku', 'quantity'],
        ['mug-blue', '2'],
      ],
    },
  ],
};

/** A front project: what the definitions read is a page. */
const STOREFRONT: ExploredProject = {
  name: 'storefront',
  directory: path.join(DEMO_SHOP, 'storefront'),
  starts: [
    { before: [], step: 'When a visitor opens the basket' },
    { before: [], step: 'Then the visitor sees the basket total "24.00"' },
    { before: [], step: 'Then the home page shows no promotion' },
    { before: [], step: 'Given the visitor added "desk-lamp" to the basket' },
  ],
};

/** A project that declares nothing yet. */
const FROM_SCRATCH: ExploredProject = {
  name: 'from-scratch',
  directory: path.join(DEMO_SHOP, 'tutorials/start-from-scratch/start'),
  starts: [
    { before: [], step: 'Given Alice is a customer' },
    {
      before: ['Given Alice is a customer'],
      step: 'When Alice orders 2 "mug-blue"',
    },
    {
      before: ['Given Alice is a customer'],
      step: 'Then the order is recorded',
    },
  ],
};

/** A project of plain Cucumber steps: the definitions are migrated. */
const MIGRATED_STEPS: readonly ExploredStart[] = [
  { before: [], step: 'Given I am not signed in' },
  { before: [], step: 'Given I am signed in as "alice@shop.test"' },
  {
    before: ['Given I am signed in as "alice@shop.test"'],
    step: 'Given inventory is down',
  },
  {
    before: ['Given I am signed in as "alice@shop.test"'],
    step: 'When I send POST /orders with "mug-blue" and 2',
  },
  {
    before: ['Given I am signed in as "alice@shop.test"'],
    step: 'Then the response status is 201',
  },
  {
    before: ['Given I am signed in as "alice@shop.test"'],
    step: 'Then the orders table contains 2 "mug-blue" with status "CONFIRMED"',
  },
  {
    before: ['Given I am signed in as "alice@shop.test"'],
    step: 'Then inventory received a reservation of 2 "mug-blue"',
  },
  {
    before: ['Given I am signed in as "alice@shop.test"'],
    step: 'Then the orders table is empty',
  },
];

/** The tutorial's suite as it starts, before `init`: its steps import Cucumber and read regular expressions. */
const TO_MIGRATE: ExploredProject = {
  name: 'to-migrate',
  directory: path.join(DEMO_SHOP, 'tutorials/migrate-first-scenario/start'),
  starts: MIGRATED_STEPS,
  migrates: true,
};

/**
 * The same suite once `init` and `migrate-expressions` have run, as the documentation has it before migrating: built by
 * those commands, `await initialisedTutorial()` before its folder is read.
 */
const INITIALISED: ExploredProject = {
  name: 'initialised',
  get directory() {
    return initialisedTutorialFolder();
  },
  starts: MIGRATED_STEPS,
  migrates: true,
};

export const EXPLORED_PROJECTS: readonly ExploredProject[] = [ORDERS, STOREFRONT, FROM_SCRATCH, TO_MIGRATE, INITIALISED];
