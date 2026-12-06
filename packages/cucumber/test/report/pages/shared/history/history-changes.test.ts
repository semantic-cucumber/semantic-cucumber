import { describe, expect, it } from 'vitest';
import { askedChanges } from '../../../../../src/report/pages/shared/history/history-changes';

const question = { key: 'k', from: { track: 'main', at: '2026-10-01' }, to: { track: 'main', at: '2026-10-08' } };

describe('the changes asked of the server over a range', () => {
  it('posts the two points of the range to the address, and gives back what it answers', async () => {
    const sent: { address: string; init: RequestInit }[] = [];
    const send = ((address: string, init: RequestInit) => {
      sent.push({ address, init });
      return Promise.resolve({ json: () => Promise.resolve([{ kind: 'added' }]) });
    }) as unknown as typeof fetch;

    const answer = await askedChanges('/projects/orders/history-changes', question, send);

    expect(sent).toHaveLength(1);
    expect(sent[0]!.address).toBe('/projects/orders/history-changes');
    expect(sent[0]!.init.method).toBe('POST');
    expect(JSON.parse(sent[0]!.init.body as string)).toEqual({ from: question.from, to: question.to });
    expect(answer).toEqual({ items: [{ kind: 'added' }], answered: true });
  });

  it('says it got no answer when the server cannot be reached or answers what is no list of changes', async () => {
    const unreachable = (() => Promise.reject(new Error('down'))) as unknown as typeof fetch;
    const garbled = (() => Promise.resolve({ json: () => Promise.reject(new SyntaxError('not json')) })) as unknown as typeof fetch;

    expect(await askedChanges('/x', question, unreachable)).toEqual({ items: [], answered: false });
    expect(await askedChanges('/x', question, garbled)).toEqual({ items: [], answered: false });
  });
});
