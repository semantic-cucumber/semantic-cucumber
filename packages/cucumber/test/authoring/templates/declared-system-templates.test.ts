import { describe, expect, it } from 'vitest';
import { databaseViewSource, systemSource } from '../../../src/authoring/templates/templates';

describe('a system declared with what a definition needs of it', () => {
  it('declares an external API around its first call, a query when it only reads', () => {
    expect(systemSource('customers', 'ExternalAPI', false, '  ', { name: 'readOrderCustomers', method: 'GET', path: '/orders/:orderId/customers', reads: true })).toBe(
      [
        "import { Operation, Systems } from '@semantic-cucumber/system';",
        '',
        'const readOrderCustomers = Operation.query({',
        "  description: 'Read order customers',",
        "  match: { method: 'GET', path: '/orders/:orderId/customers' },",
        '});',
        '',
        'export const customers = Systems.ExternalAPI.create({',
        "  name: 'customers',",
        '  operations: { readOrderCustomers },',
        '});',
        '',
      ].join('\n'),
    );
  });

  it('declares a call that changes something as a command', () => {
    expect(systemSource('customers', 'ExternalAPI', false, '  ', { name: 'addAddress', method: 'POST', path: '/customers/me/addresses', reads: false })).toContain('const addAddress = Operation.command({');
  });

  it('keys the first table of a database view', () => {
    expect(databaseViewSource('order', 'order', '  ', 'sql', undefined, 'id')).toContain("    order: table<OrderRow>('order', { key: 'id' }),");
  });
});
