import { describe, expect, it, vi } from 'vitest';
import { isWithin, retrying, within } from '../../src/combinators/within';

describe('within', () => {
  it('reads a duration in milliseconds, in seconds or in named milliseconds', () => {
    expect(within(20_000)).toEqual({ retryFor: 20_000 });
    expect(within('20s')).toEqual({ retryFor: 20_000 });
    expect(within('500ms')).toEqual({ retryFor: 500 });
  });

  it('refuses what is not a duration, saying what it expected', () => {
    expect(() => within('vingt secondes' as never)).toThrowError(/is not a duration/);
  });

  // The marker must stand apart from Cucumber step options, which sit in the same position.
  it('recognizes itself and does not take step options for itself', () => {
    expect(isWithin(within('1s'))).toBe(true);
    expect(isWithin({ timeout: 5000 })).toBe(false);
    expect(isWithin(undefined)).toBe(false);
  });
});

describe('retrying', () => {
  it('returns as soon as it passes, without waiting for the budget', async () => {
    let attempts = 0;
    const start = Date.now();

    const result = await retrying(() => {
      attempts += 1;
      if (attempts < 3) throw new Error('pas encore');
      return 'arrivé';
    }, 5_000);

    expect(result).toBe('arrivé');
    expect(attempts).toBe(3);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  // The last one describes the state when we gave up, which is the one worth reading.
  it('rethrows the last error, not the first', async () => {
    let attempts = 0;

    await expect(
      retrying(() => {
        attempts += 1;
        throw new Error(`essai ${attempts}`);
      }, 250),
    ).rejects.toThrowError(/essai [2-9]/);
  });

  it('does not wait beyond its budget', async () => {
    const start = Date.now();

    await expect(retrying(() => Promise.reject(new Error('jamais')), 300)).rejects.toThrow();

    expect(Date.now() - start).toBeLessThan(1_500);
  });

  it('returns the first value when nothing throws', async () => {
    const spy = vi.fn(() => 'immédiat');

    expect(await retrying(spy, 1_000)).toBe('immédiat');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('retrying, its pace', () => {
  /** The instants of each attempt, on fake timers, of a check that passes once `passesAfter` ms went by. */
  async function attemptsOf(budget: number, passesAfter = Number.POSITIVE_INFINITY): Promise<number[]> {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    try {
      const start = Date.now();
      const attempts: number[] = [];
      const done = retrying(() => {
        attempts.push(Date.now() - start);
        if (Date.now() - start < passesAfter) throw new Error('not yet');
      }, budget).catch(() => undefined);
      await vi.runAllTimersAsync();
      await done;
      return attempts;
    } finally {
      vi.useRealTimers();
    }
  }

  it('retries soon after a first miss, then less and less often, up to every 100 ms', async () => {
    expect((await attemptsOf(400)).slice(0, 8)).toEqual([0, 5, 15, 35, 85, 185, 285, 385]);
  });

  it('pays a few milliseconds, not 100, for what arrives just after the first try', async () => {
    expect(await attemptsOf(10_000, 3)).toEqual([0, 5]);
  });
});
