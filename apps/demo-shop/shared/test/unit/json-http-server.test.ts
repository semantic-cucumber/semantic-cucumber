import { describe, expect, it } from 'vitest';

import type { AddressInfo } from 'node:net';

import { parseJsonOrUndefined, requestOf, startJsonServer } from '../../src/json-http-server.ts';

describe('reading a JSON request body', () => {
  it('parses valid JSON', () => {
    expect(parseJsonOrUndefined('{"sku":"mug"}')).toEqual({ sku: 'mug' });
  });

  it('turns an empty body into undefined', () => {
    expect(parseJsonOrUndefined('')).toBeUndefined();
  });

  it('turns malformed JSON into undefined instead of throwing', () => {
    expect(parseJsonOrUndefined('{not json')).toBeUndefined();
  });
});

describe('the request a handler receives', () => {
  it('keeps the path apart from its query, one value per name', () => {
    expect(requestOf('GET', '/stock?skus=mug-blue,mug-red', undefined, '')).toMatchObject({ path: '/stock', query: { skus: 'mug-blue,mug-red' } });
  });

  it('has no query when the target has none', () => {
    expect(requestOf('GET', '/stock', undefined, '')).not.toHaveProperty('query');
  });
});

describe('a server with a stream handler', () => {
  it('lets the stream handler answer what it takes, and the JSON handler the rest', async () => {
    const server = startJsonServer(0, async () => ({ status: 200, body: { json: true } }), (incoming, outgoing) => {
      if (incoming.url !== '/stream') return false;
      outgoing.end('streamed');
      return true;
    });
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://localhost:${(server.address() as AddressInfo).port}`;

    expect(await (await fetch(`${base}/stream`)).text()).toBe('streamed');
    expect(await (await fetch(`${base}/other`)).json()).toEqual({ json: true });
    await new Promise((resolve) => server.close(resolve));
  });
});
