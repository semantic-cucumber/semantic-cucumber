import { describe, expect, it } from 'vitest';
import { associateDomainTag } from '../../../../../../../src/report/pages/run-report/back/home/domains/domain-tag-association';

describe('associating a tag with a domain, from the served report', () => {
  it('sends the domain and the tag, and says the file the server wrote', async () => {
    const sent: unknown[] = [];
    const post = async (address: string, body: string) => (sent.push([address, JSON.parse(body)]), new Response(JSON.stringify({ file: 'features/orders/domain.json' })));

    expect(await associateDomainTag('/tags/orders', 'orders', '@orders', post)).toEqual({ kind: 'written', file: 'features/orders/domain.json' });
    expect(sent).toEqual([['/tags/orders', { domain: 'orders', tag: '@orders' }]]);
  });

  it('says the refusal the server answered', async () => {
    const post = async () => new Response('The domain file is read-only.', { status: 400 });

    expect(await associateDomainTag('/tags/orders', 'orders', '@orders', post)).toEqual({ kind: 'refused', reason: 'The domain file is read-only.' });
  });

  it('says it failed when the server never answered', async () => {
    const post = () => Promise.reject(new TypeError('Failed to fetch'));

    expect(await associateDomainTag('/tags/orders', 'orders', '@orders', post)).toEqual({ kind: 'failed' });
  });
});
