import { describe, expect, it } from 'vitest';
import { declarationFile } from '../../../src/authoring/planning/plan';
import type { GenerationRequest } from '../../../src/authoring/planning/request';

const semantics = '/suite/semantics';

describe('where a declaration of a domain goes in semantics/', () => {
  it('is the folder of that domain as features/ names it, never renamed: check compares the two', () => {
    const system = { kind: 'system', name: 'carrierLabels', domain: 'giftCards' } as unknown as GenerationRequest;
    const table = { kind: 'table', view: 'cardBalances', table: 'balances', domain: 'giftCards' } as unknown as GenerationRequest;

    expect(declarationFile(system, semantics)).toBe('/suite/semantics/domains/giftCards/views/carrier-labels.ts');
    expect(declarationFile(table, semantics)).toBe('/suite/semantics/domains/giftCards/views/card-balances.db.ts');
  });

  it('is the shared systems folder for a declaration of no domain', () => {
    expect(declarationFile({ kind: 'system', name: 'carrier' } as unknown as GenerationRequest, semantics)).toBe('/suite/semantics/systems/carrier.ts');
  });
});
