import { describe, expect, it } from 'vitest';

import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { arrowsShown, noArrowShown, participantsShown } from './sequence-expectations';

const scenario = 'The stock is reserved, the order is confirmed';

/** A traced run, its diagram as the page draws it. */
const model = {
  project: '@demo-shop/orders',
  scenarios: [{ scenario, key: 'k' }, { scenario: 'Not traced', key: 'n' }],
  execution: {
    byScenario: {
      k: {
        status: 'passed',
        sequenceView: {
          participants: [
            { name: 'customer', label: 'Customer', kind: 'actor' },
            { name: '@demo-shop/orders', label: '@demo-shop/orders', kind: 'sut' },
            { name: 'catalog', label: 'Catalog', kind: 'api' },
            { name: 'shop', label: 'Shop', kind: 'db' },
          ],
          messages: [
            { from: 0, to: 1, label: 'Place an order', category: 'http.in', step: 0, detail: { kind: 'entry', request: 0 } },
            { from: 1, to: 2, label: 'Read a product', category: 'http.out', step: 1, detail: { kind: 'effects', effects: [{ channel: 'consumed', index: 0 }] } },
            { from: 1, to: 3, label: 'INSERT orders', category: 'db', step: 2, detail: { kind: 'rows', rows: [] } },
          ],
          rows: [],
          technical: [],
        },
      },
      n: { status: 'passed' },
    },
  },
} as unknown as ReportModel;

const subject = { model, scenario };

describe('what an expectation reads of a sequence diagram', () => {
  it('finds arrows in their order, others between, a participant named by its label or its name in any case', () => {
    expect(arrowsShown(subject, [{ from: 'customer', to: '@demo-shop/orders', label: 'Place an order' }, { to: 'shop', label: 'INSERT orders' }])).toBeUndefined();
    expect(arrowsShown(subject, [{ to: 'Catalog', effect: 'consumed' }])).toBeUndefined();
  });

  it('refuses arrows out of their order, and says what the diagram draws', () => {
    expect(arrowsShown(subject, [{ label: 'INSERT orders' }, { label: 'Read a product' }])).toBe(
      'The diagram of "The stock is reserved, the order is confirmed" draws no * → *: Read a product after the arrows before it; it draws ' +
        'Customer → @demo-shop/orders: Place an order; @demo-shop/orders → Catalog: Read a product (consumed); @demo-shop/orders → Shop: INSERT orders.',
    );
  });

  it('with only, wants the whole diagram and nothing else', () => {
    expect(arrowsShown(subject, [{ label: 'Place an order' }, { label: 'Read a product' }, { label: 'INSERT orders' }], true)).toBeUndefined();
    expect(arrowsShown(subject, [{ label: 'Place an order' }, { label: 'INSERT orders' }], true)).toMatch(/is not exactly/);
  });

  it('tells an arrow drawn from none, wherever it would be', () => {
    expect(noArrowShown(subject, [{ to: 'catalog', label: 'Change a price' }])).toBeUndefined();
    expect(noArrowShown(subject, [{ to: 'catalog' }])).toBe('The diagram of "The stock is reserved, the order is confirmed" draws * → catalog: *.');
  });

  it('finds the participants by their nature', () => {
    expect(participantsShown(subject, [{ name: 'catalog', kind: 'api' }, { name: 'Shop', kind: 'db' }])).toBeUndefined();
    expect(participantsShown(subject, [{ name: 'catalog', kind: 'db' }])).toMatch(/has no catalog \(db\)/);
  });

  it('asks for a traced run when the scenario has no diagram', () => {
    expect(arrowsShown({ model, scenario: 'Not traced' }, [{ label: 'x' }])).toMatch(/has no sequence diagram: read it on a traced run/);
  });
});
