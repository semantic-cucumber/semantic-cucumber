import { describe, expect, it } from 'vitest';
import { readDeclarationSites } from '../../../src/analysis/declarations/declaration-sites';

describe('where a file declares its use cases and classes', () => {
  it('gives the 0-based line of each use case and each class', () => {
    const source = [
      "import { Actors, UseCases } from '@semantic-cucumber/cucumber';",
      '',
      'export class Customer extends Actors.Human {}',
      '// class Ghost extends Nothing {}',
      'export const deleteAccount = UseCases.create({',
      "  description: 'Delete my account',",
      '});',
    ].join('\n');

    expect(readDeclarationSites('/p/a.ts', source)).toEqual({
      useCases: [{ name: 'deleteAccount', file: '/p/a.ts', line: 4 }],
      classes: [{ name: 'Customer', file: '/p/a.ts', line: 2 }],
      actorRosters: [],
      actorEntries: [],
      pages: [],
      events: [],
    });
  });

  it('gives the line of each page and layout', () => {
    const source = [
      "import { UI } from '@semantic-cucumber/cucumber';",
      '',
      "export const ShopLayout = UI.layout({ description: 'Every page' });",
      "// export const OldPage = UI.page({ route: '/old' });",
      "export const OrderPage = UI.page({ route: '/orders/:orderId', description: 'An order' });",
    ].join('\n');

    expect(readDeclarationSites('/p/pages.ts', source).pages).toEqual([
      { name: 'ShopLayout', file: '/p/pages.ts', line: 2 },
      { name: 'OrderPage', file: '/p/pages.ts', line: 4 },
    ]);
  });

  it('gives the line of each event constant, its payload type however written', () => {
    const source = [
      "import { Messages } from '@semantic-cucumber/cucumber';",
      '',
      "export const orderPaid = Messages.create<{ orderId: string }>({ topic: 'payments', name: 'OrderPaid' });",
      "// export const ghost = Messages.create({ topic: 'x', name: 'X' });",
      "export const stockLow = Messages.create({ topic: 'stock', name: 'StockLow' });",
    ].join('\n');

    expect(readDeclarationSites('/p/events.ts', source).events).toEqual([
      { name: 'orderPaid', file: '/p/events.ts', line: 2 },
      { name: 'stockLow', file: '/p/events.ts', line: 4 },
    ]);
  });

  it('gives the line of the actors map initSemantics registers', () => {
    const source = [
      "import { initSemantics } from '@semantic-cucumber/cucumber';",
      '',
      'initSemantics({',
      "  // actors: { ghost: Ghost },",
      "  actors: { customer: Customer, 'support agent': SupportAgent },",
      '});',
    ].join('\n');

    expect(readDeclarationSites('/p/init.ts', source).actorRosters).toEqual([{ name: 'actors', file: '/p/init.ts', line: 4 }]);
  });

  it('gives the line of each actor type the map registers, the reserved default left out', () => {
    const source = [
      'initSemantics({',
      '  actors: {',
      '    customer: Customer,',
      "    // ghost: Ghost,",
      "    'support agent': SupportAgent,",
      '    default: Customer,',
      '    visitor: Actors.Anonymous,',
      '  },',
      '  infra,',
      '});',
    ].join('\n');

    expect(readDeclarationSites('/p/init.ts', source).actorEntries).toEqual([
      { name: 'customer', file: '/p/init.ts', line: 2 },
      { name: 'support agent', file: '/p/init.ts', line: 4 },
      { name: 'visitor', file: '/p/init.ts', line: 6 },
    ]);
  });
});
