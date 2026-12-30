import { describe, expect, it } from 'vitest';
import { assetUrlsOf, blobUrlsOf, mapAssetUrls, mapCssUrls, stylesheetUrlsOf } from '../src/asset-urls';

const PAGE = 'http://localhost:4300/tasks';

const element = (tagName: string, attributes: Record<string, string>, childNodes: unknown[] = []) => ({
  type: 2,
  tagName,
  attributes,
  childNodes,
});
const documentOf = (...childNodes: unknown[]) => ({ type: 0, childNodes });

describe('assetUrlsOf', () => {
  it('collects a stylesheet left as a link, the one rrweb could not inline', () => {
    const snapshot = documentOf(element('link', { rel: 'stylesheet', href: 'http://127.0.0.1:4300/assets/remote.css' }));
    expect(assetUrlsOf(snapshot, PAGE)).toEqual(['http://127.0.0.1:4300/assets/remote.css']);
  });

  it('ignores a navigation link, which is not a rendering resource', () => {
    const snapshot = documentOf(element('a', { href: '/tasks/2' }), element('link', { rel: 'canonical', href: '/x' }));
    expect(assetUrlsOf(snapshot, PAGE)).toEqual([]);
  });

  it('resolves a relative image against the page URL', () => {
    const snapshot = documentOf(element('img', { src: 'assets/logo.svg' }));
    expect(assetUrlsOf(snapshot, PAGE)).toEqual(['http://localhost:4300/assets/logo.svg']);
  });

  it('collects every candidate of a srcset', () => {
    const snapshot = documentOf(element('img', { srcset: '/a.png 1x, /b.png 2x' }));
    expect(assetUrlsOf(snapshot, PAGE)).toEqual(['http://localhost:4300/a.png', 'http://localhost:4300/b.png']);
  });

  it('follows the url() of a stylesheet inlined by rrweb and of a style block', () => {
    const snapshot = documentOf(
      element('link', { rel: 'stylesheet', _cssText: "@font-face { src: url('http://localhost:4300/f.woff2') }" }),
      element('style', {}, [{ type: 3, isStyle: true, textContent: 'body { background: url(/bg.png) }' }]),
      element('div', { style: 'background-image: url("/tile.png")' }),
    );
    expect(assetUrlsOf(snapshot, PAGE)).toEqual([
      'http://localhost:4300/f.woff2',
      'http://localhost:4300/bg.png',
      'http://localhost:4300/tile.png',
    ]);
  });

  it('leaves out what no download reaches: data and blob URLs, and anchors', () => {
    const snapshot = documentOf(
      element('img', { src: 'data:image/png;base64,AAAA' }),
      element('img', { src: 'blob:http://localhost/1' }),
      element('use', { href: '#icon' }),
    );
    expect(assetUrlsOf(snapshot, PAGE)).toEqual([]);
  });

  it('finds the blob addresses a snapshot shows, which only the page that made them can read', () => {
    const snapshot = documentOf(
      element('img', { src: 'blob:http://localhost:4300/photo-1' }),
      element('div', { style: 'background: url(blob:http://localhost:4300/photo-2)' }),
      element('img', { src: '/logo.svg' }),
      element('img', { src: 'blob:http://localhost:4300/photo-1' }),
    );
    expect(blobUrlsOf(snapshot, PAGE)).toEqual(['blob:http://localhost:4300/photo-1', 'blob:http://localhost:4300/photo-2']);
  });

  it('points a blob address at its stored copy, like any other asset', () => {
    const snapshot = documentOf(element('img', { src: 'blob:http://localhost:4300/photo-1' }));
    const mapped = mapAssetUrls(snapshot, PAGE, (url) => (url === 'blob:http://localhost:4300/photo-1' ? 'assets/abc' : undefined));
    expect(mapped).toEqual(documentOf(element('img', { src: 'assets/abc' })));
  });

  it('counts once a resource referenced several times', () => {
    const snapshot = documentOf(element('img', { src: '/logo.svg' }), element('img', { src: '/logo.svg#x' }));
    expect(assetUrlsOf(snapshot, PAGE)).toEqual(['http://localhost:4300/logo.svg']);
  });

  it('ignores the source of a script, which the replay never runs', () => {
    const snapshot = documentOf(element('script', { src: '/main.js', type: 'module' }));
    expect(assetUrlsOf(snapshot, PAGE)).toEqual([]);
  });

  it('returns an empty list for a missing snapshot', () => {
    expect(assetUrlsOf(null, PAGE)).toEqual([]);
  });
});

describe('stylesheetUrlsOf', () => {
  it('resolves the fonts and imports of a stylesheet against the stylesheet URL, not the page URL', () => {
    const css = "@import 'base.css'; @font-face { src: url(fonts/bold.woff2) format('woff2') }";
    expect(stylesheetUrlsOf(css, 'http://127.0.0.1:4300/assets/remote.css')).toEqual([
      'http://127.0.0.1:4300/assets/fonts/bold.woff2',
      'http://127.0.0.1:4300/assets/base.css',
    ]);
  });
});

describe('mapAssetUrls', () => {
  const stored = (url: string) => (url.endsWith('.svg') || url.endsWith('.woff2') || url.endsWith('.css') ? `asset:${url.split('/').pop()}` : undefined);

  it('replaces a known resource and leaves an unknown one in place', () => {
    const snapshot = documentOf(element('img', { src: '/logo.svg' }), element('img', { src: '/photo.png' }));
    const mapped = mapAssetUrls(snapshot, PAGE, stored) as { childNodes: { attributes: { src: string } }[] };
    expect(mapped.childNodes.map((node) => node.attributes.src)).toEqual(['asset:logo.svg', '/photo.png']);
  });

  it('leaves the original snapshot untouched', () => {
    const snapshot = documentOf(element('img', { src: '/logo.svg' }));
    mapAssetUrls(snapshot, PAGE, stored);
    expect(snapshot.childNodes[0]).toMatchObject({ attributes: { src: '/logo.svg' } });
  });

  it('rewrites the url() of an inlined stylesheet, a style block and a style attribute', () => {
    const snapshot = documentOf(
      element('link', { rel: 'stylesheet', _cssText: '@font-face { src: url(http://localhost:4300/f.woff2) }' }),
      element('style', {}, [{ type: 3, isStyle: true, textContent: 'body { background: url(/bg.svg) }' }]),
      element('div', { style: "background: url('/tile.svg')" }),
    );
    const text = JSON.stringify(mapAssetUrls(snapshot, PAGE, stored));
    expect(text).toContain('asset:f.woff2');
    expect(text).toContain('asset:bg.svg');
    expect(text).toContain('asset:tile.svg');
  });

  it.each([
    ['commas in an address', 'https://cdn.test/w_100,h_100/a.svg 1x, https://cdn.test/w_200,h_200/b.svg 2x', 'asset:a.svg 1x, asset:b.svg 2x'],
    ['a data URL', 'data:image/png;base64,AAAA 1x, /a.svg 2x', 'data:image/png;base64,AAAA 1x, asset:a.svg 2x'],
    ['no space after the comma', '/a.svg 100w,/b.svg 200w', 'asset:a.svg 100w, asset:b.svg 200w'],
    ['no descriptor', '/a.svg, /b.svg', 'asset:a.svg, asset:b.svg'],
    ['a line per candidate and a last comma', '\n  /a.svg 1x,\n  /b.svg 2x,\n', 'asset:a.svg 1x, asset:b.svg 2x'],
    ['nothing', '', ''],
  ])('reads a srcset with %s as the browser does', (_, srcset, expected) => {
    const mapped = mapAssetUrls(documentOf(element('img', { srcset })), PAGE, stored) as { childNodes: { attributes: { srcset: string } }[] };
    expect(mapped.childNodes[0]!.attributes.srcset).toBe(expected);
  });

  it('rewrites every candidate of a srcset, keeping its descriptors', () => {
    const snapshot = documentOf(element('img', { srcset: '/a.svg 1x, /b.png 2x' }));
    const mapped = mapAssetUrls(snapshot, PAGE, stored) as { childNodes: { attributes: { srcset: string } }[] };
    expect(mapped.childNodes[0]!.attributes.srcset).toBe('asset:a.svg 1x, /b.png 2x');
  });

  it('points a stylesheet left as a link to its stored content', () => {
    const snapshot = documentOf(element('link', { rel: 'stylesheet', href: 'http://127.0.0.1:4300/remote.css' }));
    const mapped = mapAssetUrls(snapshot, PAGE, stored) as { childNodes: { attributes: { href: string } }[] };
    expect(mapped.childNodes[0]!.attributes.href).toBe('asset:remote.css');
  });

  it('never rewrites the source of a script', () => {
    const snapshot = documentOf(element('script', { src: '/main.svg' }));
    const mapped = mapAssetUrls(snapshot, PAGE, stored) as { childNodes: { attributes: { src: string } }[] };
    expect(mapped.childNodes[0]!.attributes.src).toBe('/main.svg');
  });
});

describe('mapCssUrls', () => {
  it('resolves the references against the stylesheet URL before replacing them', () => {
    const css = "@import 'base.css'; @font-face { src: url(fonts/bold.woff2) format('woff2') }";
    const mapped = mapCssUrls(css, 'http://127.0.0.1:4300/assets/remote.css', (url) => `asset:${url}`);
    expect(mapped).toBe(
      '@import "asset:http://127.0.0.1:4300/assets/base.css"; @font-face { src: url("asset:http://127.0.0.1:4300/assets/fonts/bold.woff2") format(\'woff2\') }',
    );
  });

  it('leaves data URLs and those the table does not know untouched', () => {
    const css = 'a { background: url(data:image/png;base64,AAAA) } b { background: url(/unknown.png) }';
    expect(mapCssUrls(css, PAGE, () => undefined)).toBe(css);
  });
});
