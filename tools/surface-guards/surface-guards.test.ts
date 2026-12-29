import { describe, expect, it } from 'vitest';
import { promisedElements } from './promised-elements';
import { gapsOf, guardTable, type GuardTable } from './surface-guards';

const TESTS: Readonly<Record<string, string>> = { 'orders.test.ts': "it('refuses an order of an unknown item', () => {})" };
const guarded: GuardTable[string] = { test: 'orders.test.ts', title: 'refuses an order of an unknown item' };
const gaps = (promised: readonly string[], table: GuardTable): string[] => gapsOf(promised, table, (file) => TESTS[file]);

describe('the guards of what the 1.x promises', () => {
  it('say nothing when each element has its test, or a reason to have none', () => {
    expect(gaps(['shop order', 'shop Order'], { 'shop order': guarded, 'shop Order': { accepted: 'carried by order' } })).toEqual([]);
  });

  it('name an element nobody guards, and one the table keeps though it is promised no longer', () => {
    expect(gaps(['shop order', 'shop refund'], { 'shop order': guarded, 'shop gone': guarded })).toEqual(['shop refund: no guard is named', 'shop gone: no longer promised']);
  });

  it('name a test that is gone, or renamed, and a reason left empty', () => {
    expect(
      gaps(['a', 'b', 'c'], { a: { test: 'gone.test.ts', title: 'x' }, b: { test: 'orders.test.ts', title: 'accepts it' }, c: { accepted: ' ' } }),
    ).toEqual(['a: gone.test.ts does not exist', 'b: orders.test.ts has no test "accepts it"', 'c: accepted without a reason']);
  });
});

describe('what the packages promise today', () => {
  // An element added to the surface names here the test that guards it, in the commit that adds it.
  it('is guarded, element by element', () => {
    expect(gapsOf(promisedElements(), guardTable())).toEqual([]);
  });
});

describe('the elements the 1.x promises', () => {
  it('are the exports of the packages, the keys of their schema, each command with its options and the exit codes', () => {
    const surface = { '@shop/orders': { '.': ['order'], './internal': ['hidden'], './lsp-protocol': ['EditorOnly'], './schema.json': ['orders.json.root'] } };
    const commands = [{ forms: [{ name: 'run', specification: { flags: ['--open'], values: ['--stack'] } }] }];

    expect(promisedElements(surface, commands, ['refused'])).toEqual(['orders order', 'configuration orders.json.root', 'command run', 'command run --open', 'command run --stack', 'exit code refused']);
  });
});
