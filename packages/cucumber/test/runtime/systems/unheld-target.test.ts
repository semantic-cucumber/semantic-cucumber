import { describe, expect, it } from 'vitest';
import { Operation, Systems, table } from '@semantic-cucumber/system';

import { unheldPartOf } from '../../../src/runtime/systems/unheld-target';
import { refuseUnheldTarget } from '../../../src/runtime/steps/semantic-operations/refusals';
import type { PhraseStep } from '../../../src/runtime/steps/phrase-step';

const orders = { name: 'mysql:orders' };
const shop = { name: 'db:shop', tables: { orders } };
const stray = { name: 'mysql:kept-aside' };

const deferredElement = new Proxy(
  {},
  {
    get: (_target, key) => {
      if (key === Symbol.for('semantic-cucumber.dom-element')) return {};
      throw new Error(`the element was driven by reading ${String(key)}`);
    },
  },
);

describe('a target no declared system holds', () => {
  it.each([
    ['a whole view', shop],
    ['a part a view holds', orders],
    ['what a page shows', { name: 'dom:summary', readsPresent: true }],
    ['what a page showed during the act', { name: 'dom:toasts', semanticFamily: 'shown' }],
    ['a gathering of held parts', { name: 'both', leaves: [orders, orders] }],
    ['a slice derived from a held part', { name: 'open', [Symbol.for('semantic-cucumber.derived-source')]: orders }],
  ])('is not %s', (_what, target) => {
    expect(unheldPartOf(target, [shop])).toBeUndefined();
  });

  it('is not a deferred page element, which the check does not drive', () => {
    expect(unheldPartOf(deferredElement, [shop])).toBeUndefined();
  });

  it.each([
    ['a table built on the spot', stray],
    ['one hidden in a gathering', { name: 'both', leaves: [orders, stray] }],
    ['one a slice derives from', { name: 'open', [Symbol.for('semantic-cucumber.derived-source')]: stray }],
    ['what the browser keeps, when no declared storage holds it', { ...stray, readsPresent: true, keptByTheBrowser: true }],
  ])('is %s', (_what, target) => {
    expect(unheldPartOf(target, [shop])).toBeDefined();
  });
});

describe('the refusal of such a target', () => {
  function compiled(target: unknown): () => void {
    const checks: (() => void)[] = [];
    const step = { checkAtCompile: (check: () => void) => checks.push(check) } as unknown as PhraseStep;
    refuseUnheldTarget(step, `Given.Fact('the stock is gone').applyIn(…)`, target);
    return () => checks.forEach((check) => check());
  }

  it('waits for no view to be declared before it judges', () => {
    expect(compiled(stray)).not.toThrow();
  });

  it('names the step and the part, and accepts an operation of a declared API', () => {
    const warehouse = Systems.ExternalApi.create({
      name: 'warehouse',
      operations: { reserve: Operation.command({ description: 'Reserve stock', match: { method: 'POST', path: '/reservations' } }) },
    });
    Systems.SqlDatabase.create({ name: 'db:stock', tables: { levels: table<{ id: string }>('levels', { key: 'id' }) } });

    expect(compiled(stray)).toThrow(`Given.Fact('the stock is gone').applyIn(…) reads "mysql:kept-aside", which no declared system holds.`);
    expect(compiled(warehouse.reserve)).not.toThrow();
  });
});
