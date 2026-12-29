import { Operation, Systems } from '@semantic-cucumber/system';

const readTheStock = Operation.query({ description: 'Read the stock of a product', match: { method: 'GET', path: '/warehouse/stock/:sku' } });

const reserveTheStock = Operation.command({ description: 'Reserve the stock of a product', match: { method: 'POST', path: '/warehouse/reservations' } });

export const warehouse = Systems.ExternalApi.create({ name: 'warehouse', operations: { readStock: readTheStock, reserveStock: reserveTheStock } });
