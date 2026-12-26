/** The part of an rrweb serialized node this module reads. */
interface SerializedNode {
  readonly type?: number;
  readonly tagName?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly textContent?: string;
  readonly isStyle?: boolean;
  readonly childNodes?: readonly SerializedNode[];
}

/** Given an absolute asset URL, the string to put in its place — or `undefined` to leave it. */
export type MapAssetUrl = (absoluteUrl: string) => string | undefined;

const ELEMENT_NODE = 2;
const TEXT_NODE = 3;

// Attributes whose value is a single resource URL. `href` is limited to <link>, `<a href>` is navigation.
const SOURCE_ATTRIBUTES = ['src', 'poster', 'xlink:href'];
const LINK_RELATIONS = /\b(stylesheet|icon|preload|apple-touch-icon)\b/i;
const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
const CSS_IMPORT = /@import\s+(['"])([^'"]+)\1/g;

/**
 * Every resource URL a DOM snapshot depends on to render that a download can reach: stylesheets left
 * as links (the cross-origin ones rrweb could not inline), images, and the `url()`s of inline and
 * inlined CSS. Resolved against the page URL; data URLs are self-contained, blob URLs are the page's.
 */
export function assetUrlsOf(snapshot: unknown, pageUrl: string): string[] {
  return referencedUrlsOf(snapshot, pageUrl).filter((url) => !isBlobUrl(url));
}

// A blob address lives only in the document that made it: no download reaches it, only that page can read it.
export function blobUrlsOf(snapshot: unknown, pageUrl: string): string[] {
  return referencedUrlsOf(snapshot, pageUrl).filter(isBlobUrl);
}

function referencedUrlsOf(snapshot: unknown, pageUrl: string): string[] {
  const urls = new Set<string>();
  mapAssetUrls(snapshot, pageUrl, (url) => {
    urls.add(url);
    return undefined;
  });
  return [...urls];
}

function isBlobUrl(url: string): boolean {
  return /^blob:/i.test(url);
}

/** The URLs a stylesheet pulls in — `url(...)` and `@import` — resolved against the sheet's own URL. */
export function stylesheetUrlsOf(cssText: string, sheetUrl: string): string[] {
  const urls = new Set<string>();
  mapCssUrls(cssText, sheetUrl, (url) => {
    urls.add(url);
    return undefined;
  });
  return [...urls];
}

/**
 * A copy of the snapshot where every asset URL goes through `map` — how a replay points the page at
 * stored assets instead of a server that no longer runs. The snapshot given is left untouched.
 */
export function mapAssetUrls(snapshot: unknown, pageUrl: string, map: MapAssetUrl): unknown {
  if (typeof snapshot !== 'object' || snapshot === null) return snapshot;
  return mapNode(snapshot as SerializedNode, pageUrl, map);
}

/**
 * The stylesheet text with every `url()` and `@import` going through `map`, relative to `sheetUrl` —
 * absent for a sheet kept apart from its page, whose URLs were made absolute when it was stored.
 */
export function mapCssUrls(cssText: string, sheetUrl: string | undefined, map: MapAssetUrl): string {
  const replace = (whole: string, candidate: string, rebuild: (url: string) => string): string => {
    const absolute = resolve(candidate.trim(), sheetUrl);
    const mapped = absolute === undefined ? undefined : map(absolute);
    return mapped === undefined ? whole : rebuild(mapped);
  };
  return cssText
    .replace(CSS_URL, (whole, _quote: string, candidate: string) => replace(whole, candidate, (url) => `url("${url}")`))
    .replace(CSS_IMPORT, (whole, _quote: string, candidate: string) => replace(whole, candidate, (url) => `@import "${url}"`));
}

function mapNode(node: SerializedNode, pageUrl: string, map: MapAssetUrl): SerializedNode {
  const mapped: Record<string, unknown> = { ...node };
  if (node.type === ELEMENT_NODE && node.attributes !== undefined) {
    mapped.attributes = mapAttributes(node.tagName ?? '', node.attributes, pageUrl, map);
  }
  if (node.type === TEXT_NODE && node.isStyle === true && node.textContent !== undefined) {
    mapped.textContent = mapCssUrls(node.textContent, pageUrl, map);
  }
  if (node.childNodes !== undefined) {
    mapped.childNodes = node.childNodes.map((child) => mapNode(child, pageUrl, map));
  }
  return mapped as SerializedNode;
}

function mapAttributes(
  tagName: string,
  attributes: Readonly<Record<string, unknown>>,
  pageUrl: string,
  map: MapAssetUrl,
): Record<string, unknown> {
  const mapped: Record<string, unknown> = { ...attributes };
  const text = (name: string): string | undefined =>
    typeof attributes[name] === 'string' ? (attributes[name] as string) : undefined;
  const mapSingle = (name: string): void => {
    const value = text(name);
    const absolute = resolve(value, pageUrl);
    const replacement = absolute === undefined ? undefined : map(absolute);
    if (replacement !== undefined) mapped[name] = replacement;
  };

  // The replay never runs scripts: their source is not an asset.
  if (tagName !== 'script') for (const name of SOURCE_ATTRIBUTES) mapSingle(name);
  if (tagName === 'link' && LINK_RELATIONS.test(text('rel') ?? '')) mapSingle('href');
  if (tagName === 'image' || tagName === 'use') mapSingle('href');
  const srcset = text('srcset');
  if (srcset !== undefined) mapped.srcset = mapSrcset(srcset, pageUrl, map);
  const style = text('style');
  if (style !== undefined) mapped.style = mapCssUrls(style, pageUrl, map);
  // rrweb stores an inlined stylesheet's text here, its URLs already made absolute.
  const inlined = text('_cssText');
  if (inlined !== undefined) mapped._cssText = mapCssUrls(inlined, pageUrl, map);
  return mapped;
}

// As HTML reads it: an address runs to the next space, its commas included (`w_100,h_100/a.png`, a data URL), and only
// one that ends it, or that follows its descriptors, starts the next candidate.
const SRCSET_CANDIDATE = /[\s,]*(\S*[^\s,])(?:,+(?=\s|$)|((?:\([^)]*\)|[^,(])*))/g;

function mapSrcset(srcset: string, pageUrl: string, map: MapAssetUrl): string {
  return [...srcset.matchAll(SRCSET_CANDIDATE)]
    .map(([, url = '', descriptors = '']) => {
      const absolute = resolve(url, pageUrl);
      const replacement = absolute === undefined ? undefined : map(absolute);
      return [replacement ?? url, ...descriptors.split(/\s+/).filter((descriptor) => descriptor !== '')].join(' ');
    })
    .join(', ');
}

function resolve(candidate: string | undefined, base: string | undefined): string | undefined {
  if (candidate === undefined || candidate === '' || candidate.startsWith('#')) return undefined;
  if (isBlobUrl(candidate)) return candidate;
  if (/^(data|about|javascript):/i.test(candidate)) return undefined;
  try {
    const url = new URL(candidate, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}
