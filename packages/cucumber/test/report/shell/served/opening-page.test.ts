import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { openingScript } from '../../../../src/report/shell/served/opening-page';
import { PAGE_KEY_NAME } from '../../../../src/report/shell/served/page-right';

/** Plays the page at `address`; answers where it leads, what it sent, and what it kept. */
async function opened(address: string, answer: { readonly ok: boolean; readonly key?: string } = { ok: true, key: 'the-key' }) {
  const url = new URL(address, 'http://localhost:4242');
  const sent: unknown[] = [];
  const kept: Record<string, string> = {};
  const script = openingScript('/page-key').replace(/^<script>|<\/script>$/g, '');
  const led = await new Promise<string>((resolve) => {
    vm.runInNewContext(script, {
      URL,
      URLSearchParams,
      location: { hash: url.hash, search: url.search, origin: url.origin, pathname: url.pathname, replace: resolve },
      history: { replaceState: () => undefined },
      localStorage: { setItem: (name: string, value: string) => (kept[name] = value) },
      fetch: async (at: string, request: { body: string }) => (sent.push([at, JSON.parse(request.body)]), { ok: answer.ok, json: async () => ({ key: answer.key }) }),
    });
  });
  return { led, sent, kept };
}

describe('the page a ticket goes through', () => {
  it('trades the ticket for the key of the pages, then leads to the page asked for', async () => {
    const { led, sent, kept } = await opened('/open?to=/projects/orders/home#the-ticket');

    expect(sent).toEqual([['/page-key', { ticket: 'the-ticket' }]]);
    expect(kept).toEqual({ [PAGE_KEY_NAME]: 'the-key' });
    expect(led).toBe('/projects/orders/home');
  });

  it('leads there without a key when the ticket is spent, keeping the one the browser had', async () => {
    const { led, kept } = await opened('/open?to=/projects/orders/#spent', { ok: false });

    expect(kept).toEqual({});
    expect(led).toBe('/projects/orders/');
  });

  it.each(['https://evil.example/', '//evil.example/', '/\\evil.example/', '/..//evil.example/', 'javascript:alert(1)'])('leads to the home of the server, never to %s', async (to) => {
    expect((await opened(`/open?to=${encodeURIComponent(to)}#t`)).led).toBe('/');
  });
});
