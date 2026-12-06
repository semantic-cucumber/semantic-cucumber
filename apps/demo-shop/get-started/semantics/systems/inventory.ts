import { Operation, Systems } from '@semantic-cucumber/system';

export const inventory = Systems.ExternalAPI.create({
  name: 'inventory',
  operations: {
    reserveStock: Operation.command({
      description: 'Reserve the stock of an order',
      match: { method: 'POST', path: '/reservations' },
    }),
  },
});
