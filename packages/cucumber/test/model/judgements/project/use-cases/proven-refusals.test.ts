import { describe, expect, it } from 'vitest';
import type { ContextOutcome, PermissionContext } from '../../../../../src/model/judgements/project/model';
import { provenRefusalsOf } from '../../../../../src/model/judgements/project/use-cases/proven-refusals';

const outcome = (code: string, grant: ContextOutcome['grant'], reason: ContextOutcome['reason'] = null): ContextOutcome => ({ code, grant, reason });
const context = (actor: string, ...outcomes: ContextOutcome[]): PermissionContext =>
  ({ actor, roles: [], scope: [], rolesExplicit: false, scopeExplicit: true, scopeKind: 'ownership', outcomes, scenarios: outcomes.length }) as PermissionContext;

describe('the refusals a scenario proved for an actor, beside the success that grants the right', () => {
  it('are the refused outcomes of the contexts of that actor, each with its code and its reason', () => {
    const contexts = [context('customer', outcome('200', 'allowed')), context('customer', outcome('404', 'refused', 'scope'))];

    expect(provenRefusalsOf(contexts, 'customer')).toEqual([{ code: '404', reason: 'scope' }]);
  });

  it('leave out the refusals of another actor', () => {
    expect(provenRefusalsOf([context('visitor', outcome('401', 'refused', 'auth'))], 'customer')).toEqual([]);
  });

  it('leave out what no run proved, and what is no refusal', () => {
    const contexts = [context('customer', outcome('403', 'unproven', 'role'), outcome('200', 'possibleLeak'), outcome('204', 'neutralised'))];

    expect(provenRefusalsOf(contexts, 'customer')).toEqual([]);
  });

  it('say once a refusal two contexts prove alike', () => {
    const contexts = [context('customer', outcome('403', 'refused', 'role')), context('customer', outcome('403', 'refused', 'role'), outcome('404', 'refused', 'scope'))];

    expect(provenRefusalsOf(contexts, 'customer')).toEqual([
      { code: '403', reason: 'role' },
      { code: '404', reason: 'scope' },
    ]);
  });
});
