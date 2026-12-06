import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { frontFacts } from './front-facts';

const addToCart = {
  role: 'button',
  name: 'Add to cart',
  copies: 1,
  touched: true,
  scenarios: ['cart.feature:4|adds', 'cart.feature:9|adds twice'],
  useCases: ['addToCart'],
  declared: true,
  declaredAs: { route: '/products/:id', key: 'addToCart' },
};

const productRow = {
  role: 'link',
  name: 'Blue mug',
  container: 'list "Products"',
  copies: 12,
  structure: 'li>a',
  touched: false,
  scenarios: [],
  useCases: [],
  declared: false,
};

function model(overrides: Partial<Record<keyof ReportModel, unknown>> = {}): ReportModel {
  return { pages: [], actionCoverage: null, ...overrides } as unknown as ReportModel;
}

function coverage(overrides: Record<string, unknown> = {}): unknown {
  return {
    pages: [{ route: '/products/:id', actions: [addToCart, productRow], useCases: ['addToCart'], touched: 1, total: 2, percent: 50 }],
    toStrengthen: ['/products/:id'],
    neverEnabled: [],
    seenOnlyDisabled: [],
    neverShown: [],
    scopesNotFound: [],
    inShadow: [],
    measuredScenarios: 3,
    unmeasuredScenarios: 1,
    untracedGestures: 2,
    ...overrides,
  };
}

describe('frontFacts', () => {
  it('states nothing for a project without pages nor inventory', () => {
    expect(frontFacts(model())).toEqual([]);
  });

  it('states each action of a page with the scenarios that touched it and the element that declares it', () => {
    expect(frontFacts(model({ actionCoverage: coverage() }))).toContain(
      'inventory /products/:id · button "Add to cart": touched by 2, declared as /products/:id.addToCart, use cases addToCart',
    );
  });

  it('states a repeated action by its container, its copies and its structure, untouched and undeclared', () => {
    expect(frontFacts(model({ actionCoverage: coverage() }))).toContain('inventory /products/:id · link in list "Products" ×12 at li>a: untouched, undeclared');
  });

  it('states the share of actions touched on each page, and the pages to strengthen in their order', () => {
    const facts = frontFacts(model({ actionCoverage: coverage({ toStrengthen: ['/products/:id', '*'] }) }));
    expect(facts).toContain('inventory-page /products/:id · 1 of 2 touched, use cases addToCart');
    expect(facts).toContain('inventory-strengthen 1 · /products/:id');
    expect(facts).toContain('inventory-strengthen 2 · *');
  });

  it('states the actions never enabled', () => {
    const facts = frontFacts(model({ actionCoverage: coverage({ neverEnabled: [{ route: '/cart', role: 'button', name: 'Checkout' }] }) }));
    expect(facts).toContain('inventory-never-enabled /cart · button "Checkout"');
  });

  it('states the actions seen only disabled that no declaration designates surely, and the declared actions no screen showed', () => {
    const facts = frontFacts(model({ actionCoverage: coverage({ seenOnlyDisabled: [{ route: '/cart', role: 'button', name: 'Archive' }], neverShown: [{ route: '/cart', key: 'checkOut' }] }) }));
    expect(facts).toContain('inventory-seen-only-disabled /cart · button "Archive"');
    expect(facts).toContain('inventory-never-shown /cart.checkOut');
  });

  it('states the scopes that found no element and the actions each page shows in shadow roots', () => {
    const facts = frontFacts(model({ actionCoverage: coverage({ scopesNotFound: [{ route: '/cart', roots: ['.cart-board'] }], inShadow: [{ route: '/cart', count: 2 }] }) }));
    expect(facts).toContain('inventory-scope-not-found /cart · .cart-board');
    expect(facts).toContain('inventory-in-shadow /cart · 2');
  });

  it('states each unnamed action by its place, so that two of them standing apart stay two facts', () => {
    const unnamed = (structure: string) => ({ ...productRow, name: '', container: undefined, copies: 1, role: 'button', structure });
    const pages = [{ route: '/cart', actions: [unnamed('header>button#0'), unnamed('main>button#0')], useCases: [], touched: 0, total: 2, percent: 0 }];
    const facts = frontFacts(model({ actionCoverage: coverage({ pages, neverEnabled: [{ route: '/cart', role: 'button', name: '', structure: 'main>button#1' }] }) }));
    expect(facts).toContain('inventory /cart · button without a name at header>button#0: untouched, undeclared');
    expect(facts).toContain('inventory /cart · button without a name at main>button#0: untouched, undeclared');
    expect(facts).toContain('inventory-never-enabled /cart · button without a name at main>button#1');
  });

  it('states the scenarios measured, those left unmeasured, and the gestures the inventory missed', () => {
    const facts = frontFacts(model({ actionCoverage: coverage() }));
    expect(facts).toContain('inventory-count measuredScenarios · 3');
    expect(facts).toContain('inventory-count unmeasuredScenarios · 1');
    expect(facts).toContain('inventory-count untracedGestures · 2');
  });

  it('states the scenarios that crossed each declared page, and those that reached each of its elements', () => {
    const page = {
      variable: 'ProductPage',
      kind: 'page',
      route: '/products/:id',
      role: 'product',
      regions: [],
      targets: [],
      scenarios: ['cart.feature:4|adds', 'cart.feature:9|adds twice'],
      elements: [{ key: 'addToCart', scenarios: ['cart.feature:4|adds'] }, { key: 'price', scenarios: [] }],
    };
    const facts = frontFacts(model({ pages: [page] }));
    expect(facts).toContain('page ProductPage · /products/:id crossed by 2');
    expect(facts).toContain('page-element ProductPage · addToCart reached by 1');
    expect(facts).toContain('page-element ProductPage · price reached by 0');
  });
});
