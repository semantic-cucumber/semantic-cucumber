import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../../../../src/model/check';
import { UseCaseIndex } from '../../../../../src/model/judgements/project/use-cases/use-case-index';

type Declaration = CheckResult['actions'][number];

const declared = (description: string, fields: Partial<Declaration>): Declaration =>
  ({ name: description.replace(/\s/g, ''), description, routes: [], ...fields }) as unknown as Declaration;

describe('the use cases a report counts', () => {
  // Only a use case whose actor the analysis could read entered the total before a scenario played it.
  it('counts an HTTP use case from its declaration, whatever its actor, before any scenario plays it', () => {
    const index = new UseCaseIndex([declared('Cancel an order', { routes: [{ method: 'DELETE', path: '/orders/:id' }], access: 'authenticated' })], [], []);

    expect(index.names).toEqual(['Cancel an order']);
  });

  it('counts the use cases a trigger requests, as those of a route', () => {
    const index = new UseCaseIndex([declared('Reserve stock', { triggers: [{ name: 'byApi', routes: [{ method: 'POST', path: '/stock' }] }] })], [], []);

    expect(index.names).toEqual(['Reserve stock']);
  });

  it('counts a use case once, played and declared', () => {
    const index = new UseCaseIndex([declared('Cancel an order', { routes: [{ method: 'DELETE', path: '/orders/:id' }] })], ['Cancel an order'], []);

    expect(index.names).toEqual(['Cancel an order']);
  });
});
