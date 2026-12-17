import { describe, expect, it } from 'vitest';
import type { OpDependency, StepDeclaration } from '../../../src/analysis/declarations/step-declarations';
import { SystemResolver } from '../../../src/model/scenario-building/system-resolver';
import { countedMocksOf, unresolvedMocksOf } from '../../../src/model/scenario-building/unresolved-mocks';

const resolver = new SystemResolver(
  [{ name: 'releaseStock', description: 'Release the stock', kind: 'command' }],
  [{ variable: 'inventory', system: 'inventory:reservations', view: 'reservations', operations: { releaseStock: 'releaseStock' } }],
  [{ variable: 'mailbox', system: 'mail:outbox', family: 'mail', label: 'Mail', icon: '✉️', outbound: true }],
);

const semanticStep: StepDeclaration & { readonly deps: readonly OpDependency[] } = {
  pattern: 'inventory cannot release the stock',
  source: 'inventory cannot release the stock',
  role: 'context',
  operation: 'Fact',
  deps: [
    { op: 'inventory.releaseStock', failing: true },
    { op: 'inventory', failing: true },
    { op: 'mailbox', failing: false },
    { op: 'lookup', failing: true },
  ],
  file: 'steps/ordering.steps.ts',
  line: 62,
};

describe('the mocks of a semantic step', () => {
  it('names each one set on what no declared operation, family or system bears', () => {
    expect(unresolvedMocksOf([semanticStep], resolver)).toEqual([{ file: 'steps/ordering.steps.ts', line: 62, expression: 'lookup' }]);
  });

  it('counts only the ones the corpus declares', () => {
    expect(countedMocksOf(semanticStep, resolver).map(({ op }) => op)).toEqual(['inventory.releaseStock', 'inventory', 'mailbox']);
  });
});

describe('the mocks of a plain step', () => {
  const { operation: _semantic, ...plainStep } = semanticStep;

  it('counts every one by its name, its systems often not declared yet', () => {
    expect(countedMocksOf(plainStep, resolver)).toEqual(semanticStep.deps);
  });

  it('leaves none for check to name', () => {
    expect(unresolvedMocksOf([plainStep], resolver)).toEqual([]);
  });
});
