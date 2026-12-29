import { Then } from '../../src/index';
import { Operation, Systems } from '@semantic-cucumber/system';

/**
 * Compiled, never run: a `@ts-expect-error` that stops being true is itself an error, so `npm run typecheck` reports
 * the day the check loosens. A call's route and query parameters are typed by the operation.
 */
const { addAddress, exportStock } = Systems.ExternalApi.create({
  name: 'customers',
  operations: {
    addAddress: Operation.command({
      description: 'Add an address to a customer',
      match: { method: 'POST', path: '/orders/:orderId/access' },
    }),
    exportStock: Operation.command({
      description: 'Export the stock of a warehouse',
      match: { method: 'POST', path: '/warehouses/:warehouseId/stock' },
      query: ['format'],
    }),
  },
});

Then.Fact('an access is granted on {orderId:string}').requested(addAddress, (calls, { orderId }) => calls.should.contain({ params: { orderId } }));
Then.Fact('the stock is exported as {format:string}').requested(exportStock, (calls, { format }) => calls.should.contain({ query: { format } }));
Then.Fact('an access is granted on the order {orderId:int}').requested(addAddress, (calls, { orderId }) =>
  calls.should.contain({ params: { orderId: String(orderId) } }),
);

// @ts-expect-error — "orderRef" is not a parameter of this operation.
Then.Fact('an access is granted on {orderRef:string}').requested(addAddress, (calls, { orderRef }) => calls.should.contain({ params: { orderRef } }));

// @ts-expect-error — a route parameter is text, as in the URL: the conversion of a number is written.
Then.Fact('an access is granted on the order {orderId:int}').requested(addAddress, (calls, { orderId }) => calls.should.contain({ params: { orderId } }));

// @ts-expect-error — "format" is a query parameter, not a route one.
Then.Fact('the stock is exported as {format:string}').requested(exportStock, (calls, { format }) => calls.should.contain({ params: { format } }));
