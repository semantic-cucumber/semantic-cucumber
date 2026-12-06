import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { generatedDefinition } from './generation';

const BENCH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../examples/definition-bench');
const start = { before: ['Given Olga is an operator', 'When the operator creates the item "i-1" named "Lamp"'], step: 'Then the item "i-1" called "Lamp" is recorded' };

describe('a definition the assistant writes for a case', () => {
  it('is written where the case asks, once every question has its answer', { timeout: 60_000 }, () => {
    const generated = generatedDefinition(BENCH, start, [
      ['operation', 'createdIn'],
      ['occurrence', 'present'],
      ['system', 'benchDb'],
      ['part', 'tables.items'],
      ['more1', 'done'],
      ['file', 'new'],
      ['fileName', 'passage/created-keyed.steps.ts'],
    ]);

    expect(generated.kind).toBe('written');
    const files = generated.kind === 'written' ? [...generated.files.keys()].map((file) => path.relative(BENCH, file)) : [];
    expect(files).toEqual(['test/integration/steps/passage/created-keyed.steps.ts']);
  });

  it('says which answer the assistant does not offer, and what it offers instead', { timeout: 60_000 }, () => {
    const generated = generatedDefinition(BENCH, start, [['operation', 'noSuchCheck']]);

    expect(generated).toMatchObject({ kind: 'notOffered', question: 'operation', answer: 'noSuchCheck' });
    expect(generated.kind === 'notOffered' ? generated.offered : []).toContain('createdIn');
  });

  it('says which question the case leaves without an answer', { timeout: 60_000 }, () => {
    const generated = generatedDefinition(BENCH, start, [['operation', 'createdIn']]);

    expect(generated).toMatchObject({ kind: 'unanswered', question: 'occurrence' });
  });

  it('for a When that performs a new use case, declares it with the assistant the definition leads to, and writes both', { timeout: 60_000 }, () => {
    const generated = generatedDefinition(
      BENCH,
      { before: ['Given Olga is an operator'], step: 'When the operator shelves the item "i-4" named "Bowl"' },
      [
        ['operation', 'ActorPerforms'],
        ['action', 'new'],
        ['file', 'new'],
        ['fileName', 'passage/when-new.steps.ts'],
      ],
      [
        ['intent', 'Shelve an item'],
        ['name', 'shelveItem'],
        ['file', 'test/integration/semantics/domains/effects/use-cases.ts'],
        ['route', 'PUT /shelf/:id'],
        ['access', 'public'],
      ],
    );

    const files = generated.kind === 'written' ? [...generated.files.keys()].map((file) => path.relative(BENCH, file)).sort() : generated;
    expect(files).toEqual(['test/integration/semantics/domains/effects/use-cases.ts', 'test/integration/steps/passage/when-new.steps.ts']);
  });
});
