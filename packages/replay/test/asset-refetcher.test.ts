import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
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
    const refetcher = new AssetRefetcher(store, { fetchAsset });
    refetcher.reached('http://a/');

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
    const refetcher = new AssetRefetcher(store, { fetchAsset });
    refetcher.reached('http://b/theme.css');

    refetcher.collect(['http://b/theme.css']);
    await refetcher.settled();

    expect(store.has('http://b/fonts/bold.woff2')).toBe(true);
  });

  it('downloads again neither a URL already requested nor one already supplied by interception', async () => {
    const { fetchAsset, requested } = served({ 'http://a/x.png': { contentType: 'image/png', body: 'x' } });
    const store = new AssetStore();
    store.add('http://a/intercepted.png', 'image/png', new Uint8Array([1]));
    const refetcher = new AssetRefetcher(store, { fetchAsset });
    refetcher.reached('http://a/');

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
    const refetcher = new AssetRefetcher(new AssetStore(), { fetchAsset });
    refetcher.reached('http://a/');

    refetcher.collect(['http://a/404', 'http://a/boom']);
    await refetcher.settled();

    expect([...refetcher.failures()].sort()).toEqual(['http://a/404', 'http://a/boom']);
  });

  // A page may cite any address, the metadata service of a cloud machine included: Node would reach it from inside.
  it('downloads nothing from an origin the browser never reached, and reports it missing', async () => {
    const { fetchAsset, requested } = served({ 'http://169.254.169.254/latest/meta-data/': { contentType: 'text/plain', body: 'credentials' } });
    const refetcher = new AssetRefetcher(new AssetStore(), { fetchAsset });
    refetcher.reached('http://shop.test/');

    refetcher.collect(['http://169.254.169.254/latest/meta-data/']);
    await refetcher.settled();

    expect([requested, refetcher.failures()]).toEqual([[], ['http://169.254.169.254/latest/meta-data/']]);
  });

  it('downloads a resource cited before the browser reached its origin, once it has', async () => {
    const { fetchAsset } = served({ 'http://api.shop.test/photos/lamp.png': { contentType: 'image/png', body: 'png' } });
    const store = new AssetStore();
    const refetcher = new AssetRefetcher(store, { fetchAsset });

    refetcher.collect(['http://api.shop.test/photos/lamp.png']);
    refetcher.reached('http://api.shop.test/products');
    await refetcher.settled();

    expect([store.has('http://api.shop.test/photos/lamp.png'), refetcher.failures()]).toEqual([true, []]);
  });

  it('reports missing a resource larger than the size it may take', async () => {
    const { fetchAsset } = served({ 'http://a/poster.png': { contentType: 'image/png', body: 'x'.repeat(11) } });
    const store = new AssetStore();
    const refetcher = new AssetRefetcher(store, { fetchAsset, limits: { maxBytes: 10, maxAssets: 500 } });
    refetcher.reached('http://a/');

    refetcher.collect(['http://a/poster.png']);
    await refetcher.settled();

    expect([store.has('http://a/poster.png'), refetcher.failures()]).toEqual([false, ['http://a/poster.png']]);
  });

  // A stylesheet that imports itself under an address always new would download without end.
  it('stops downloading at the number of resources a capture may take, a chain of imports included', async () => {
    const requested: string[] = [];
    const fetchAsset: FetchAsset = async (url) => {
      requested.push(url);
      return { contentType: 'text/css', bytes: new TextEncoder().encode(`@import "chain.css?${requested.length}";`) };
    };
    const refetcher = new AssetRefetcher(new AssetStore(), { fetchAsset, limits: { maxBytes: 1000, maxAssets: 5 } });
    refetcher.reached('http://a/');

    refetcher.collect(['http://a/chain.css']);
    await refetcher.settled();

    expect([requested.length, refetcher.failures()]).toEqual([5, ['http://a/chain.css?5']]);
  });

  describe('over HTTP', () => {
    const listening = async (handle: http.RequestListener): Promise<{ origin: string; hits: string[]; close(): Promise<void> }> => {
      const hits: string[] = [];
      const server = http.createServer((request, response) => {
        hits.push(request.url ?? '');
        handle(request, response);
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits, close: () => new Promise((resolve) => server.close(() => resolve())) };
    };

    it('follows a redirect that stays on a reached origin, and none that leaves them', async () => {
      const elsewhere = await listening((_, response) => response.writeHead(200, { 'content-type': 'text/plain' }).end('internal'));
      const shop = await listening((request, response) => {
        if (request.url === '/moved.png') response.writeHead(302, { location: '/logo.png' }).end();
        else if (request.url === '/away.png') response.writeHead(302, { location: `${elsewhere.origin}/admin` }).end();
        else response.writeHead(200, { 'content-type': 'image/png' }).end('png');
      });
      const store = new AssetStore();
      const refetcher = new AssetRefetcher(store);
      refetcher.reached(`${shop.origin}/`);

      refetcher.collect([`${shop.origin}/moved.png`, `${shop.origin}/away.png`]);
      await refetcher.settled();
      await Promise.all([shop.close(), elsewhere.close()]);

      expect([store.has(`${shop.origin}/moved.png`), refetcher.failures(), elsewhere.hits]).toEqual([true, [`${shop.origin}/away.png`], []]);
    });

    // An image of the application answered by a redirect to its storage: the browser reaches the storage a moment later.
    it('follows a redirect to an origin the browser reaches after the resource was cited', async () => {
      const storage = await listening((_, response) => response.writeHead(200, { 'content-type': 'image/png' }).end('png'));
      const shop = await listening((_, response) => response.writeHead(302, { location: `${storage.origin}/signed/42.png` }).end());
      const store = new AssetStore();
      const refetcher = new AssetRefetcher(store);
      refetcher.reached(`${shop.origin}/`);

      refetcher.collect([`${shop.origin}/media/42`]);
      await new Promise((resolve) => setTimeout(resolve, 100));
      refetcher.reached(`${storage.origin}/signed/42.png`);
      await refetcher.settled();
      await Promise.all([shop.close(), storage.close()]);

      expect([store.has(`${shop.origin}/media/42`), refetcher.failures()]).toEqual([true, []]);
    });

    it('stops reading a body past the size a resource may take', async () => {
      const shop = await listening((_, response) => {
        response.writeHead(200, { 'content-type': 'image/png' });
        response.write('x'.repeat(8));
        response.end('x'.repeat(8));
      });
      const refetcher = new AssetRefetcher(new AssetStore(), { limits: { maxBytes: 10, maxAssets: 500 } });
      refetcher.reached(`${shop.origin}/`);

      refetcher.collect([`${shop.origin}/huge.png`]);
      await refetcher.settled();
      await shop.close();

      expect(refetcher.failures()).toEqual([`${shop.origin}/huge.png`]);
    });
  });
});
