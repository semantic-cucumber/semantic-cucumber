import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runOf } from '../../../../../tools/report-mutations/expectations';
import { uncalledStubsInCheck, uncalledStubsInRunConsole } from '../../../../../tools/report-mutations/printed-outputs';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

// A Given that sets up its mocks and then places an order through the service, as a shopper would: orders reads the
// price from the catalog and reserves the stock within that very step, before the scenario acts. The act, a
// cancellation, calls neither. Read in the sources: placing an order asks the catalog for the price, then inventory
// for the stock (src/place-order.ts), and answers 201 (src/routes.ts).
const CANCELLING = 'The customer cancels their order, its stock goes back to inventory';
const RESERVING = "Given.Fact('inventory can reserve the stock')";
const ACTOR_IMPORT = "import { customerEmail } from '../semantics/actors/customer.actor';";
const SIGNING_IMPORTS = `import { signToken } from '../../../../shared/src/tokens.ts';
${ACTOR_IMPORT}
import { AUTH_SECRET } from '../semantics/auth-secret';`;
const PLACING_THROUGH_THE_SHOP = `Given.Fact('{customer} placed an order of {sku:string} through the shop')
  .applyIn(catalog.readProduct, (readProduct, { sku }) => readProduct.whenParams({ sku }).succeedsWith(200, { sku, price: 1250, status: 'ON_SALE' }))
  .applyIn(inventory.reserveStock, async (reserveStock, { customer, sku }) => {
    await reserveStock.succeedsWith(200, { outcome: 'RESERVED' });
    const placed = await fetch(\`\${process.env['ORDERS_URL'] ?? 'http://localhost:3001'}/orders\`, {
      method: 'POST',
      headers: { Authorization: \`Bearer \${signToken({ kind: 'customer', sub: customer.email }, AUTH_SECRET)}\`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sku, quantity: 1 }),
    });
    assert.equal(placed.status, 201);
  });

${RESERVING}`;

const orders = reportMutations('apps/demo-shop/orders');
const placedInTheGiven = orders.editedTogether([
  { file: 'steps/ordering.steps.ts', replacements: [[ACTOR_IMPORT, SIGNING_IMPORTS], [RESERVING, PLACING_THROUGH_THE_SHOP]] },
  {
    file: 'features/ordering/cancel-order.feature',
    replacements: [['    Given inventory can release the stock\n', '    Given Alice placed an order of "mug-red" through the shop\n    And inventory can release the stock\n']],
  },
]);

beforeAll(() => orders.play(), 20 * 60_000);
afterAll(() => orders.cleanUp());

describe('a mock the Given that sets it up calls in the same step', () => {
  it('is not named a mock never called, in the report', () => {
    const { run } = runOf({ model: placedInTheGiven.report, scenario: CANCELLING });

    expect(run.status).toBe('passed');
    expect(run.uncalledStubs ?? []).toEqual([]);
  });

  it('is not named a mock never called, at the end of the run nor by check', () => {
    const { runConsole, check } = placedInTheGiven.printed;

    expect(uncalledStubsInRunConsole(runConsole).named.has(CANCELLING)).toBe(false);
    expect(uncalledStubsInCheck(check).named.has(CANCELLING)).toBe(false);
  });
});
