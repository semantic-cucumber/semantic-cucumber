import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { systemsInputOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/systems/system-view';
import { runKeyOf } from '../../../../../packages/cucumber/src/vocabulary/scenario-identity';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

const shop = reportMutations('examples/technical-bench/identification');

const FROM_A_TABLE_TAKEN_OUT = 'An order is read from a table taken out of its database';
const FROM_A_RENAMED_TABLE = 'A cart line is read from a table taken out under another name';
const QUERY_CHECKED = 'The query an order sends to the warehouse is checked';
const CART_EMPTY = 'An order leaves the cart empty';
const MAIL_DOWN = 'An order is placed while the mail service is down';
const WAREHOUSE_DOWN = 'An order is refused while the warehouse cannot reserve';

// A check read on an object made by hand, in the place of the check of the query.
const readOnAHandMadeObject = shop.edited('steps/shop.steps.ts', [
  [
    ".requested(warehouse.readStock, (calls) => calls.should.haveCount(1));",
    ".holdsIn({ name: 'api:last-answer' }, () => 'kept', (answer) => answer.should.equal('kept'));",
  ],
]);

// The same check, on a table the view builds in a method instead of declaring it.
const checkedOnATableNoSystemHolds = shop.edited('steps/shop.steps.ts', [
  [
    '.createdIn(orders, (created, { sku }) => created.should.contain({ sku }));',
    '.holdsIn(shopDb.ordersKeptAside(), (kept) => kept.mark(), (rows) => rows.should.haveAtLeast(1));',
  ],
]);

beforeAll(() => shop.play(), 10 * 60_000);
afterAll(() => shop.cleanUp());

function cardNames(): string[] {
  return systemsInputOf(shop.report).entries.map((entry) => entry.name).sort();
}

function scenariosOf(system: string, figure: 'preparedKeys' | 'verifiedKeys' | 'failingKeys'): string[] {
  const names = new Map(shop.report.scenariosWithOneAct.map((scenario) => [runKeyOf(scenario), scenario.scenario]));
  const keys = systemsInputOf(shop.report).entries.find((entry) => entry.name === system)?.[figure] ?? [];
  return keys.map((key) => names.get(key) ?? key);
}

describe('a table taken out of its database by a destructuring', () => {
  it('gives no card of its own: the systems are those the suite declares', () => {
    expect(cardNames()).toEqual(['db:shop', 'mail:outbox', 'warehouse']);
  });

  it('counts its check on the card of the database', () => {
    expect(scenariosOf('db:shop', 'verifiedKeys')).toContain(FROM_A_TABLE_TAKEN_OUT);
  });

  it('counts it under another name too', () => {
    expect(scenariosOf('db:shop', 'verifiedKeys')).toContain(FROM_A_RENAMED_TABLE);
  });
});

describe('a query of an external API checked by a Then', () => {
  it('is counted as checked on the card of the API', () => {
    expect(scenariosOf('warehouse', 'verifiedKeys')).toContain(QUERY_CHECKED);
  });

  it('is not counted as prepared, no Given having prepared anything', () => {
    expect(scenariosOf('warehouse', 'preparedKeys')).not.toContain(QUERY_CHECKED);
  });
});

describe('the content of a database read by holdsIn', () => {
  it('is counted as checked when it expects the database empty', () => {
    expect(scenariosOf('db:shop', 'verifiedKeys')).toContain(CART_EMPTY);
  });
});

describe('a failure posed by a Given', () => {
  it('counts the external API it puts down as down, not as prepared', () => {
    expect(scenariosOf('warehouse', 'failingKeys')).toContain(WAREHOUSE_DOWN);
    expect(scenariosOf('warehouse', 'preparedKeys')).not.toContain(WAREHOUSE_DOWN);
  });

  it('counts the mailbox it puts down whole the same way', () => {
    expect(scenariosOf('mail:outbox', 'failingKeys')).toContain(MAIL_DOWN);
    expect(scenariosOf('mail:outbox', 'preparedKeys')).not.toContain(MAIL_DOWN);
  });
});

describe('a check read on an object that only has a name', () => {
  it('stops the run as the steps load, the object being no system', () => {
    expect(readOnAHandMadeObject.stopped).toContain('takes the system first');
    expect(readOnAHandMadeObject.stopped).toContain('api:last-answer');
  });
});

describe('a check on a table that a view builds in a method', () => {
  it('stops the run as the steps load, no declared system holding it', () => {
    expect(checkedOnATableNoSystemHolds.stopped).toContain('no declared system holds');
    expect(checkedOnATableNoSystemHolds.stopped).toContain('an order of {sku:string} is recorded');
  });
});
