import { Operation, Systems } from '@semantic-cucumber/system';

const stockLevels = Operation.query({
  description: 'Read the stock of products',
  match: { method: 'GET', path: '/stock' },
});

export const inventory = Systems.ExternalAPI.create({ name: 'inventory', operations: { stockLevels } });
