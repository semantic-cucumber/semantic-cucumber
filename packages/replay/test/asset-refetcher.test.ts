import { describe, expect, it } from 'vitest';
import { AssetRefetcher, type FetchAsset } from '../src/asset-refetcher';
import { AssetStore } from '../src/asset-store';

const served = (files: Record<string, { contentType: string; body: string }>) => {
  const requested: string[] = [];
  const fetchAsset: FetchAsset = async (url) => {
    requested.push(url);
    const file = files[url];
    return file ? { contentType: file.contentType, bytes: new TextEncoder().encode(file.body) } : undefined;
  };
  return { fetchAsset, requested };
};

describe('AssetRefetcher', () => {
  it('downloads and stores the collected resources', async () => {
    const { fetchAsset } = served({ 'http://a/logo.svg': { contentType: 'image/svg+xml', body: '<svg/>' } });
    const store = new AssetStore();
    const refetcher = new AssetRefetcher(store, fetchAsset);

    refetcher.collect(['http://a/logo.svg']);
    await refetcher.settled();

    expect(store.has('http://a/logo.svg')).toBe(true);
  });

  it('follows the fonts of a cross-origin stylesheet, which the page could not read', async () => {
    const { fetchAsset } = served({
      'http://b/theme.css': { contentType: 'text/css; charset=utf-8', body: '@font-face { src: url(fonts/bold.woff2) }' },
      'http://b/fonts/bold.woff2': { contentType: 'font/woff2', body: 'woff2' },
    });
    const store = new AssetStore();
    const refetcher = new AssetRefetcher(store, fetchAsset);

    refetcher.collect(['http://b/theme.css']);
    await refetcher.settled();

    expect(store.has('http://b/fonts/bold.woff2')).toBe(true);
  });

  it('downloads again neither a URL already requested nor one already supplied by interception', async () => {
    const { fetchAsset, requested } = served({ 'http://a/x.png': { contentType: 'image/png', body: 'x' } });
    const store = new AssetStore();
    store.add('http://a/intercepted.png', 'image/png', new Uint8Array([1]));
    const refetcher = new AssetRefetcher(store, fetchAsset);

    refetcher.collect(['http://a/x.png', 'http://a/intercepted.png']);
    refetcher.collect(['http://a/x.png']);
    await refetcher.settled();

    expect(requested).toEqual(['http://a/x.png']);
  });

  it('records as a failure a resource not found or whose download throws', async () => {
    const fetchAsset: FetchAsset = async (url) => {
      if (url.endsWith('boom')) throw new Error('réseau');
      return undefined;
    };
    const refetcher = new AssetRefetcher(new AssetStore(), fetchAsset);

    refetcher.collect(['http://a/404', 'http://a/boom']);
    await refetcher.settled();

    expect([...refetcher.failures()].sort()).toEqual(['http://a/404', 'http://a/boom']);
  });
});
