import { mapCssUrls } from './asset-urls';

/** How a snapshot points at a stylesheet text kept once in the asset store, instead of repeating it. */
export const STYLESHEET_REFERENCE = 'replay-css:';

/** Keeps a stylesheet's text and returns the hash it is stored under. */
export type StoreStylesheet = (cssText: string) => string;

/** The part of an rrweb serialized node this module reads. */
interface SerializedNode {
  readonly type?: number;
  readonly tagName?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly textContent?: string;
  readonly isStyle?: boolean;
  readonly childNodes?: readonly SerializedNode[];
}

const ELEMENT_NODE = 2;
const TEXT_NODE = 3;

/**
 * A copy of the snapshot whose stylesheet texts — the sheets rrweb inlined (`_cssText`) and the
 * `<style>` contents — are replaced by a reference to the store. Every keyframe repeats the same
 * few sheets: stored once, they stop weighing on each frame. Their URLs are made absolute first,
 * since the stored text no longer knows the page it came from.
 */
export function extractStylesheets(snapshot: unknown, pageUrl: string, store: StoreStylesheet): unknown {
  if (typeof snapshot !== 'object' || snapshot === null) return snapshot;
  const reference = (cssText: string): string => `${STYLESHEET_REFERENCE}${store(mapCssUrls(cssText, pageUrl, (url) => url))}`;
  return extractNode(snapshot as SerializedNode, reference);
}

/**
 * A copy of the snapshot where each `<link>` stylesheet rrweb inlined takes one form. One the tool
 * received (`served`) links to that file, already in the store, and loses the inlined text: read back
 * from the CSSOM, it is lossy — a shorthand holding a var() that later longhands override comes out
 * empty. Any other keeps the inlined text, all there is, and not the address the agent kept for it.
 */
export function linkServedStylesheets(snapshot: unknown, pageUrl: string, served: (url: string) => boolean): unknown {
  if (typeof snapshot !== 'object' || snapshot === null) return snapshot;
  return linkNode(snapshot as SerializedNode, pageUrl, served);
}

/** The hashes of the stylesheets a snapshot references. */
export function stylesheetReferencesOf(snapshot: unknown): string[] {
  const pattern = new RegExp(`"${STYLESHEET_REFERENCE}([0-9a-f]+)"`, 'g');
  return [...new Set([...JSON.stringify(snapshot ?? null).matchAll(pattern)].map((match) => match[1]!))];
}

function extractNode(node: SerializedNode, reference: (cssText: string) => string): SerializedNode {
  const extracted: Record<string, unknown> = { ...node };
  const inlined = node.attributes?.['_cssText'];
  if (node.type === ELEMENT_NODE && typeof inlined === 'string') {
    extracted.attributes = { ...node.attributes, _cssText: reference(inlined) };
  }
  if (node.type === TEXT_NODE && node.isStyle === true && typeof node.textContent === 'string') {
    extracted.textContent = reference(node.textContent);
  }
  if (node.childNodes !== undefined) extracted.childNodes = node.childNodes.map((child) => extractNode(child, reference));
  return extracted as SerializedNode;
}

function linkNode(node: SerializedNode, pageUrl: string, served: (url: string) => boolean): SerializedNode {
  const linked: Record<string, unknown> = { ...node };
  const href = node.attributes?.['href'];
  if (node.tagName === 'link' && typeof node.attributes?.['_cssText'] === 'string' && typeof href === 'string') {
    const { _cssText: inlined, href: address, rel, ...others } = node.attributes;
    linked.attributes = served(absolute(href, pageUrl)) ? { ...others, rel, href: address } : { ...others, _cssText: inlined };
  }
  if (node.childNodes !== undefined) linked.childNodes = node.childNodes.map((child) => linkNode(child, pageUrl, served));
  return linked as SerializedNode;
}

function absolute(href: string, pageUrl: string): string {
  try {
    return new URL(href, pageUrl).href;
  } catch {
    return href;
  }
}
