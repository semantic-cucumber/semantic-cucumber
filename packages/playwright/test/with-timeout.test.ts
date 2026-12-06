import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from '../src/with-timeout';

describe('a wait bounded by a delay', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives what the promise gives, in time', async () => {
    await expect(withTimeout(Promise.resolve('opened'), 1_000, 'never opened')).resolves.toBe('opened');
  });

  it('fails with its message once the delay is over', async () => {
    vi.useFakeTimers();
    const waited = withTimeout(new Promise<never>(() => undefined), 5_000, 'WebSocket /ws never opened by the app');
    const settled = expect(waited).rejects.toThrow('WebSocket /ws never opened by the app');

    await vi.advanceTimersByTimeAsync(5_000);

    await settled;
  });

  // A timer left behind keeps the process alive once the suite is over, as if it still had something to wait for.
  it('leaves no timer behind once the promise settled', async () => {
    vi.useFakeTimers();

    await withTimeout(Promise.resolve('opened'), 5_000, 'never opened');

    expect(vi.getTimerCount()).toBe(0);
  });
});
