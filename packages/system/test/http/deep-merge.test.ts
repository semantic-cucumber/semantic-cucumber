import { describe, expect, it } from 'vitest';
import { deepMerged } from '../../src/http/deep-merge';

// A deep merge of objects, arrays replaced.
describe('a touch merged onto a response', () => {
  it('merges objects field by field, at any depth', () => {
    const base = { name: 'Alice', address: { id: 'a1', country: 'FR' } };

    expect(deepMerged(base, { address: { country: 'ES' } })).toEqual({ name: 'Alice', address: { id: 'a1', country: 'ES' } });
  });

  it('replaces an array rather than completing it', () => {
    expect(deepMerged({ roles: ['customer', 'admin'] }, { roles: ['merchant'] })).toEqual({ roles: ['merchant'] });
  });

  it('keeps the base value of a field left undefined, and writes a null', () => {
    const base: { name: string; phone: string | null } = { name: 'Alice', phone: '0600' };

    expect(deepMerged(base, { name: undefined, phone: null })).toEqual({ name: 'Alice', phone: null });
  });

  it('adds a field the base does not have', () => {
    expect(deepMerged<Record<string, unknown>>({ a: 1 }, { b: { c: 2 } })).toEqual({ a: 1, b: { c: 2 } });
  });

  it('never changes the base it builds on', () => {
    const base = { address: { country: 'FR' } };

    deepMerged(base, { address: { country: 'ES' } });

    expect(base).toEqual({ address: { country: 'FR' } });
  });
});
