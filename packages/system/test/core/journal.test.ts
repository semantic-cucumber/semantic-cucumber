import { describe, expect, it } from 'vitest';
import { JournalObservable } from '../../src/core/journal';

class Outbox extends JournalObservable<string> {
  readonly name = 'boîte';
  private readonly sent: string[] = [];

  send(mail: string): void {
    this.sent.push(mail);
  }

  clear(): void {
    this.sent.length = 0;
  }

  protected entries(): readonly string[] {
    return this.sent;
  }
}

describe('JournalObservable', () => {
  it('returns only the entries added since the mark', async () => {
    const outbox = new Outbox();
    outbox.send('avant');

    const mark = await outbox.mark();
    outbox.send('pendant');

    expect(await outbox.since(mark)).toEqual(['pendant']);
  });

  it('returns an empty list when nothing was added', async () => {
    const outbox = new Outbox();
    outbox.send('avant');

    expect(await outbox.since(await outbox.mark())).toEqual([]);
  });

  it('keeps the write order', async () => {
    const outbox = new Outbox();
    const mark = await outbox.mark();

    outbox.send('un');
    outbox.send('deux');

    expect(await outbox.since(mark)).toEqual(['un', 'deux']);
  });

  // Returning the tail of the array would give a plausible but wrong delta: silence would be worse than failure.
  it('refuses to measure a journal cleared during the observation', async () => {
    const outbox = new Outbox();
    outbox.send('avant');
    const mark = await outbox.mark();

    outbox.clear();

    await expect(outbox.since(mark)).rejects.toThrowError(/cleared during the observation/);
  });
});
