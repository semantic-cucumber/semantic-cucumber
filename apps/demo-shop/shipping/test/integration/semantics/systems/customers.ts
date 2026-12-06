import { Operation, Systems } from '@semantic-cucumber/system';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

// The token shipping must present to customers. As a stub constraint it is coverage:
// were shipping to stop sending it, the address would find no stub.
const SHIPPING_SERVICE_TOKEN = signToken({ kind: 'service', sub: 'shipping', rights: ['read-addresses'] }, AUTH_SECRET);

const readTheDeliveryAddress = Operation.query({
  description: 'Read the delivery address of a customer',
  match: { method: 'GET', path: '/delivery-addresses/:email', headers: { Authorization: `Bearer ${SHIPPING_SERVICE_TOKEN}` } },
});

/** The customers service as shipping sees it: where a customer is delivered. */
export const customers = Systems.ExternalAPI.create({
  backend: 'customers',
  name: 'delivery addresses',
  operations: {
    readDeliveryAddress: readTheDeliveryAddress,
  },
});
