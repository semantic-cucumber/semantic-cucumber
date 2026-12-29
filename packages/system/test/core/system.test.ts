import { describe, expect, it } from 'vitest';
import { BUILT_BY_SEMANTIC_CUCUMBER } from '../../src/core/built-by-library';
import { during, systemKey, type Observable } from '../../src/core/system';

function counter(): Observable<number, number> & { add(n: number): void } {
  let value = 0;
  return {
    [BUILT_BY_SEMANTIC_CUCUMBER]: true,
    name: 'compteur',
    form: 'journal' as const,
    add: (n: number) => {
      value += n;
    },
    mark: async () => value,
    since: async (mark: number) => value - mark,
  };
}

describe('systemKey — canonical identity', () => {
  it('returns the name alone when no backend is declared', () => {
    expect(systemKey({ name: 'inventory-admin' })).toBe('inventory-admin');
    expect(systemKey({ name: 'reservations', backend: undefined })).toBe('reservations');
  });

  it('composes backend:name when a backend is declared', () => {
    expect(systemKey({ backend: 'inventory', name: 'reservations' })).toBe('inventory:reservations');
  });
});

describe('during', () => {
  // The delta is the proof of causality: what existed before the act is not the act's, which removes the corpus's
  // false positive.
  it('returns only what happened during the act', async () => {
    const system = counter();
    system.add(3);

    const { result, delta } = await during(system, () => {
      system.add(2);
      return 'fait';
    });

    expect(result).toBe('fait');
    expect(delta).toBe(2);
  });

  it('measures zero when the act produces nothing', async () => {
    const system = counter();

    expect((await during(system, () => undefined)).delta).toBe(0);
  });

  it('awaits an asynchronous act before measuring', async () => {
    const system = counter();

    const { delta } = await during(system, async () => {
      await Promise.resolve();
      system.add(5);
    });

    expect(delta).toBe(5);
  });

  // What a failed run left behind is exactly what an error scenario observes.
  it('also measures what a failing act left', async () => {
    const system = counter();

    let error: (Error & { delta?: number }) | null = null;
    try {
      await during(system, () => {
        system.add(1);
        throw new Error('refusé');
      });
    } catch (e) {
      error = e as Error & { delta?: number };
    }

    expect(error?.message).toBe('refusé');
    expect(error?.delta).toBe(1);
  });
});
