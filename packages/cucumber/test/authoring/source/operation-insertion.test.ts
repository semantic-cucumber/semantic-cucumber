import { describe, expect, it } from 'vitest';
import { withOperationAdded } from '../../../src/authoring/source/operation-insertion';
import { systemSource, type DeclaredOperation } from '../../../src/authoring/templates/templates';

const REFUND: DeclaredOperation = { name: 'refundOrder', method: 'POST', path: '/orders/:orderId/refunds', reads: false, description: 'Refund the order' };
const CHARGE: DeclaredOperation = { name: 'chargeOrder', method: 'POST', path: '/orders/:orderId/charges', reads: false };

describe('an operation added to an external API the project declares', () => {
  it('reads as generate system would have written both operations at once', () => {
    const declared = systemSource('payments', 'ExternalAPI', false, '  ', CHARGE);

    expect(withOperationAdded(declared, 'payments', REFUND)).toBe(
      [
        "import { Operation, Systems } from '@semantic-cucumber/system';",
        '',
        'const chargeOrder = Operation.command({',
        "  description: 'Charge order',",
        "  match: { method: 'POST', path: '/orders/:orderId/charges' },",
        '});',
        '',
        'const refundOrder = Operation.command({',
        "  description: 'Refund the order',",
        "  match: { method: 'POST', path: '/orders/:orderId/refunds' },",
        '});',
        '',
        'export const payments = Systems.ExternalAPI.create({',
        "  name: 'payments',",
        '  operations: { chargeOrder, refundOrder },',
        '});',
        '',
      ].join('\n'),
    );
  });

  it('imports Operation into an API that declared none, its operations still empty', () => {
    const added = withOperationAdded(systemSource('payments', 'ExternalAPI', false, '  '), 'payments', REFUND);

    expect(added).toContain("import { Operation, Systems } from '@semantic-cucumber/system';");
    expect(added).toContain('  operations: { refundOrder },');
  });

  it('declares it above the class of an API with a behaviour, listed one per line where the others are', () => {
    const source = [
      "import { Operation, Systems } from '@semantic-cucumber/system';",
      '',
      'class Payments extends Systems.ExternalAPI.with({',
      "  name: 'payments',",
      '  operations: {',
      '    chargeOrder,',
      '  },',
      '}) {}',
      '',
      'export const payments = Payments.create();',
      '',
    ].join('\n');
    const added = withOperationAdded(source, 'payments', REFUND) ?? '';

    expect(added.indexOf('const refundOrder')).toBeLessThan(added.indexOf('class Payments'));
    expect(added).toContain('  operations: {\n    chargeOrder,\n    refundOrder,\n  },');
  });

  it('writes a description holding a quote as code that compiles', () => {
    expect(withOperationAdded(systemSource('payments', 'ExternalAPI', false, '  '), 'payments', { ...REFUND, description: "Refund the customer's order" })).toContain("description: 'Refund the customer\\'s order',");
  });

  it('lists it after the operations declared in place, leaving their own objects whole', () => {
    const source = [
      "import { Operation, Systems } from '@semantic-cucumber/system';",
      '',
      'export const catalog = Systems.ExternalAPI.create({',
      "  name: 'catalog',",
      '  operations: {',
      '    readProduct: Operation.query({',
      "      description: 'Read a product }',",
      "      match: { method: 'GET', path: '/products/:sku' },",
      '    }),',
      '  },',
      '});',
      '',
    ].join('\n');
    const added = withOperationAdded(source, 'catalog', REFUND) ?? '';

    expect(added).toContain("      description: 'Read a product }',\n      match: { method: 'GET', path: '/products/:sku' },\n    }),\n    refundOrder,\n  },");
  });

  it('lists it alone in operations left empty over several lines', () => {
    const added = withOperationAdded(systemSource('payments', 'ExternalAPI', false, '  ').replace('operations: {}', 'operations: {\n  }'), 'payments', REFUND);

    expect(added).toContain('  operations: { refundOrder },');
  });

  it('joins Operation to the import of the library however the file writes it, never a second import', () => {
    const doubleQuoted = systemSource('payments', 'ExternalAPI', false, '  ').replace("from '@semantic-cucumber/system';", 'from "@semantic-cucumber/system";');
    const withoutSemicolon = systemSource('payments', 'ExternalAPI', false, '  ').replace("from '@semantic-cucumber/system';", "from '@semantic-cucumber/system'");

    expect(withOperationAdded(doubleQuoted, 'payments', REFUND)).toContain('import { Operation, Systems } from "@semantic-cucumber/system";');
    expect(withOperationAdded(doubleQuoted, 'payments', REFUND)?.match(/from "@semantic-cucumber\/system"/g)).toHaveLength(1);
    expect(withOperationAdded(withoutSemicolon, 'payments', REFUND)?.match(/from '@semantic-cucumber\/system'/g)).toHaveLength(1);
  });

  it('never lists it in the operations of another system of the file, when its own are not written in place', () => {
    const source = [
      "import { Systems } from '@semantic-cucumber/system';",
      '',
      'export const payments = Systems.ExternalAPI.create(paymentsConfig);',
      '',
      "export const ledger = Systems.ExternalAPI.create({ name: 'ledger', operations: {} });",
      '',
    ].join('\n');

    expect(withOperationAdded(source, 'payments', REFUND)).toBeUndefined();
  });

  it('leaves a file it cannot read as a system declaration alone', () => {
    expect(withOperationAdded('export const payments = makePayments();\n', 'payments', REFUND)).toBeUndefined();
  });
});
