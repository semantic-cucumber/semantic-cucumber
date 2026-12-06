import { describe, expect, it } from 'vitest';
import { AssetStore } from '../src/asset-store';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('AssetStore', () => {
  it('stores once a content served under several URLs', () => {
    const store = new AssetStore();
    store.add('http://a/logo.svg', 'image/svg+xml', bytes('<svg/>'));
    store.add('http://b/logo.svg', 'image/svg+xml', bytes('<svg/>'));

    const assets = store.snapshot();
    expect(Object.keys(assets.contents)).toHaveLength(1);
    expect(assets.byUrl['http://a/logo.svg']).toBe(assets.byUrl['http://b/logo.svg']);
  });

  it('keeps the content type and the content in base64', () => {
    const store = new AssetStore();
    store.add('http://a/x.css', 'text/css', bytes('body{}'));

    const assets = store.snapshot();
    const content = assets.contents[assets.byUrl['http://a/x.css']!]!;
    expect(content).toEqual({ contentType: 'text/css', base64: Buffer.from('body{}').toString('base64') });
  });

  it('reports as missing an unreachable URL that was never stored', () => {
    const store = new AssetStore();
    store.add('http://a/ok.png', 'image/png', bytes('png'));

    expect(store.snapshot(['http://a/ok.png', 'http://a/ko.png', 'http://a/ko.png']).missing).toEqual(['http://a/ko.png']);
  });

  it('keeps a stylesheet without an address once, under the hash it returns', () => {
    const store = new AssetStore();
    const bytes = new TextEncoder().encode('h1 {}');
    const hash = store.addContent('text/css', bytes);

    expect(store.addContent('text/css', bytes)).toBe(hash);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(store.snapshot().contents[hash]).toEqual({ contentType: 'text/css', base64: Buffer.from('h1 {}').toString('base64') });
    expect(store.snapshot().byUrl).toEqual({});
  });
});
