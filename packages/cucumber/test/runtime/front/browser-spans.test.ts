import { describe, expect, it } from 'vitest';
import { BrowserSpan } from '../../../src/runtime/front/browser-spans';

function watcherOf(said: string[]) {
  return { spanStarts: async () => void said.push('starts'), spanEnds: async () => void said.push('ends') };
}

describe('a span of a front act, told to those who set its calls apart', () => {
  it('tells its start and its end around the gesture', async () => {
    const said: string[] = [];
    const loading = new BrowserSpan();
    loading.watched(watcherOf(said));

    await loading.during(async () => void said.push('opens'));

    expect(said).toEqual(['starts', 'opens', 'ends']);
  });

  it('makes one span of an opening that opens another page, a sign-in on the way', async () => {
    const said: string[] = [];
    const loading = new BrowserSpan();
    loading.watched(watcherOf(said));

    await loading.during(() => loading.during(async () => void said.push('signs in')));

    expect(said).toEqual(['starts', 'signs in', 'ends']);
  });

  it('ends the span of a gesture that failed', async () => {
    const said: string[] = [];
    const loading = new BrowserSpan();
    loading.watched(watcherOf(said));

    await expect(loading.during(async () => Promise.reject(new Error('refused')))).rejects.toThrow('refused');

    expect(said).toEqual(['starts', 'ends']);
  });

  it('returns what the gesture returned', async () => {
    const loading = new BrowserSpan();

    expect(await loading.during(async () => 'opened')).toBe('opened');
  });
});
